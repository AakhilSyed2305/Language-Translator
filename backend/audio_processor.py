"""Intelligent audio preprocessing pipeline for Whisper speech recognition.

Pipeline:
Audio Input -> Validation (16kHz mono PCM) -> Clipping & Noise Detection
-> Voice Activity Detection (Silero VAD if installed, else adaptive energy VAD)
-> Conditional Noise Reduction (only when excessive noise is detected)
-> Gentle Silence Trimming & Normalization

Clean recordings are left untouched to preserve natural voice quality.
If preprocessing reduces detected speech too aggressively, the original
validated audio is automatically kept as a fallback.
"""

from __future__ import annotations

import logging
import math
import shutil
import subprocess
import tempfile
import time
import uuid
import wave
from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Optional

import numpy as np

logger = logging.getLogger(__name__)

TARGET_SAMPLE_RATE = 16000


@dataclass
class AudioDiagnostics:
    original_duration_s: float = 0.0
    processed_duration_s: float = 0.0
    sample_rate: int = TARGET_SAMPLE_RATE
    rms_db: float = -60.0
    noise_floor_db: float = -60.0
    estimated_snr_db: float = 0.0
    clipping_ratio: float = 0.0
    speech_ratio: float = 0.0
    speech_duration_s: float = 0.0
    vad_engine: str = "energy"
    noise_detected: bool = False
    noise_reduction_applied: bool = False
    normalization_applied: bool = False
    silence_trimmed: bool = False
    insufficient_speech: bool = False
    clipping_detected: bool = False
    fallback_to_original: bool = False
    preprocessing_ms: float = 0.0
    warnings: List[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "original_duration_s": round(self.original_duration_s, 2),
            "processed_duration_s": round(self.processed_duration_s, 2),
            "sample_rate": self.sample_rate,
            "rms_db": round(self.rms_db, 1),
            "noise_floor_db": round(self.noise_floor_db, 1),
            "estimated_snr_db": round(self.estimated_snr_db, 1),
            "clipping_ratio": round(self.clipping_ratio, 4),
            "speech_ratio": round(self.speech_ratio, 3),
            "speech_duration_s": round(self.speech_duration_s, 2),
            "vad_engine": self.vad_engine,
            "noise_detected": self.noise_detected,
            "noise_reduction_applied": self.noise_reduction_applied,
            "normalization_applied": self.normalization_applied,
            "silence_trimmed": self.silence_trimmed,
            "insufficient_speech": self.insufficient_speech,
            "clipping_detected": self.clipping_detected,
            "fallback_to_original": self.fallback_to_original,
            "preprocessing_ms": round(self.preprocessing_ms, 1),
            "warnings": self.warnings,
        }


@dataclass
class PreparedAudio:
    audio_path: Path
    original_wav_path: Optional[Path]
    cleanup_paths: List[Path]
    diagnostics: AudioDiagnostics

    def cleanup(self) -> None:
        for path in self.cleanup_paths:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass


def _read_wav_float32(wav_path: Path) -> tuple[np.ndarray, int]:
    """Read a 16-bit mono PCM WAV file into a float32 array in [-1, 1]."""
    with wave.open(str(wav_path), "rb") as wf:
        sample_rate = wf.getframerate()
        channels = wf.getnchannels()
        sample_width = wf.getsampwidth()
        frames = wf.readframes(wf.getnframes())

    if sample_width == 2:
        data = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    elif sample_width == 4:
        data = np.frombuffer(frames, dtype=np.int32).astype(np.float32) / 2147483648.0
    else:
        data = np.frombuffer(frames, dtype=np.uint8).astype(np.float32)
        data = (data - 128.0) / 128.0

    if channels > 1:
        data = data.reshape(-1, channels).mean(axis=1)

    return data, sample_rate


def _write_wav_int16(wav_path: Path, samples: np.ndarray, sample_rate: int) -> None:
    clipped = np.clip(samples, -1.0, 1.0)
    pcm = (clipped * 32767.0).astype(np.int16)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())


def _db(value: float) -> float:
    return 20.0 * math.log10(max(value, 1e-7))


def _analyze_signal(samples: np.ndarray, sample_rate: int) -> tuple[float, float, float, float, float, float, str]:
    """Compute RMS, noise floor, SNR, clipping ratio, and speech ratio via VAD."""
    if samples.size == 0:
        return -60.0, -60.0, 0.0, 0.0, 0.0, 0.0, "energy"

    rms = float(np.sqrt(np.mean(samples * samples)))
    rms_db = _db(rms)
    clipping_ratio = float(np.mean(np.abs(samples) >= 0.985))

    # Frame-based analysis (30ms frames)
    frame_len = max(1, int(sample_rate * 0.03))
    num_frames = samples.size // frame_len
    if num_frames < 3:
        duration = samples.size / float(sample_rate)
        active = 1.0 if rms_db > -45.0 else 0.0
        return rms_db, rms_db - 6.0, 6.0, clipping_ratio, active, duration * active, "energy"

    trimmed = samples[: num_frames * frame_len].reshape(num_frames, frame_len)
    frame_rms = np.sqrt(np.mean(trimmed * trimmed, axis=1))
    frame_db = 20.0 * np.log10(np.maximum(frame_rms, 1e-7))

    # 15th percentile approximates ambient noise floor; 85th approximates active speech
    noise_floor_db = float(np.percentile(frame_db, 15))
    speech_level_db = float(np.percentile(frame_db, 85))
    estimated_snr_db = max(0.0, speech_level_db - noise_floor_db)

    # Adaptive VAD threshold sits cleanly between noise floor and speech level
    vad_engine = "energy"
    speech_mask: Optional[np.ndarray] = None

    # Optionally leverage silero-vad if user has installed it
    try:
        import torch  # noqa: PLC0415
        from silero_vad import get_speech_timestamps, load_silero_vad  # noqa: PLC0415

        vad_model = _get_silero_vad_model(load_silero_vad)
        if vad_model is not None and sample_rate == TARGET_SAMPLE_RATE:
            tensor = torch.from_numpy(samples.copy())
            timestamps = get_speech_timestamps(tensor, vad_model, sampling_rate=sample_rate)
            speech_samples = sum(max(0, ts["end"] - ts["start"]) for ts in timestamps)
            speech_duration_s = speech_samples / float(sample_rate)
            speech_ratio = min(1.0, speech_samples / float(max(1, samples.size)))
            vad_engine = "silero-vad"
            return (
                rms_db,
                noise_floor_db,
                estimated_snr_db,
                clipping_ratio,
                speech_ratio,
                speech_duration_s,
                vad_engine,
            )
    except Exception:
        # Cleanly fall back to fast adaptive energy VAD
        pass

    threshold_db = max(-48.0, min(-22.0, noise_floor_db + max(6.0, estimated_snr_db * 0.35)))
    speech_mask = frame_db >= threshold_db
    speech_frames = int(np.sum(speech_mask))
    speech_ratio = speech_frames / float(num_frames)
    speech_duration_s = (speech_frames * frame_len) / float(sample_rate)

    return (
        rms_db,
        noise_floor_db,
        estimated_snr_db,
        clipping_ratio,
        speech_ratio,
        speech_duration_s,
        vad_engine,
    )


_SILERO_MODEL = None
_SILERO_TRIED = False


def _get_silero_vad_model(loader):
    global _SILERO_MODEL, _SILERO_TRIED
    if not _SILERO_TRIED:
        _SILERO_TRIED = True
        try:
            _SILERO_MODEL = loader()
        except Exception as exc:
            logger.debug("Silero VAD unavailable, using adaptive energy VAD: %s", exc)
            _SILERO_MODEL = None
    return _SILERO_MODEL


def _trim_silence(
    samples: np.ndarray,
    sample_rate: int,
    noise_floor_db: float,
    estimated_snr_db: float,
    max_internal_silence_s: float = 0.85,
) -> tuple[np.ndarray, bool]:
    """Trim long leading/trailing/internal silent gaps while keeping 250ms natural padding."""
    frame_len = max(1, int(sample_rate * 0.03))
    num_frames = samples.size // frame_len
    if num_frames < 10:
        return samples, False

    reshaped = samples[: num_frames * frame_len].reshape(num_frames, frame_len)
    frame_rms = np.sqrt(np.mean(reshaped * reshaped, axis=1))
    frame_db = 20.0 * np.log10(np.maximum(frame_rms, 1e-7))

    threshold_db = max(-47.0, min(-24.0, noise_floor_db + max(5.5, estimated_snr_db * 0.3)))
    active = frame_db >= threshold_db
    if not np.any(active):
        return samples, False

    pad_frames = max(1, int(0.25 / 0.03))  # 250ms padding around speech
    max_gap_frames = max(4, int(max_internal_silence_s / 0.03))

    keep = np.zeros(num_frames, dtype=bool)
    first_active = int(np.argmax(active))
    last_active = num_frames - 1 - int(np.argmax(active[::-1]))

    gap_count = 0
    for idx in range(first_active, last_active + 1):
        if active[idx]:
            start = max(0, idx - pad_frames)
            end = min(num_frames, idx + pad_frames + 1)
            keep[start:end] = True
            gap_count = 0
        else:
            gap_count += 1
            if gap_count <= max_gap_frames:
                keep[idx] = True

    if np.all(keep):
        return samples, False

    kept_frames = reshaped[keep].reshape(-1)
    # Only report trimmed if we removed at least 0.35s of silence
    removed_s = (samples.size - kept_frames.size) / float(sample_rate)
    if removed_s < 0.35 or kept_frames.size < int(sample_rate * 0.3):
        return samples, False

    return kept_frames, True


def _run_ffmpeg(cmd: list[str], timeout_s: int = 30) -> bool:
    try:
        completed = subprocess.run(
            cmd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            timeout=timeout_s,
            check=False,
        )
        if completed.returncode != 0:
            logger.debug("FFmpeg command failed (%s): %s", completed.returncode, completed.stderr.decode("utf-8", "ignore")[-300:])
            return False
        return True
    except Exception as exc:
        logger.debug("FFmpeg execution error: %s", exc)
        return False


def _normalize_audio(samples: np.ndarray, target_peak: float = 0.88) -> tuple[np.ndarray, bool]:
    peak = float(np.max(np.abs(samples))) if samples.size else 0.0
    if peak < 1e-4:
        return samples, False
    # Skip if already well-leveled
    if 0.45 <= peak <= 0.96:
        return samples, False
    gain = min(12.0, target_peak / peak)
    return np.clip(samples * gain, -1.0, 1.0), True


def prepare_audio_for_whisper(
    input_path: Path,
    processing_mode: str = "balanced",
) -> PreparedAudio:
    """Validate, inspect, conditionally denoise, trim silence & normalize audio.

    Modes:
    - `fast`          : Decode to 16kHz mono WAV + basic diagnostics only (fastest).
    - `balanced`      : Full diagnostics + conditional gentle denoise + silence trim + normalize.
    - `high_accuracy` : Careful denoise (when noisy) + tighter silence trim + normalize.
    """
    t0 = time.perf_counter()
    mode = (processing_mode or "balanced").strip().lower()
    if mode not in ("fast", "balanced", "high_accuracy"):
        mode = "balanced"

    diagnostics = AudioDiagnostics()
    cleanup_paths: List[Path] = []
    temp_dir = Path(tempfile.gettempdir()) / "lingua_bridge_prep"
    temp_dir.mkdir(parents=True, exist_ok=True)

    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        diagnostics.preprocessing_ms = (time.perf_counter() - t0) * 1000.0
        return PreparedAudio(
            audio_path=input_path,
            original_wav_path=None,
            cleanup_paths=[],
            diagnostics=diagnostics,
        )

    # Step 1: Decode to clean 16kHz mono 16-bit PCM WAV (Whisper's native format)
    base_wav = temp_dir / f"{uuid.uuid4().hex}_base.wav"
    decoded_ok = _run_ffmpeg([
        ffmpeg_bin,
        "-y",
        "-i", str(input_path),
        "-ac", "1",
        "-ar", str(TARGET_SAMPLE_RATE),
        "-sample_fmt", "s16",
        "-vn",
        str(base_wav),
    ])

    if not decoded_ok or not base_wav.is_file() or base_wav.stat().st_size == 0:
        base_wav.unlink(missing_ok=True)
        diagnostics.preprocessing_ms = (time.perf_counter() - t0) * 1000.0
        return PreparedAudio(
            audio_path=input_path,
            original_wav_path=None,
            cleanup_paths=[],
            diagnostics=diagnostics,
        )

    cleanup_paths.append(base_wav)

    try:
        samples, sample_rate = _read_wav_float32(base_wav)
    except Exception as exc:
        logger.warning("Failed to inspect decoded WAV, falling back to raw audio: %s", exc)
        diagnostics.preprocessing_ms = (time.perf_counter() - t0) * 1000.0
        return PreparedAudio(
            audio_path=base_wav,
            original_wav_path=base_wav,
            cleanup_paths=cleanup_paths,
            diagnostics=diagnostics,
        )

    duration_s = samples.size / float(max(1, sample_rate))
    diagnostics.original_duration_s = duration_s
    diagnostics.processed_duration_s = duration_s
    diagnostics.sample_rate = sample_rate

    (
        rms_db,
        noise_floor_db,
        snr_db,
        clipping_ratio,
        speech_ratio,
        speech_duration_s,
        vad_engine,
    ) = _analyze_signal(samples, sample_rate)

    diagnostics.rms_db = rms_db
    diagnostics.noise_floor_db = noise_floor_db
    diagnostics.estimated_snr_db = snr_db
    diagnostics.clipping_ratio = clipping_ratio
    diagnostics.speech_ratio = speech_ratio
    diagnostics.speech_duration_s = speech_duration_s
    diagnostics.vad_engine = vad_engine

    # Quality flags
    diagnostics.clipping_detected = clipping_ratio >= 0.01
    diagnostics.insufficient_speech = duration_s < 0.25 or speech_duration_s < 0.25 or rms_db < -50.0
    diagnostics.noise_detected = noise_floor_db > -36.0 or (snr_db < 13.0 and duration_s >= 0.8)

    if diagnostics.clipping_detected:
        diagnostics.warnings.append(
            "Audio clipping detected — try speaking slightly further from the microphone."
        )
    if diagnostics.insufficient_speech:
        diagnostics.warnings.append(
            "Very little clear speech detected in this recording."
        )
    if diagnostics.noise_detected:
        diagnostics.warnings.append(
            "Moderate or high background noise detected."
        )

    # Fast mode skips denoising & trimming to minimize latency
    if mode == "fast":
        diagnostics.preprocessing_ms = (time.perf_counter() - t0) * 1000.0
        return PreparedAudio(
            audio_path=base_wav,
            original_wav_path=base_wav,
            cleanup_paths=cleanup_paths,
            diagnostics=diagnostics,
        )

    working_path = base_wav
    working_samples = samples

    # Step 2: Conditional noise reduction (NEVER aggressively denoise clean audio!)
    should_denoise = diagnostics.noise_detected or (mode == "high_accuracy" and snr_db < 17.0)
    if should_denoise and not diagnostics.insufficient_speech:
        denoised_wav = temp_dir / f"{uuid.uuid4().hex}_clean.wav"
        nf_strength = "-28" if mode == "high_accuracy" else "-22"
        af_filter = f"highpass=f=85,lowpass=f=7600,afftdn=nf={nf_strength}:tn=1"
        ok = _run_ffmpeg([
            ffmpeg_bin,
            "-y",
            "-i", str(base_wav),
            "-af", af_filter,
            "-ac", "1",
            "-ar", str(TARGET_SAMPLE_RATE),
            "-sample_fmt", "s16",
            str(denoised_wav),
        ])
        if ok and denoised_wav.is_file() and denoised_wav.stat().st_size > 0:
            cleanup_paths.append(denoised_wav)
            try:
                clean_samples, _ = _read_wav_float32(denoised_wav)
                # Safety check: preserve original if denoising crushed voice energy
                _, _, _, _, clean_speech_ratio, clean_speech_s, _ = _analyze_signal(
                    clean_samples, sample_rate
                )
                if clean_speech_s >= max(0.2, speech_duration_s * 0.55):
                    working_samples = clean_samples
                    working_path = denoised_wav
                    diagnostics.noise_reduction_applied = True
                    diagnostics.speech_ratio = clean_speech_ratio
                    diagnostics.speech_duration_s = clean_speech_s
                else:
                    diagnostics.fallback_to_original = True
                    diagnostics.warnings.append(
                        "Noise reduction was skipped to protect voice clarity."
                    )
            except Exception:
                diagnostics.fallback_to_original = True

    # Step 3: Trim long silences (speeds up Whisper & cuts silence hallucinations)
    max_gap = 0.7 if mode == "high_accuracy" else 0.9
    trimmed_samples, was_trimmed = _trim_silence(
        working_samples,
        sample_rate=sample_rate,
        noise_floor_db=noise_floor_db,
        estimated_snr_db=snr_db,
        max_internal_silence_s=max_gap,
    )
    if was_trimmed:
        working_samples = trimmed_samples
        diagnostics.silence_trimmed = True

    # Step 4: Gentle peak normalization
    normalized_samples, was_normalized = _normalize_audio(working_samples)
    if was_normalized:
        working_samples = normalized_samples
        diagnostics.normalization_applied = True

    # Write final processed WAV only if we actually modified samples
    if diagnostics.silence_trimmed or diagnostics.normalization_applied:
        final_wav = temp_dir / f"{uuid.uuid4().hex}_final.wav"
        _write_wav_int16(final_wav, working_samples, sample_rate)
        cleanup_paths.append(final_wav)
        working_path = final_wav

    diagnostics.processed_duration_s = working_samples.size / float(max(1, sample_rate))
    diagnostics.preprocessing_ms = (time.perf_counter() - t0) * 1000.0

    return PreparedAudio(
        audio_path=working_path,
        original_wav_path=base_wav,
        cleanup_paths=cleanup_paths,
        diagnostics=diagnostics,
    )

"""OpenAI Whisper speech-to-text service with intelligent audio preprocessing,
quality diagnostics, confidence checks, and mode-aware decoding.
"""

from __future__ import annotations

import asyncio
import logging
import os
import shutil
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Optional

from audio_processor import prepare_audio_for_whisper
from languages import SUPPORTED_LANGUAGES, get_language, resolve_language_name

logger = logging.getLogger(__name__)

ALLOWED_AUDIO_EXTENSIONS = {
    ".mp3",
    ".wav",
    ".m4a",
    ".webm",
    ".ogg",
    ".flac",
    ".mp4",
    ".mpeg",
    ".mpga",
    ".aac",
    ".wma",
}

# Short native-script prompts keep Whisper anchored to proper script
SCRIPT_INITIAL_PROMPTS = {
    "te": "నమస్కారం, ఇది తెలుగు సంభాషణ.",
    "hi": "नमस्ते, यह हिन्दी वार्तालाप है।",
    "ta": "வணக்கம், இது தமிழ் உரையாடல்.",
    "kn": "ನಮಸ್ಕಾರ, ಇದು ಕನ್ನಡ ಸಂಭಾಷಣೆ.",
    "ml": "നമസ്കാരം, ഇത് മലയാളം സംഭാഷണമാണ്.",
    "ar": "مرحباً، هذه محادثة باللغة العربية.",
}


class SpeechToTextError(Exception):
    """Domain exception mapped to clean HTTP error responses in FastAPI."""

    def __init__(self, message: str, status_code: int = 500) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


@dataclass(frozen=True)
class TranscriptionResult:
    text: str
    detected_language: str
    detected_language_name: str
    duration_seconds: float
    model: str
    segments_count: int
    confidence_level: str = "medium"  # "high" | "medium" | "low"
    low_confidence: bool = False
    avg_logprob: float = 0.0
    no_speech_prob: float = 0.0
    language_reliable: bool = True
    warnings: List[str] = field(default_factory=list)
    audio_diagnostics: dict = field(default_factory=dict)
    preprocessing_ms: float = 0.0
    whisper_ms: float = 0.0
    total_ms: float = 0.0


class WhisperSTTService:
    """Thread-safe lazy loader & intelligent transcriber for local OpenAI Whisper."""

    def __init__(self) -> None:
        self._model = None
        self._loaded_model_name: Optional[str] = None
        self._lock = threading.Lock()
        self._ensure_ffmpeg_on_path()

    @property
    def model_name(self) -> str:
        return os.getenv("WHISPER_MODEL", "small").strip().lower() or "small"

    @staticmethod
    def _ensure_ffmpeg_on_path() -> Optional[str]:
        found = shutil.which("ffmpeg")
        if found:
            return found

        candidate_dirs: list[Path] = []
        env_dir = os.getenv("FFMPEG_PATH", "").strip()
        if env_dir:
            env_path = Path(env_dir)
            candidate_dirs.append(env_path.parent if env_path.is_file() else env_path)

        if os.name == "nt":
            local_app_data = os.getenv("LOCALAPPDATA", "")
            if local_app_data:
                candidate_dirs.append(Path(local_app_data) / "Microsoft" / "WinGet" / "Links")
                winget_packages = Path(local_app_data) / "Microsoft" / "WinGet" / "Packages"
                if winget_packages.is_dir():
                    for match in winget_packages.glob("Gyan.FFmpeg*/ffmpeg-*/bin"):
                        candidate_dirs.append(match)
                    for match in winget_packages.glob("**/ffmpeg.exe"):
                        candidate_dirs.append(match.parent)

            program_data = os.getenv("ProgramData", r"C:\ProgramData")
            candidate_dirs.extend([
                Path(r"C:\ffmpeg\bin"),
                Path(r"C:\Program Files\ffmpeg\bin"),
                Path(program_data) / "chocolatey" / "bin",
            ])

        for folder in candidate_dirs:
            exe = folder / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg")
            if exe.is_file():
                current_path = os.environ.get("PATH", "")
                folder_str = str(folder)
                if folder_str.lower() not in current_path.lower():
                    os.environ["PATH"] = f"{folder_str}{os.pathsep}{current_path}"
                logger.info("Auto-detected FFmpeg at %s", exe)
                return str(exe)

        return None

    @classmethod
    def is_ffmpeg_available(cls) -> bool:
        return cls._ensure_ffmpeg_on_path() is not None

    def is_loaded(self) -> bool:
        return self._model is not None

    def _load_model(self):
        target_model = self.model_name
        if self._model is not None and self._loaded_model_name == target_model:
            return self._model

        with self._lock:
            if self._model is not None and self._loaded_model_name == target_model:
                return self._model

            try:
                import whisper  # noqa: PLC0415
            except ImportError as exc:
                raise SpeechToTextError(
                    "OpenAI Whisper is not installed. Run `pip install openai-whisper` "
                    "inside the backend virtual environment.",
                    status_code=503,
                ) from exc

            device = os.getenv("WHISPER_DEVICE", "").strip() or None
            logger.info("Loading Whisper model '%s' (device=%s)...", target_model, device or "auto")
            try:
                self._model = whisper.load_model(target_model, device=device)
                self._loaded_model_name = target_model
                logger.info("Whisper model '%s' loaded successfully.", target_model)
            except Exception as exc:
                logger.exception("Failed to load Whisper model '%s'", target_model)
                raise SpeechToTextError(
                    f"Failed to load Whisper model '{target_model}': {exc}",
                    status_code=500,
                ) from exc

            return self._model

    @staticmethod
    def _build_decode_options(
        mode: str,
        use_fp16: bool,
        whisper_language: Optional[str],
    ) -> dict:
        if mode == "fast":
            options = {
                "task": "transcribe",
                "fp16": use_fp16,
                "verbose": False,
                "temperature": 0.0,
                "beam_size": 1,
                "best_of": 1,
                "condition_on_previous_text": False,
                "no_speech_threshold": 0.65,
            }
        elif mode == "high_accuracy":
            options = {
                "task": "transcribe",
                "fp16": use_fp16,
                "verbose": False,
                "temperature": (0.0, 0.2, 0.4),
                "beam_size": 5,
                "best_of": 5,
                "condition_on_previous_text": False,
                "no_speech_threshold": 0.6,
            }
        else:  # balanced (default)
            options = {
                "task": "transcribe",
                "fp16": use_fp16,
                "verbose": False,
                "temperature": (0.0, 0.2),
                "beam_size": 3,
                "best_of": 3,
                "condition_on_previous_text": False,
                "no_speech_threshold": 0.6,
            }

        if whisper_language:
            options["language"] = whisper_language
            prompt_hint = SCRIPT_INITIAL_PROMPTS.get(whisper_language)
            if prompt_hint:
                options["initial_prompt"] = prompt_hint

        return options

    def _transcribe_sync(
        self,
        audio_path: Path,
        language: Optional[str] = None,
        processing_mode: str = "balanced",
    ) -> TranscriptionResult:
        total_t0 = time.perf_counter()
        if not audio_path.exists() or audio_path.stat().st_size == 0:
            raise SpeechToTextError("Uploaded audio file is empty or missing.", status_code=400)

        if not self.is_ffmpeg_available():
            raise SpeechToTextError(
                "FFmpeg is not installed or not found on PATH. Whisper requires FFmpeg to "
                "decode audio formats (MP3, WAV, WebM, M4A, OGG).",
                status_code=503,
            )

        mode = (processing_mode or "balanced").strip().lower()
        if mode not in ("fast", "balanced", "high_accuracy"):
            mode = "balanced"

        whisper_language: Optional[str] = None
        if language and language.strip().lower() not in ("auto", ""):
            lang_cfg = get_language(language)
            if not lang_cfg:
                supported = ", ".join(SUPPORTED_LANGUAGES.keys())
                raise SpeechToTextError(
                    f"Unsupported audio language '{language}'. Use 'auto' or one of: {supported}.",
                    status_code=400,
                )
            whisper_language = lang_cfg.whisper_code

        # Intelligent preprocessing (validation, noise detection, conditional denoise, VAD trim, normalize)
        prepared = prepare_audio_for_whisper(audio_path, processing_mode=mode)
        try:
            model = self._load_model()
            use_fp16 = False
            try:
                import torch  # noqa: PLC0415

                use_fp16 = bool(
                    torch.cuda.is_available()
                    and getattr(model, "device", None)
                    and model.device.type == "cuda"
                )
            except Exception:
                use_fp16 = False

            options = self._build_decode_options(mode, use_fp16, whisper_language)

            whisper_t0 = time.perf_counter()
            try:
                result = model.transcribe(str(prepared.audio_path), **options)
            except Exception as exc:
                logger.exception("Whisper transcription failed for %s", audio_path.name)
                raise SpeechToTextError(
                    f"Speech recognition failed: {exc}. Ensure the audio file is valid and clear.",
                    status_code=500,
                ) from exc

            text = (result.get("text") or "").strip()

            # Fallback to original validated WAV if denoising produced empty text
            if (
                not text
                and prepared.diagnostics.noise_reduction_applied
                and prepared.original_wav_path is not None
                and prepared.original_wav_path != prepared.audio_path
            ):
                logger.info("Retrying Whisper on original unprocessed WAV after empty denoised output.")
                try:
                    fallback_result = model.transcribe(str(prepared.original_wav_path), **options)
                    fallback_text = (fallback_result.get("text") or "").strip()
                    if fallback_text:
                        result = fallback_result
                        text = fallback_text
                        prepared.diagnostics.fallback_to_original = True
                        prepared.diagnostics.warnings.append(
                            "Reverted to original audio for clearer recognition."
                        )
                except Exception:
                    pass

            whisper_ms = (time.perf_counter() - whisper_t0) * 1000.0
            detected_code = (result.get("language") or whisper_language or "unknown").strip().lower()
            segments = result.get("segments") or []

            duration = prepared.diagnostics.original_duration_s
            if segments:
                try:
                    duration = max(duration, float(segments[-1].get("end", 0.0)))
                except (TypeError, ValueError):
                    pass

            # Confidence metrics from Whisper segments
            avg_logprob = 0.0
            no_speech_prob = 0.0
            if segments:
                probs = [float(s.get("avg_logprob", -0.5)) for s in segments if "avg_logprob" in s]
                nosp = [float(s.get("no_speech_prob", 0.0)) for s in segments if "no_speech_prob" in s]
                if probs:
                    avg_logprob = sum(probs) / len(probs)
                if nosp:
                    no_speech_prob = sum(nosp) / len(nosp)

            warnings = list(prepared.diagnostics.warnings)
            language_reliable = True

            if not text or no_speech_prob > 0.72:
                confidence_level = "low"
                low_confidence = True
                language_reliable = False
                warnings.append("Speech could not be recognized reliably — try recording closer to the mic.")
            elif avg_logprob < -0.95 or no_speech_prob > 0.45:
                confidence_level = "low"
                low_confidence = True
                warnings.append("Low speech confidence — please review the recognized text before translating.")
            elif avg_logprob < -0.55:
                confidence_level = "medium"
                low_confidence = False
            else:
                confidence_level = "high"
                low_confidence = False

            if not whisper_language and (detected_code not in SUPPORTED_LANGUAGES or low_confidence):
                language_reliable = False
                if detected_code not in SUPPORTED_LANGUAGES:
                    warnings.append(
                        f"Detected language '{detected_code}' may be unreliable — select your spoken language manually if needed."
                    )

            total_ms = (time.perf_counter() - total_t0) * 1000.0
            logger.info(
                "Whisper STT done | mode=%s | lang=%s | conf=%s | prep=%.0fms | whisper=%.0fms | total=%.0fms",
                mode,
                detected_code,
                confidence_level,
                prepared.diagnostics.preprocessing_ms,
                whisper_ms,
                total_ms,
            )

            return TranscriptionResult(
                text=text,
                detected_language=detected_code,
                detected_language_name=resolve_language_name(detected_code),
                duration_seconds=round(duration, 2),
                model=self._loaded_model_name or self.model_name,
                segments_count=len(segments),
                confidence_level=confidence_level,
                low_confidence=low_confidence,
                avg_logprob=round(avg_logprob, 3),
                no_speech_prob=round(no_speech_prob, 3),
                language_reliable=language_reliable,
                warnings=warnings,
                audio_diagnostics=prepared.diagnostics.to_dict(),
                preprocessing_ms=round(prepared.diagnostics.preprocessing_ms, 1),
                whisper_ms=round(whisper_ms, 1),
                total_ms=round(total_ms, 1),
            )
        finally:
            prepared.cleanup()

    async def transcribe(
        self,
        audio_path: Path,
        language: Optional[str] = None,
        processing_mode: str = "balanced",
    ) -> TranscriptionResult:
        """Asynchronously transcribe audio without blocking FastAPI's event loop."""
        return await asyncio.to_thread(
            self._transcribe_sync,
            audio_path,
            language,
            processing_mode,
        )


stt_service = WhisperSTTService()

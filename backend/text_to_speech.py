"""Microsoft Edge TTS neural speech synthesis service with caching and temp cleanup."""

from __future__ import annotations

import logging
import os
import re
import tempfile
import threading
import time
import uuid
from collections import OrderedDict
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Tuple

import edge_tts

from languages import SUPPORTED_LANGUAGES, get_language

logger = logging.getLogger(__name__)

AUDIO_ID_PATTERN = re.compile(r"^[a-f0-9]{32}$")
RATE_PATTERN = re.compile(r"^[+-]?\d{1,2}%$")
PITCH_PATTERN = re.compile(r"^[+-]?\d{1,2}Hz$", re.IGNORECASE)


class TextToSpeechError(Exception):
    """Domain exception mapped to clean HTTP error responses in FastAPI."""

    def __init__(self, message: str, status_code: int = 500) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


@dataclass(frozen=True)
class SynthesisResult:
    audio_id: str
    file_path: Path
    filename: str
    voice: str
    voice_label: str
    language: str
    rate: str
    pitch: str
    size_bytes: int
    cached: bool = False
    duration_ms: float = 0.0


class EdgeTTSService:
    """Synthesizes natural-sounding speech via Edge TTS with disk-backed cache."""

    def __init__(self) -> None:
        base_dir = os.getenv("AUDIO_TEMP_DIR", "").strip()
        self.output_dir = (
            Path(base_dir)
            if base_dir
            else Path(tempfile.gettempdir()) / "lingua_bridge_audio"
        )
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self._cache: OrderedDict[str, Tuple[float, SynthesisResult]] = OrderedDict()
        self._cache_lock = threading.Lock()

    @property
    def ttl_seconds(self) -> int:
        try:
            return max(60, int(os.getenv("AUDIO_TTL_SECONDS", "3600")))
        except ValueError:
            return 3600

    def cleanup_expired_files(self) -> int:
        """Delete generated audio files older than AUDIO_TTL_SECONDS."""
        removed = 0
        now = time.time()
        cutoff = now - self.ttl_seconds
        try:
            for item in self.output_dir.glob("*.mp3"):
                try:
                    if item.stat().st_mtime < cutoff:
                        item.unlink(missing_ok=True)
                        removed += 1
                except OSError:
                    continue
        except OSError:
            pass
        return removed

    def get_audio_path(self, audio_id: str) -> Optional[Path]:
        if not AUDIO_ID_PATTERN.match(audio_id or ""):
            return None
        path = (self.output_dir / f"{audio_id}.mp3").resolve()
        try:
            path.relative_to(self.output_dir.resolve())
        except ValueError:
            return None
        if not path.is_file():
            return None
        return path

    @staticmethod
    def _normalize_rate(rate: Optional[str]) -> str:
        if not rate:
            return "+0%"
        cleaned = rate.strip()
        if not RATE_PATTERN.match(cleaned):
            raise TextToSpeechError(
                "Invalid speaking rate format. Use percentages like '-20%', '+0%', or '+25%'.",
                status_code=400,
            )
        if not cleaned.startswith(("+", "-")):
            cleaned = f"+{cleaned}"
        numeric = int(cleaned[:-1])
        if numeric < -50 or numeric > 50:
            raise TextToSpeechError(
                "Speaking rate must be between '-50%' and '+50%'.",
                status_code=400,
            )
        return f"{numeric:+d}%"

    @staticmethod
    def _normalize_pitch(pitch: Optional[str]) -> str:
        if not pitch:
            return "+0Hz"
        cleaned = pitch.strip()
        if not PITCH_PATTERN.match(cleaned):
            raise TextToSpeechError(
                "Invalid pitch format. Use values like '-10Hz', '+0Hz', or '+15Hz'.",
                status_code=400,
            )
        if not cleaned.startswith(("+", "-")):
            cleaned = f"+{cleaned}"
        numeric = int(cleaned[:-2])
        if numeric < -30 or numeric > 30:
            raise TextToSpeechError(
                "Pitch must be between '-30Hz' and '+30Hz'.",
                status_code=400,
            )
        return f"{numeric:+d}Hz"

    async def synthesize(
        self,
        text: str,
        language: str,
        gender: Optional[str] = "female",
        voice_id: Optional[str] = None,
        rate: Optional[str] = "+0%",
        pitch: Optional[str] = "+0Hz",
    ) -> SynthesisResult:
        t0 = time.perf_counter()
        cleaned_text = (text or "").strip()
        if not cleaned_text:
            raise TextToSpeechError("Text for speech synthesis cannot be empty.", status_code=400)

        lang_cfg = get_language(language)
        if not lang_cfg:
            supported = ", ".join(SUPPORTED_LANGUAGES.keys())
            raise TextToSpeechError(
                f"Unsupported speech language '{language}'. Supported codes: {supported}.",
                status_code=400,
            )

        selected_voice = lang_cfg.get_voice(gender=gender, voice_id=voice_id)
        normalized_rate = self._normalize_rate(rate)
        normalized_pitch = self._normalize_pitch(pitch)

        # Check cache for identical text + voice + rate + pitch
        cache_key = f"{selected_voice.id}|{normalized_rate}|{normalized_pitch}|{cleaned_text}"
        with self._cache_lock:
            entry = self._cache.get(cache_key)
            if entry:
                expires_at, cached_res = entry
                if time.time() <= expires_at and cached_res.file_path.is_file():
                    self._cache.move_to_end(cache_key)
                    elapsed = (time.perf_counter() - t0) * 1000.0
                    logger.info("Edge TTS cache hit (%s) in %.1fms", selected_voice.id, elapsed)
                    return SynthesisResult(
                        audio_id=cached_res.audio_id,
                        file_path=cached_res.file_path,
                        filename=cached_res.filename,
                        voice=cached_res.voice,
                        voice_label=cached_res.voice_label,
                        language=cached_res.language,
                        rate=cached_res.rate,
                        pitch=cached_res.pitch,
                        size_bytes=cached_res.size_bytes,
                        cached=True,
                        duration_ms=elapsed,
                    )
                self._cache.pop(cache_key, None)

        self.cleanup_expired_files()
        self.output_dir.mkdir(parents=True, exist_ok=True)

        audio_id = uuid.uuid4().hex
        output_path = self.output_dir / f"{audio_id}.mp3"

        try:
            communicate = edge_tts.Communicate(
                text=cleaned_text,
                voice=selected_voice.id,
                rate=normalized_rate,
                pitch=normalized_pitch,
            )
            await communicate.save(str(output_path))
        except Exception as exc:
            output_path.unlink(missing_ok=True)
            logger.exception("Edge TTS synthesis failed for voice=%s", selected_voice.id)
            raise TextToSpeechError(
                f"Speech generation failed via Edge TTS: {exc}. "
                "Verify your internet connection and try again.",
                status_code=502,
            ) from exc

        if not output_path.exists() or output_path.stat().st_size == 0:
            output_path.unlink(missing_ok=True)
            raise TextToSpeechError(
                "Edge TTS generated an empty audio file. Try again with different text.",
                status_code=502,
            )

        size_bytes = output_path.stat().st_size
        download_filename = f"aakhil_translator_{lang_cfg.code}_{audio_id[:8]}.mp3"
        elapsed = (time.perf_counter() - t0) * 1000.0

        result = SynthesisResult(
            audio_id=audio_id,
            file_path=output_path,
            filename=download_filename,
            voice=selected_voice.id,
            voice_label=selected_voice.label,
            language=lang_cfg.code,
            rate=normalized_rate,
            pitch=normalized_pitch,
            size_bytes=size_bytes,
            cached=False,
            duration_ms=elapsed,
        )

        with self._cache_lock:
            self._cache[cache_key] = (time.time() + self.ttl_seconds, result)
            self._cache.move_to_end(cache_key)
            while len(self._cache) > 150:
                self._cache.popitem(last=False)

        logger.info("Edge TTS generated %s (%d bytes) in %.0fms", selected_voice.id, size_bytes, elapsed)
        return result


tts_service = EdgeTTSService()

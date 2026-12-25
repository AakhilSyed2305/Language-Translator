"""FastAPI backend for Translator by Aakhil Syed.

Endpoints:
- GET  /languages         : Return supported languages and Edge TTS voice metadata
- GET  /health            : Health check and runtime dependency status
- POST /translate         : Text-to-Text translation via Google Gemini (cached + timed)
- POST /analyze-text      : Context-aware spelling/grammar suggestions & prediction
- POST /predict-text      : Fast next-word prediction suggestions
- POST /text-to-speech    : Optional translation + neural speech via Edge TTS (cached + timed)
- POST /speech-to-text    : Noise-aware VAD preprocessing + OpenAI Whisper STT
- POST /speech-to-speech  : Full pipeline (Preprocess -> Whisper -> Gemini -> Edge TTS)
- GET  /audio/{audio_id}  : Stream or download generated MP3 audio
"""

from __future__ import annotations

import logging
import os
import tempfile
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field, field_validator

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

from languages import SUPPORTED_LANGUAGES, list_languages, resolve_language_name  # noqa: E402
from speech_to_text import ALLOWED_AUDIO_EXTENSIONS, SpeechToTextError, stt_service  # noqa: E402
from text_intelligence import text_intelligence_service  # noqa: E402
from text_to_speech import TextToSpeechError, tts_service  # noqa: E402
from translator import TranslationError, translator_service  # noqa: E402

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)
logger = logging.getLogger("translator_aakhil")

MAX_TEXT_LENGTH = int(os.getenv("MAX_TEXT_LENGTH", "5000"))
MAX_AUDIO_UPLOAD_MB = float(os.getenv("MAX_AUDIO_UPLOAD_MB", "25"))
MAX_AUDIO_UPLOAD_BYTES = int(MAX_AUDIO_UPLOAD_MB * 1024 * 1024)
UPLOAD_CHUNK_SIZE = 1024 * 1024  # 1 MB
VALID_MODES = {"fast", "balanced", "high_accuracy"}


def _normalize_mode(mode: Optional[str]) -> str:
    cleaned = (mode or "balanced").strip().lower()
    return cleaned if cleaned in VALID_MODES else "balanced"


def _parse_cors_origins() -> list[str]:
    raw = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000",
    )
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return origins or ["*"]


@asynccontextmanager
async def lifespan(_: FastAPI):
    removed = tts_service.cleanup_expired_files()
    logger.info(
        "Translator by Aakhil Syed API started | languages=%d | gemini_configured=%s | whisper_model=%s | ffmpeg=%s | cleaned_audio=%d",
        len(SUPPORTED_LANGUAGES),
        translator_service.is_configured(),
        stt_service.model_name,
        stt_service.is_ffmpeg_available(),
        removed,
    )
    yield
    logger.info("Translator by Aakhil Syed API shutting down.")


app = FastAPI(
    title="Translator by Aakhil Syed — API",
    description=(
        "AI-powered multilingual speech & text translator combining intelligent audio "
        "preprocessing, OpenAI Whisper STT, Google Gemini translation & text intelligence, "
        "and Microsoft Edge TTS."
    ),
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Exception Handlers
# ---------------------------------------------------------------------------

@app.exception_handler(TranslationError)
async def translation_error_handler(_, exc: TranslationError):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "stage": "translation"})


@app.exception_handler(SpeechToTextError)
async def stt_error_handler(_, exc: SpeechToTextError):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "stage": "speech_to_text"})


@app.exception_handler(TextToSpeechError)
async def tts_error_handler(_, exc: TextToSpeechError):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "stage": "text_to_speech"})


# ---------------------------------------------------------------------------
# Request Models
# ---------------------------------------------------------------------------

class TranslateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=MAX_TEXT_LENGTH)
    source_language: str = Field(default="auto")
    target_language: str = Field(..., min_length=2, max_length=10)
    processing_mode: Optional[str] = Field(default="balanced")

    @field_validator("text")
    @classmethod
    def strip_and_check_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Input text cannot be empty or whitespace only.")
        return cleaned

    @field_validator("source_language", "target_language")
    @classmethod
    def normalize_lang_code(cls, value: str) -> str:
        return value.strip().lower()


class AnalyzeTextRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=MAX_TEXT_LENGTH)
    language: str = Field(default="auto")
    use_ai: bool = Field(default=True)

    @field_validator("text")
    @classmethod
    def strip_and_check(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Text cannot be empty.")
        return cleaned


class PredictTextRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1000)
    language: str = Field(default="auto")


class TextToSpeechRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=MAX_TEXT_LENGTH)
    source_language: str = Field(default="auto")
    target_language: str = Field(..., min_length=2, max_length=10)
    translate_first: bool = Field(default=True)
    voice_gender: Optional[str] = Field(default="female")
    voice_id: Optional[str] = Field(default=None)
    rate: Optional[str] = Field(default="+0%")
    pitch: Optional[str] = Field(default="+0Hz")
    processing_mode: Optional[str] = Field(default="balanced")

    @field_validator("text")
    @classmethod
    def strip_and_check_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Input text cannot be empty or whitespace only.")
        return cleaned

    @field_validator("source_language", "target_language")
    @classmethod
    def normalize_lang_code(cls, value: str) -> str:
        return value.strip().lower()


# ---------------------------------------------------------------------------
# Upload Helpers
# ---------------------------------------------------------------------------

def _guess_extension(filename: Optional[str], content_type: Optional[str]) -> str:
    if filename:
        ext = Path(filename).suffix.lower()
        if ext in ALLOWED_AUDIO_EXTENSIONS:
            return ext

    content_map = {
        "audio/webm": ".webm",
        "video/webm": ".webm",
        "audio/ogg": ".ogg",
        "audio/wav": ".wav",
        "audio/x-wav": ".wav",
        "audio/wave": ".wav",
        "audio/mpeg": ".mp3",
        "audio/mp3": ".mp3",
        "audio/mp4": ".m4a",
        "audio/x-m4a": ".m4a",
        "audio/aac": ".aac",
        "audio/flac": ".flac",
        "video/mp4": ".mp4",
    }
    if content_type:
        base_mime = content_type.split(";")[0].strip().lower()
        if base_mime in content_map:
            return content_map[base_mime]
    return ""


async def _save_upload_to_temp(upload: UploadFile) -> tuple[Path, float]:
    t0 = time.perf_counter()
    ext = _guess_extension(upload.filename, upload.content_type)
    if not ext:
        allowed_list = ", ".join(sorted(ALLOWED_AUDIO_EXTENSIONS))
        raise HTTPException(
            status_code=400,
            detail=(
                f"Unsupported audio format ({upload.filename or upload.content_type or 'unknown'}). "
                f"Supported extensions: {allowed_list}"
            ),
        )

    temp_dir = Path(tempfile.gettempdir()) / "lingua_bridge_uploads"
    temp_dir.mkdir(parents=True, exist_ok=True)
    temp_path = temp_dir / f"{uuid.uuid4().hex}{ext}"

    total_written = 0
    try:
        with temp_path.open("wb") as buffer:
            while True:
                chunk = await upload.read(UPLOAD_CHUNK_SIZE)
                if not chunk:
                    break
                total_written += len(chunk)
                if total_written > MAX_AUDIO_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=413,
                        detail=f"Audio file exceeds maximum allowed size of {MAX_AUDIO_UPLOAD_MB:.0f} MB.",
                    )
                buffer.write(chunk)
    except HTTPException:
        temp_path.unlink(missing_ok=True)
        raise
    except Exception as exc:
        temp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"Failed to read uploaded audio: {exc}") from exc
    finally:
        await upload.close()

    if total_written == 0:
        temp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")

    upload_ms = (time.perf_counter() - t0) * 1000.0
    return temp_path, upload_ms


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.get("/", tags=["System"])
async def root():
    return {
        "name": "Translator by Aakhil Syed API",
        "version": "2.0.0",
        "docs": "/docs",
        "endpoints": [
            "GET /languages",
            "GET /health",
            "POST /translate",
            "POST /analyze-text",
            "POST /predict-text",
            "POST /text-to-speech",
            "POST /speech-to-text",
            "POST /speech-to-speech",
            "GET /audio/{audio_id}",
        ],
    }


@app.get("/health", tags=["System"])
async def health_check():
    return {
        "status": "ok",
        "app_name": "Translator by Aakhil Syed",
        "gemini_configured": translator_service.is_configured(),
        "gemini_model": translator_service.model_name,
        "whisper_model": stt_service.model_name,
        "whisper_loaded": stt_service.is_loaded(),
        "ffmpeg_available": stt_service.is_ffmpeg_available(),
        "supported_languages_count": len(SUPPORTED_LANGUAGES),
    }


@app.get("/languages", tags=["Languages"])
async def get_languages():
    languages = list_languages()
    return {"languages": languages, "count": len(languages)}


@app.post("/analyze-text", tags=["Text Intelligence"])
async def analyze_text(payload: AnalyzeTextRequest):
    """Detect spelling, grammar, punctuation & context issues without altering original text."""
    result = await text_intelligence_service.analyze_text(
        text=payload.text,
        language=payload.language,
        use_ai=payload.use_ai,
    )
    logger.info(
        "Text analysis | lang=%s | suggestions=%s | cached=%s | %.0fms",
        result.detected_language,
        result.has_suggestions,
        result.cached,
        result.duration_ms,
    )
    return result.to_dict()


@app.post("/predict-text", tags=["Text Intelligence"])
async def predict_text(payload: PredictTextRequest):
    """Lightweight next-word / short continuation predictions while typing."""
    return await text_intelligence_service.predict_next_words(
        text=payload.text,
        language=payload.language,
    )


@app.post("/translate", tags=["Translation"])
async def translate_text(payload: TranslateRequest):
    """Module 2: Context-aware cached translation using Google Gemini."""
    total_t0 = time.perf_counter()
    mode = _normalize_mode(payload.processing_mode)

    result = await translator_service.translate(
        text=payload.text,
        source_lang=payload.source_language,
        target_lang=payload.target_language,
        processing_mode=mode,
    )
    total_ms = (time.perf_counter() - total_t0) * 1000.0
    logger.info(
        "Translate | mode=%s | %s->%s | cached=%s | model=%s | gemini=%.0fms | total=%.0fms",
        mode,
        result.source_language,
        result.target_language,
        result.cached,
        result.model,
        result.duration_ms,
        total_ms,
    )

    return {
        "original_text": result.original_text,
        "translated_text": result.translated_text,
        "source_language": result.source_language,
        "source_language_name": result.source_language_name,
        "target_language": result.target_language,
        "target_language_name": result.target_language_name,
        "model": result.model,
        "processing_mode": mode,
        "cached": result.cached,
        "translation_skipped": result.skipped,
        "timings_ms": {
            "translation_ms": round(result.duration_ms, 1),
            "total_ms": round(total_ms, 1),
        },
    }


@app.post("/text-to-speech", tags=["Text to Speech"])
async def text_to_speech(payload: TextToSpeechRequest):
    """Module 1: Optional translation + cached neural speech generation via Edge TTS."""
    total_t0 = time.perf_counter()
    mode = _normalize_mode(payload.processing_mode)

    source_lang = payload.source_language
    source_lang_name = resolve_language_name(source_lang)
    text_for_speech = payload.text
    was_translated = False
    translation_ms = 0.0
    translation_cached = False

    if payload.translate_first and source_lang != payload.target_language:
        translation = await translator_service.translate(
            text=payload.text,
            source_lang=source_lang,
            target_lang=payload.target_language,
            processing_mode=mode,
        )
        text_for_speech = translation.translated_text
        source_lang = translation.source_language
        source_lang_name = translation.source_language_name
        was_translated = not translation.skipped
        translation_ms = translation.duration_ms
        translation_cached = translation.cached

    synthesis = await tts_service.synthesize(
        text=text_for_speech,
        language=payload.target_language,
        gender=payload.voice_gender,
        voice_id=payload.voice_id,
        rate=payload.rate,
        pitch=payload.pitch,
    )
    total_ms = (time.perf_counter() - total_t0) * 1000.0

    logger.info(
        "TTS | mode=%s | %s->%s | translate=%.0fms (cached=%s) | tts=%.0fms (cached=%s) | total=%.0fms",
        mode,
        source_lang,
        synthesis.language,
        translation_ms,
        translation_cached,
        synthesis.duration_ms,
        synthesis.cached,
        total_ms,
    )

    return {
        "original_text": payload.text,
        "translated_text": text_for_speech,
        "was_translated": was_translated,
        "source_language": source_lang,
        "source_language_name": source_lang_name,
        "target_language": synthesis.language,
        "target_language_name": resolve_language_name(synthesis.language),
        "audio_id": synthesis.audio_id,
        "audio_url": f"/audio/{synthesis.audio_id}",
        "download_url": f"/audio/{synthesis.audio_id}?download=true",
        "filename": synthesis.filename,
        "voice": synthesis.voice,
        "voice_label": synthesis.voice_label,
        "rate": synthesis.rate,
        "pitch": synthesis.pitch,
        "size_bytes": synthesis.size_bytes,
        "mime_type": "audio/mpeg",
        "processing_mode": mode,
        "cached": synthesis.cached,
        "timings_ms": {
            "translation_ms": round(translation_ms, 1),
            "tts_ms": round(synthesis.duration_ms, 1),
            "total_ms": round(total_ms, 1),
        },
    }


@app.post("/speech-to-text", tags=["Speech to Text"])
async def speech_to_text(
    audio: UploadFile = File(...),
    language: Optional[str] = Form(default="auto"),
    processing_mode: Optional[str] = Form(default="balanced"),
):
    """Module 3: Noise-aware audio preprocessing + OpenAI Whisper STT."""
    total_t0 = time.perf_counter()
    mode = _normalize_mode(processing_mode)
    temp_path, upload_ms = await _save_upload_to_temp(audio)
    try:
        result = await stt_service.transcribe(
            audio_path=temp_path,
            language=language,
            processing_mode=mode,
        )
    finally:
        temp_path.unlink(missing_ok=True)

    total_ms = (time.perf_counter() - total_t0) * 1000.0
    logger.info(
        "STT | mode=%s | upload=%.0fms | prep=%.0fms | whisper=%.0fms | total=%.0fms | conf=%s",
        mode,
        upload_ms,
        result.preprocessing_ms,
        result.whisper_ms,
        total_ms,
        result.confidence_level,
    )

    return {
        "text": result.text,
        "detected_language": result.detected_language,
        "detected_language_name": result.detected_language_name,
        "duration_seconds": result.duration_seconds,
        "segments_count": result.segments_count,
        "model": result.model,
        "processing_mode": mode,
        "confidence_level": result.confidence_level,
        "low_confidence": result.low_confidence,
        "avg_logprob": result.avg_logprob,
        "no_speech_prob": result.no_speech_prob,
        "language_reliable": result.language_reliable,
        "warnings": result.warnings,
        "audio_diagnostics": result.audio_diagnostics,
        "timings_ms": {
            "upload_ms": round(upload_ms, 1),
            "preprocessing_ms": round(result.preprocessing_ms, 1),
            "whisper_ms": round(result.whisper_ms, 1),
            "total_ms": round(total_ms, 1),
        },
    }


@app.post("/speech-to-speech", tags=["Speech to Speech"])
async def speech_to_speech(
    audio: UploadFile = File(...),
    source_language: Optional[str] = Form(default="auto"),
    target_language: str = Form(...),
    voice_gender: Optional[str] = Form(default="female"),
    voice_id: Optional[str] = Form(default=None),
    rate: Optional[str] = Form(default="+0%"),
    pitch: Optional[str] = Form(default="+0Hz"),
    processing_mode: Optional[str] = Form(default="balanced"),
):
    """Module 4: Preprocess -> Whisper STT -> Gemini Translate -> Edge TTS."""
    total_t0 = time.perf_counter()
    mode = _normalize_mode(processing_mode)
    target_code = target_language.strip().lower()
    if target_code not in SUPPORTED_LANGUAGES:
        supported = ", ".join(SUPPORTED_LANGUAGES.keys())
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported target language '{target_language}'. Supported codes: {supported}.",
        )

    temp_path, upload_ms = await _save_upload_to_temp(audio)
    try:
        transcription = await stt_service.transcribe(
            audio_path=temp_path,
            language=source_language,
            processing_mode=mode,
        )
    finally:
        temp_path.unlink(missing_ok=True)

    if not transcription.text:
        raise HTTPException(
            status_code=422,
            detail="No clear speech was detected in the audio. Please try speaking louder or closer to the microphone.",
        )

    effective_source = (
        source_language.strip().lower()
        if source_language and source_language.strip().lower() not in ("auto", "")
        else "auto"
    )
    translation = await translator_service.translate(
        text=transcription.text,
        source_lang=effective_source,
        target_lang=target_code,
        is_speech_transcript=True,
        processing_mode=mode,
    )

    synthesis = await tts_service.synthesize(
        text=translation.translated_text,
        language=target_code,
        gender=voice_gender,
        voice_id=voice_id,
        rate=rate,
        pitch=pitch,
    )

    total_ms = (time.perf_counter() - total_t0) * 1000.0
    logger.info(
        "STS | mode=%s | upload=%.0fms | prep=%.0fms | whisper=%.0fms | gemini=%.0fms | tts=%.0fms | total=%.0fms",
        mode,
        upload_ms,
        transcription.preprocessing_ms,
        transcription.whisper_ms,
        translation.duration_ms,
        synthesis.duration_ms,
        total_ms,
    )

    return {
        "transcript": transcription.text,
        "detected_language": transcription.detected_language,
        "detected_language_name": transcription.detected_language_name,
        "duration_seconds": transcription.duration_seconds,
        "stt_model": transcription.model,
        "confidence_level": transcription.confidence_level,
        "low_confidence": transcription.low_confidence,
        "language_reliable": transcription.language_reliable,
        "warnings": transcription.warnings,
        "audio_diagnostics": transcription.audio_diagnostics,
        "translated_text": translation.translated_text,
        "translation_model": translation.model,
        "translation_cached": translation.cached,
        "translation_skipped": translation.skipped,
        "source_language": translation.source_language,
        "source_language_name": translation.source_language_name,
        "target_language": synthesis.language,
        "target_language_name": resolve_language_name(synthesis.language),
        "audio_id": synthesis.audio_id,
        "audio_url": f"/audio/{synthesis.audio_id}",
        "download_url": f"/audio/{synthesis.audio_id}?download=true",
        "filename": synthesis.filename,
        "voice": synthesis.voice,
        "voice_label": synthesis.voice_label,
        "rate": synthesis.rate,
        "pitch": synthesis.pitch,
        "size_bytes": synthesis.size_bytes,
        "tts_cached": synthesis.cached,
        "mime_type": "audio/mpeg",
        "processing_mode": mode,
        "timings_ms": {
            "upload_ms": round(upload_ms, 1),
            "preprocessing_ms": round(transcription.preprocessing_ms, 1),
            "whisper_ms": round(transcription.whisper_ms, 1),
            "translation_ms": round(translation.duration_ms, 1),
            "tts_ms": round(synthesis.duration_ms, 1),
            "total_ms": round(total_ms, 1),
        },
    }


@app.get("/audio/{audio_id}", tags=["Audio"])
async def get_audio(
    audio_id: str,
    download: bool = Query(default=False),
    filename: Optional[str] = Query(default=None),
):
    """Stream or download a synthesized MP3 audio file generated by Edge TTS."""
    audio_path = tts_service.get_audio_path(audio_id)
    if not audio_path:
        raise HTTPException(
            status_code=404,
            detail="Audio file not found or expired. Please regenerate the speech.",
        )

    safe_name = f"aakhil_translator_{audio_id[:8]}.mp3"
    if filename:
        cleaned = "".join(ch for ch in filename if ch.isalnum() or ch in ("_", "-", "."))
        if cleaned and cleaned.endswith(".mp3"):
            safe_name = cleaned

    return FileResponse(
        path=audio_path,
        media_type="audio/mpeg",
        filename=safe_name if download else None,
        headers={"Accept-Ranges": "bytes"},
    )

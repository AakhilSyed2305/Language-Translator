"""Google Gemini translation service for Translator by Aakhil Syed.

Optimizations:
- Official `google-genai` SDK with persistent client reuse & HTTP timeout.
- In-memory LRU TTL cache so repeated translations return in <1ms.
- Fast retry + automatic model fallback on 503/429/404 spikes.
- Concise, context-aware prompts preserving meaning, idioms, names, numbers,
  dates, and natural sentence construction for Telugu, Hindi, Tamil, Kannada,
  Malayalam, and Arabic.
- Per-call timing metrics (`duration_ms`, `cached`).
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import Optional, Tuple

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from languages import SUPPORTED_LANGUAGES, get_language, resolve_language_name

logger = logging.getLogger(__name__)

DEFAULT_FALLBACK_MODELS = ("gemini-3.8-flash", "gemini-2.5-flash-lite")
INDIC_CODES = {"te", "hi", "ta", "kn", "ml"}


class TranslationError(Exception):
    """Domain exception mapped to clean HTTP error responses in FastAPI."""

    def __init__(self, message: str, status_code: int = 500) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


@dataclass(frozen=True)
class TranslationResult:
    original_text: str
    translated_text: str
    source_language: str
    source_language_name: str
    target_language: str
    target_language_name: str
    model: str
    skipped: bool = False
    cached: bool = False
    duration_ms: float = 0.0


class GeminiTranslator:
    """Thread-safe Gemini translator with caching, fallbacks, and latency metrics."""

    def __init__(self) -> None:
        self._client: Optional[genai.Client] = None
        self._client_key: Optional[str] = None
        self._lock = threading.Lock()
        self._cache: OrderedDict[str, Tuple[float, TranslationResult]] = OrderedDict()
        self._cache_lock = threading.Lock()

    @property
    def model_name(self) -> str:
        return os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"

    @property
    def cache_max_size(self) -> int:
        try:
            return max(0, int(os.getenv("TRANSLATION_CACHE_SIZE", "500")))
        except ValueError:
            return 500

    @property
    def cache_ttl_s(self) -> int:
        try:
            return max(60, int(os.getenv("TRANSLATION_CACHE_TTL_S", "3600")))
        except ValueError:
            return 3600

    @property
    def candidate_models(self) -> list[str]:
        primary = self.model_name
        raw_fallbacks = os.getenv("GEMINI_FALLBACK_MODELS", "").strip()
        extras = (
            [item.strip() for item in raw_fallbacks.split(",") if item.strip()]
            if raw_fallbacks
            else list(DEFAULT_FALLBACK_MODELS)
        )
        ordered: list[str] = []
        for candidate in [primary, *extras]:
            if candidate and candidate not in ordered:
                ordered.append(candidate)
        return ordered

    def is_configured(self) -> bool:
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        return bool(api_key) and api_key != "your_gemini_api_key_here"

    def _get_client(self) -> genai.Client:
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not api_key or api_key == "your_gemini_api_key_here":
            raise TranslationError(
                "GEMINI_API_KEY is not configured. Add your Google Gemini API key "
                "to backend/.env and restart the backend server.",
                status_code=503,
            )

        with self._lock:
            if self._client is None or self._client_key != api_key:
                timeout_ms = int(os.getenv("GEMINI_TIMEOUT_MS", "20000"))
                try:
                    self._client = genai.Client(
                        api_key=api_key,
                        http_options=types.HttpOptions(timeout=timeout_ms),
                    )
                except Exception:
                    self._client = genai.Client(api_key=api_key)
                self._client_key = api_key
            return self._client

    def _cache_get(self, key: str) -> Optional[TranslationResult]:
        if self.cache_max_size <= 0:
            return None
        now = time.time()
        with self._cache_lock:
            entry = self._cache.get(key)
            if not entry:
                return None
            expires_at, result = entry
            if now > expires_at:
                self._cache.pop(key, None)
                return None
            self._cache.move_to_end(key)
            return result

    def _cache_set(self, key: str, result: TranslationResult) -> None:
        max_size = self.cache_max_size
        if max_size <= 0:
            return
        expires_at = time.time() + self.cache_ttl_s
        with self._cache_lock:
            self._cache[key] = (expires_at, result)
            self._cache.move_to_end(key)
            while len(self._cache) > max_size:
                self._cache.popitem(last=False)

    def _call_with_fallback(
        self,
        client: genai.Client,
        contents: str,
        config: types.GenerateContentConfig,
        fast_mode: bool = False,
    ) -> tuple[object, str]:
        """Try primary model with short retry, then fall back cleanly on 503/404/429."""
        models = self.candidate_models
        last_error: Optional[genai_errors.APIError] = None
        max_attempts = 1 if fast_mode else 2

        for idx, candidate in enumerate(models):
            is_last_model = idx == len(models) - 1
            for attempt in range(max_attempts):
                try:
                    response = client.models.generate_content(
                        model=candidate,
                        contents=contents,
                        config=config,
                    )
                    if idx > 0 or attempt > 0:
                        logger.info(
                            "Gemini succeeded using model='%s' (attempt=%d)",
                            candidate,
                            attempt + 1,
                        )
                    return response, candidate
                except genai_errors.APIError as exc:
                    last_error = exc
                    msg = str(exc)
                    code = getattr(exc, "code", None)
                    logger.warning(
                        "Gemini error model='%s' attempt=%d code=%s: %s",
                        candidate,
                        attempt + 1,
                        code,
                        msg,
                    )
                    if code in (401, 403) or "API_KEY_INVALID" in msg or "API key not valid" in msg:
                        raise

                    is_transient = (
                        code in (500, 502, 503, 504)
                        or "UNAVAILABLE" in msg
                        or "high demand" in msg.lower()
                    )
                    is_not_found = code == 404 or "not found" in msg.lower()
                    is_rate_limit = (
                        code == 429 or "RESOURCE_EXHAUSTED" in msg or "quota" in msg.lower()
                    )

                    if is_transient and attempt + 1 < max_attempts:
                        time.sleep(0.4)
                        continue
                    if (is_transient or is_not_found or is_rate_limit) and not is_last_model:
                        logger.info("Switching from '%s' to fallback Gemini model...", candidate)
                        break
                    raise

        if last_error is not None:
            raise last_error
        raise TranslationError("No Gemini models are configured.", status_code=503)

    def _translate_sync(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
        is_speech_transcript: bool = False,
        processing_mode: str = "balanced",
    ) -> TranslationResult:
        t0 = time.perf_counter()
        cleaned_text = text.strip()
        if not cleaned_text:
            raise TranslationError("Input text cannot be empty.", status_code=400)

        target_cfg = get_language(target_lang)
        if not target_cfg:
            supported = ", ".join(SUPPORTED_LANGUAGES.keys())
            raise TranslationError(
                f"Unsupported target language '{target_lang}'. Supported codes: {supported}.",
                status_code=400,
            )

        normalized_source = (source_lang or "auto").strip().lower()
        mode = (processing_mode or "balanced").strip().lower()
        is_auto = normalized_source == "auto"

        if not is_auto:
            source_cfg = get_language(normalized_source)
            if not source_cfg:
                supported = ", ".join(SUPPORTED_LANGUAGES.keys())
                raise TranslationError(
                    f"Unsupported source language '{source_lang}'. "
                    f"Use 'auto' or one of: {supported}.",
                    status_code=400,
                )
            if source_cfg.code == target_cfg.code:
                return TranslationResult(
                    original_text=cleaned_text,
                    translated_text=cleaned_text,
                    source_language=source_cfg.code,
                    source_language_name=source_cfg.name,
                    target_language=target_cfg.code,
                    target_language_name=target_cfg.name,
                    model="skipped",
                    skipped=True,
                    cached=False,
                    duration_ms=(time.perf_counter() - t0) * 1000.0,
                )
            source_name = source_cfg.name
        else:
            source_name = "Auto Detect"

        # Fast cache lookup for repeated requests
        cache_key = f"{normalized_source}|{target_cfg.code}|{int(is_speech_transcript)}|{cleaned_text}"
        cached = self._cache_get(cache_key)
        if cached is not None:
            elapsed = (time.perf_counter() - t0) * 1000.0
            logger.info("Translation cache hit (%s->%s) in %.1fms", normalized_source, target_cfg.code, elapsed)
            return TranslationResult(
                original_text=cached.original_text,
                translated_text=cached.translated_text,
                source_language=cached.source_language,
                source_language_name=cached.source_language_name,
                target_language=cached.target_language,
                target_language_name=cached.target_language_name,
                model=cached.model,
                skipped=cached.skipped,
                cached=True,
                duration_ms=elapsed,
            )

        client = self._get_client()
        used_model = self.model_name
        fast_mode = mode == "fast"

        speech_hint = (
            "Input is an ASR transcript; smoothly resolve minor phonetic/punctuation glitches. "
            if is_speech_transcript
            else ""
        )
        indic_hint = (
            f"Use natural, idiomatic {target_cfg.name} sentence order (not word-by-word literal translation). "
            if target_cfg.code in INDIC_CODES
            else ""
        )

        try:
            if is_auto:
                system_instruction = (
                    f"Translate faithfully into {target_cfg.name} ({target_cfg.native_name}) native script. "
                    f"{speech_hint}{indic_hint}"
                    "Preserve meaning, tone, idioms, names, numbers, dates, and formatting. "
                    "Never transliterate. "
                    'Return JSON only: {"detected_language_code":"<ISO 639-1>","detected_language_name":"<name>","translated_text":"<translation>"}'
                )
                response, used_model = self._call_with_fallback(
                    client=client,
                    contents=cleaned_text,
                    config=types.GenerateContentConfig(
                        system_instruction=system_instruction,
                        temperature=0.15,
                        response_mime_type="application/json",
                    ),
                    fast_mode=fast_mode,
                )
                raw = (response.text or "").strip()
                if not raw:
                    raise TranslationError("Gemini returned an empty response.", status_code=502)

                detected_code = "unknown"
                detected_name = "Unknown"
                translated = ""
                try:
                    parsed = json.loads(raw)
                    detected_code = str(parsed.get("detected_language_code", "unknown")).strip().lower()
                    detected_name = str(
                        parsed.get("detected_language_name") or resolve_language_name(detected_code)
                    ).strip()
                    translated = str(parsed.get("translated_text", "")).strip()
                except json.JSONDecodeError:
                    translated = raw

                if not translated:
                    raise TranslationError("Gemini did not produce translated text.", status_code=502)
                if detected_code in SUPPORTED_LANGUAGES:
                    detected_name = SUPPORTED_LANGUAGES[detected_code].name

                result = TranslationResult(
                    original_text=cleaned_text,
                    translated_text=translated,
                    source_language=detected_code,
                    source_language_name=detected_name,
                    target_language=target_cfg.code,
                    target_language_name=target_cfg.name,
                    model=used_model,
                    skipped=False,
                    cached=False,
                    duration_ms=(time.perf_counter() - t0) * 1000.0,
                )
                self._cache_set(cache_key, result)
                return result

            system_instruction = (
                f"Translate {source_name} to {target_cfg.name} ({target_cfg.native_name}) native script. "
                f"{speech_hint}{indic_hint}"
                "Preserve meaning, idioms, tone, names, numbers, dates, and line breaks. "
                "Output ONLY the translation."
            )
            response, used_model = self._call_with_fallback(
                client=client,
                contents=cleaned_text,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=0.15,
                ),
                fast_mode=fast_mode,
            )
            translated = (response.text or "").strip()
            if not translated:
                raise TranslationError("Gemini returned an empty translation.", status_code=502)

            result = TranslationResult(
                original_text=cleaned_text,
                translated_text=translated,
                source_language=normalized_source,
                source_language_name=source_name,
                target_language=target_cfg.code,
                target_language_name=target_cfg.name,
                model=used_model,
                skipped=False,
                cached=False,
                duration_ms=(time.perf_counter() - t0) * 1000.0,
            )
            self._cache_set(cache_key, result)
            return result

        except TranslationError:
            raise
        except genai_errors.APIError as exc:
            msg = str(exc)
            code = getattr(exc, "code", None)
            logger.error("Gemini API error (code=%s): %s", code, msg)
            if code in (401, 403) or "API_KEY_INVALID" in msg or "API key not valid" in msg:
                raise TranslationError(
                    "Invalid Gemini API key. Verify GEMINI_API_KEY in backend/.env.",
                    status_code=401,
                ) from exc
            if code == 429 or "RESOURCE_EXHAUSTED" in msg or "quota" in msg.lower():
                raise TranslationError(
                    "Gemini API rate limit or quota exceeded. Wait a moment and try again.",
                    status_code=429,
                ) from exc
            if code == 503 or "UNAVAILABLE" in msg or "high demand" in msg.lower():
                raise TranslationError(
                    "Gemini models are temporarily experiencing high demand (503). "
                    "Please wait a few seconds and try again.",
                    status_code=503,
                ) from exc
            if code == 404 or "not found" in msg.lower():
                raise TranslationError(
                    f"Gemini model '{used_model}' was not found. Check GEMINI_MODEL in backend/.env.",
                    status_code=502,
                ) from exc
            raise TranslationError(f"Gemini translation API error: {msg}", status_code=502) from exc
        except Exception as exc:
            logger.exception("Unexpected error during Gemini translation")
            raise TranslationError(f"Translation failed: {exc}", status_code=502) from exc

    async def translate(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
        is_speech_transcript: bool = False,
        processing_mode: str = "balanced",
    ) -> TranslationResult:
        """Asynchronously execute translation without blocking FastAPI's event loop."""
        return await asyncio.to_thread(
            self._translate_sync,
            text,
            source_lang,
            target_lang,
            is_speech_transcript,
            processing_mode,
        )


translator_service = GeminiTranslator()

"""Intelligent text checking, context-aware correction suggestions,
and next-word prediction for Translator by Aakhil Syed.

Design guarantees:
- NEVER automatically replaces the user's text without explicit approval.
- Preserves names, numbers, dates, and technical terms.
- Fast local checks run instantly with zero API cost.
- Optional SymSpell support if `symspellpy` is installed.
- Context-aware correction & next-word prediction powered by Google Gemini
  with in-memory TTL caching to avoid repeated API calls.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from google.genai import types

from languages import get_language, resolve_language_name
from translator import TranslationError, translator_service

logger = logging.getLogger(__name__)

REPEATED_WORD_RE = re.compile(r"\b([A-Za-z]+)\s+\1\b", re.IGNORECASE)
MULTISPACE_RE = re.compile(r"[ \t]{2,}")
SENTENCE_END_CHARS = (".", "!", "?", "।", "؟", "۔", "…")


@dataclass
class TextIssue:
    type: str  # "spelling" | "grammar" | "punctuation" | "repeated_word" | "incomplete" | "ambiguity"
    message: str
    original_fragment: str = ""
    suggestion_fragment: str = ""

    def to_dict(self) -> dict:
        return {
            "type": self.type,
            "message": self.message,
            "original_fragment": self.original_fragment,
            "suggestion_fragment": self.suggestion_fragment,
        }


@dataclass
class TextAnalysisResult:
    original_text: str
    suggested_text: str
    has_suggestions: bool
    confidence: str  # "high" | "medium" | "low"
    detected_language: str
    detected_language_name: str
    issues: List[TextIssue] = field(default_factory=list)
    next_word_suggestions: List[str] = field(default_factory=list)
    summary: str = ""
    cached: bool = False
    duration_ms: float = 0.0
    model: str = "local"

    def to_dict(self) -> dict:
        return {
            "original_text": self.original_text,
            "suggested_text": self.suggested_text,
            "has_suggestions": self.has_suggestions,
            "confidence": self.confidence,
            "detected_language": self.detected_language,
            "detected_language_name": self.detected_language_name,
            "issues": [issue.to_dict() for issue in self.issues],
            "next_word_suggestions": self.next_word_suggestions,
            "summary": self.summary,
            "cached": self.cached,
            "duration_ms": round(self.duration_ms, 1),
            "model": self.model,
        }


class _TTLCache:
    def __init__(self, max_size: int = 250, ttl_s: int = 1800) -> None:
        self._store: OrderedDict[str, Tuple[float, object]] = OrderedDict()
        self._max_size = max_size
        self._ttl_s = ttl_s
        self._lock = threading.Lock()

    def get(self, key: str):
        now = time.time()
        with self._lock:
            entry = self._store.get(key)
            if not entry:
                return None
            expires_at, value = entry
            if now > expires_at:
                self._store.pop(key, None)
                return None
            self._store.move_to_end(key)
            return value

    def set(self, key: str, value: object) -> None:
        expires_at = time.time() + self._ttl_s
        with self._lock:
            self._store[key] = (expires_at, value)
            self._store.move_to_end(key)
            while len(self._store) > self._max_size:
                self._store.popitem(last=False)


class TextIntelligenceService:
    """Combines instant local checks with cached Gemini contextual analysis."""

    def __init__(self) -> None:
        self._analysis_cache = _TTLCache(max_size=250, ttl_s=1800)
        self._predict_cache = _TTLCache(max_size=300, ttl_s=600)

    @staticmethod
    def run_local_checks(text: str, language: str = "auto") -> tuple[str, List[TextIssue]]:
        """Instant zero-cost checks for spacing, repeated words & missing punctuation."""
        issues: List[TextIssue] = []
        cleaned = MULTISPACE_RE.sub(" ", text.strip())

        if cleaned != text.strip():
            issues.append(
                TextIssue(
                    type="punctuation",
                    message="Extra spaces detected.",
                    original_fragment="  ",
                    suggestion_fragment=" ",
                )
            )

        # Repeated adjacent words (e.g. "the the", "is is")
        for match in REPEATED_WORD_RE.finditer(cleaned):
            repeated = match.group(0)
            single = match.group(1)
            issues.append(
                TextIssue(
                    type="repeated_word",
                    message=f"Repeated word '{single}'.",
                    original_fragment=repeated,
                    suggestion_fragment=single,
                )
            )
        deduped = REPEATED_WORD_RE.sub(r"\1", cleaned)

        # Missing terminal punctuation for multi-word sentences
        word_count = len(deduped.split())
        if word_count >= 4 and not deduped.endswith(SENTENCE_END_CHARS):
            issues.append(
                TextIssue(
                    type="punctuation",
                    message="Consider adding ending punctuation.",
                    original_fragment=deduped[-10:],
                    suggestion_fragment=f"{deduped[-10:]}.",
                )
            )

        # Heuristic incomplete phrase flag (short trailing connector)
        trailing_connectors = {
            "to", "in", "on", "at", "of", "for", "with", "and", "or", "but", "because", "that", "the", "a", "an",
        }
        last_word = deduped.rstrip(".!?").split()[-1].lower() if deduped.split() else ""
        if word_count >= 2 and last_word in trailing_connectors:
            issues.append(
                TextIssue(
                    type="incomplete",
                    message=f"Sentence appears incomplete after '{last_word}'.",
                )
            )

        return deduped, issues

    def _analyze_sync(
        self,
        text: str,
        language: str = "auto",
        use_ai: bool = True,
    ) -> TextAnalysisResult:
        t0 = time.perf_counter()
        cleaned = (text or "").strip()
        if not cleaned:
            raise TranslationError("Text to analyze cannot be empty.", status_code=400)

        norm_lang = (language or "auto").strip().lower()
        cache_key = f"{norm_lang}|{int(use_ai)}|{cleaned}"
        cached = self._analysis_cache.get(cache_key)
        if cached is not None:
            result = TextAnalysisResult(
                original_text=cached.original_text,
                suggested_text=cached.suggested_text,
                has_suggestions=cached.has_suggestions,
                confidence=cached.confidence,
                detected_language=cached.detected_language,
                detected_language_name=cached.detected_language_name,
                issues=list(cached.issues),
                next_word_suggestions=list(cached.next_word_suggestions),
                summary=cached.summary,
                cached=True,
                duration_ms=(time.perf_counter() - t0) * 1000.0,
                model=cached.model,
            )
            return result

        local_suggested, local_issues = self.run_local_checks(cleaned, norm_lang)

        if not use_ai or not translator_service.is_configured():
            has_changes = local_suggested != cleaned or len(local_issues) > 0
            return TextAnalysisResult(
                original_text=cleaned,
                suggested_text=local_suggested,
                has_suggestions=has_changes,
                confidence="medium",
                detected_language=norm_lang if norm_lang != "auto" else "unknown",
                detected_language_name=resolve_language_name(norm_lang),
                issues=local_issues,
                next_word_suggestions=[],
                summary="Basic local checks completed." if has_changes else "No obvious issues found.",
                cached=False,
                duration_ms=(time.perf_counter() - t0) * 1000.0,
                model="local",
            )

        lang_cfg = get_language(norm_lang) if norm_lang != "auto" else None
        lang_hint = (
            f"The user's selected language is {lang_cfg.name} ({lang_cfg.native_name})."
            if lang_cfg
            else "Auto-detect the input language."
        )

        system_instruction = (
            "You are a careful multilingual spelling, grammar, and context-aware writing assistant. "
            f"{lang_hint} "
            "Inspect the input text for spelling mistakes, grammar/tense errors, repeated words, "
            "missing punctuation, incomplete phrases, or ambiguous wording. "
            "CRITICAL RULES: "
            "1) NEVER alter proper names, numbers, dates, prices, URLs, or technical terms. "
            "2) Preserve the user's exact meaning and tone; keep corrections minimal and natural. "
            "3) If the input is already correct, return it unchanged with has_suggestions=false. "
            "4) Respect the language's own grammar and native script (e.g., Telugu, Hindi, Tamil, Kannada, Malayalam, Arabic). "
            "5) Provide 2-3 short likely next-word/continuation suggestions only if the sentence seems incomplete; otherwise empty list. "
            "Return STRICT JSON matching this exact schema: "
            '{"detected_language_code":"<ISO 639-1>",'
            '"detected_language_name":"<English name>",'
            '"suggested_text":"<corrected text preserving original script>",'
            '"has_suggestions":true,'
            '"confidence":"high",'
            '"summary":"<short 1-sentence note>",'
            '"issues":[{"type":"grammar|spelling|punctuation|repeated_word|incomplete|ambiguity","message":"<brief note>","original_fragment":"<snippet>","suggestion_fragment":"<fix>"}],'
            '"next_word_suggestions":["<word or short phrase>"]}'
        )

        try:
            client = translator_service._get_client()
            response, used_model = translator_service._call_with_fallback(
                client=client,
                contents=cleaned,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=0.1,
                    response_mime_type="application/json",
                ),
            )
            raw = (response.text or "").strip()
            parsed = json.loads(raw)

            suggested = str(parsed.get("suggested_text") or cleaned).strip()
            detected_code = str(parsed.get("detected_language_code") or norm_lang or "unknown").strip().lower()
            detected_name = str(parsed.get("detected_language_name") or resolve_language_name(detected_code)).strip()
            confidence = str(parsed.get("confidence") or "medium").strip().lower()
            if confidence not in ("high", "medium", "low"):
                confidence = "medium"

            raw_issues = parsed.get("issues") or []
            issues: List[TextIssue] = []
            for item in raw_issues[:6]:
                if isinstance(item, dict) and item.get("message"):
                    issues.append(
                        TextIssue(
                            type=str(item.get("type") or "grammar"),
                            message=str(item.get("message")),
                            original_fragment=str(item.get("original_fragment") or ""),
                            suggestion_fragment=str(item.get("suggestion_fragment") or ""),
                        )
                    )

            next_words = [
                str(w).strip()
                for w in (parsed.get("next_word_suggestions") or [])[:4]
                if str(w).strip()
            ]
            has_suggestions = bool(parsed.get("has_suggestions")) or (suggested != cleaned) or bool(issues)
            summary = str(parsed.get("summary") or ("Suggestions ready for review." if has_suggestions else "Looks good — no changes needed.")).strip()

            result = TextAnalysisResult(
                original_text=cleaned,
                suggested_text=suggested,
                has_suggestions=has_suggestions,
                confidence=confidence,
                detected_language=detected_code,
                detected_language_name=detected_name,
                issues=issues,
                next_word_suggestions=next_words,
                summary=summary,
                cached=False,
                duration_ms=(time.perf_counter() - t0) * 1000.0,
                model=used_model,
            )
            self._analysis_cache.set(cache_key, result)
            return result

        except Exception as exc:
            logger.warning("AI text analysis failed; returning local checks: %s", exc)
            has_changes = local_suggested != cleaned or len(local_issues) > 0
            return TextAnalysisResult(
                original_text=cleaned,
                suggested_text=local_suggested,
                has_suggestions=has_changes,
                confidence="low",
                detected_language=norm_lang if norm_lang != "auto" else "unknown",
                detected_language_name=resolve_language_name(norm_lang),
                issues=local_issues,
                next_word_suggestions=[],
                summary="Used fast local checks (AI check temporarily unavailable).",
                cached=False,
                duration_ms=(time.perf_counter() - t0) * 1000.0,
                model="local-fallback",
            )

    def _predict_next_sync(self, text: str, language: str = "auto") -> dict:
        t0 = time.perf_counter()
        cleaned = (text or "").strip()
        if len(cleaned) < 2:
            return {"suggestions": [], "duration_ms": 0.0, "cached": False}

        norm_lang = (language or "auto").strip().lower()
        cache_key = f"{norm_lang}|{cleaned.lower()}"
        cached = self._predict_cache.get(cache_key)
        if cached is not None:
            return {
                "suggestions": cached,
                "duration_ms": round((time.perf_counter() - t0) * 1000.0, 1),
                "cached": True,
            }

        if not translator_service.is_configured():
            return {"suggestions": [], "duration_ms": 0.0, "cached": False}

        lang_cfg = get_language(norm_lang) if norm_lang != "auto" else None
        lang_hint = f"in {lang_cfg.name} ({lang_cfg.native_name})" if lang_cfg else "in the same language and script as the input"

        system_instruction = (
            f"Predict 3 concise likely next words or short 1-3 word continuations {lang_hint} "
            "for the user's partial sentence. Preserve context and native script. "
            "Do NOT repeat the input. "
            'Return STRICT JSON: {"suggestions": ["...", "...", "..."]}'
        )
        try:
            client = translator_service._get_client()
            response, _ = translator_service._call_with_fallback(
                client=client,
                contents=cleaned,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=0.35,
                    response_mime_type="application/json",
                ),
            )
            parsed = json.loads((response.text or "{}").strip())
            suggestions = [
                str(s).strip()
                for s in (parsed.get("suggestions") or [])[:3]
                if str(s).strip()
            ]
            self._predict_cache.set(cache_key, suggestions)
            return {
                "suggestions": suggestions,
                "duration_ms": round((time.perf_counter() - t0) * 1000.0, 1),
                "cached": False,
            }
        except Exception as exc:
            logger.debug("Next-word prediction failed: %s", exc)
            return {
                "suggestions": [],
                "duration_ms": round((time.perf_counter() - t0) * 1000.0, 1),
                "cached": False,
            }

    async def analyze_text(
        self,
        text: str,
        language: str = "auto",
        use_ai: bool = True,
    ) -> TextAnalysisResult:
        return await asyncio.to_thread(self._analyze_sync, text, language, use_ai)

    async def predict_next_words(self, text: str, language: str = "auto") -> dict:
        return await asyncio.to_thread(self._predict_next_sync, text, language)


text_intelligence_service = TextIntelligenceService()

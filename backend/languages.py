"""Centralized, extensible language registry for the Multilingual Translator.

To add a new language, simply append a new entry to `SUPPORTED_LANGUAGES`
using its ISO 639-1 code, display name, native script name, Whisper code,
text direction (rtl), and valid Microsoft Edge TTS neural voices.
Both the FastAPI backend and the React frontend (via GET /languages) read
from this single source of truth.
"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from typing import Dict, List, Optional


@dataclass(frozen=True)
class VoiceOption:
    id: str
    label: str
    gender: str  # "female" | "male"
    locale: str


@dataclass(frozen=True)
class LanguageConfig:
    code: str
    name: str
    native_name: str
    whisper_code: str
    rtl: bool
    flag_code: str  # Short uppercase badge label (works reliably on Windows)
    voices: tuple[VoiceOption, ...]

    @property
    def default_voice(self) -> VoiceOption:
        return self.voices[0]

    def get_voice(self, gender: Optional[str] = None, voice_id: Optional[str] = None) -> VoiceOption:
        if voice_id:
            for voice in self.voices:
                if voice.id == voice_id:
                    return voice
        if gender:
            normalized = gender.strip().lower()
            for voice in self.voices:
                if voice.gender == normalized:
                    return voice
        return self.default_voice

    def to_dict(self) -> dict:
        data = asdict(self)
        data["default_voice"] = self.default_voice.id
        return data


SUPPORTED_LANGUAGES: Dict[str, LanguageConfig] = {
    "en": LanguageConfig(
        code="en",
        name="English",
        native_name="English",
        whisper_code="en",
        rtl=False,
        flag_code="EN",
        voices=(
            VoiceOption("en-IN-NeerjaNeural", "Neerja (India)", "female", "en-IN"),
            VoiceOption("en-IN-PrabhatNeural", "Prabhat (India)", "male", "en-IN"),
            VoiceOption("en-US-AriaNeural", "Aria (US)", "female", "en-US"),
            VoiceOption("en-US-GuyNeural", "Guy (US)", "male", "en-US"),
            VoiceOption("en-US-JennyNeural", "Jenny (US)", "female", "en-US"),
            VoiceOption("en-US-ChristopherNeural", "Christopher (US)", "male", "en-US"),
        ),
    ),
    "te": LanguageConfig(
        code="te",
        name="Telugu",
        native_name="తెలుగు",
        whisper_code="te",
        rtl=False,
        flag_code="TE",
        voices=(
            VoiceOption("te-IN-ShrutiNeural", "Shruti (India)", "female", "te-IN"),
            VoiceOption("te-IN-MohanNeural", "Mohan (India)", "male", "te-IN"),
        ),
    ),
    "hi": LanguageConfig(
        code="hi",
        name="Hindi",
        native_name="हिन्दी",
        whisper_code="hi",
        rtl=False,
        flag_code="HI",
        voices=(
            VoiceOption("hi-IN-SwaraNeural", "Swara (India)", "female", "hi-IN"),
            VoiceOption("hi-IN-MadhurNeural", "Madhur (India)", "male", "hi-IN"),
        ),
    ),
    "ta": LanguageConfig(
        code="ta",
        name="Tamil",
        native_name="தமிழ்",
        whisper_code="ta",
        rtl=False,
        flag_code="TA",
        voices=(
            VoiceOption("ta-IN-PallaviNeural", "Pallavi (India)", "female", "ta-IN"),
            VoiceOption("ta-IN-ValluvarNeural", "Valluvar (India)", "male", "ta-IN"),
            VoiceOption("ta-SG-VenbaNeural", "Venba (Singapore)", "female", "ta-SG"),
            VoiceOption("ta-SG-AnbuNeural", "Anbu (Singapore)", "male", "ta-SG"),
            VoiceOption("ta-LK-SaranyaNeural", "Saranya (Sri Lanka)", "female", "ta-LK"),
            VoiceOption("ta-LK-KumarNeural", "Kumar (Sri Lanka)", "male", "ta-LK"),
            VoiceOption("ta-MY-KaniNeural", "Kani (Malaysia)", "female", "ta-MY"),
            VoiceOption("ta-MY-SuryaNeural", "Surya (Malaysia)", "male", "ta-MY"),
        ),
    ),
    "kn": LanguageConfig(
        code="kn",
        name="Kannada",
        native_name="ಕನ್ನಡ",
        whisper_code="kn",
        rtl=False,
        flag_code="KN",
        voices=(
            VoiceOption("kn-IN-SapnaNeural", "Sapna (India)", "female", "kn-IN"),
            VoiceOption("kn-IN-GaganNeural", "Gagan (India)", "male", "kn-IN"),
        ),
    ),
    "ml": LanguageConfig(
        code="ml",
        name="Malayalam",
        native_name="മലയാളം",
        whisper_code="ml",
        rtl=False,
        flag_code="ML",
        voices=(
            VoiceOption("ml-IN-SobhanaNeural", "Sobhana (India)", "female", "ml-IN"),
            VoiceOption("ml-IN-MidhunNeural", "Midhun (India)", "male", "ml-IN"),
        ),
    ),
    "es": LanguageConfig(
        code="es",
        name="Spanish",
        native_name="Español",
        whisper_code="es",
        rtl=False,
        flag_code="ES",
        voices=(
            VoiceOption("es-ES-ElviraNeural", "Elvira (Spain)", "female", "es-ES"),
            VoiceOption("es-ES-AlvaroNeural", "Alvaro (Spain)", "male", "es-ES"),
            VoiceOption("es-MX-DaliaNeural", "Dalia (Mexico)", "female", "es-MX"),
            VoiceOption("es-MX-JorgeNeural", "Jorge (Mexico)", "male", "es-MX"),
        ),
    ),
    "fr": LanguageConfig(
        code="fr",
        name="French",
        native_name="Français",
        whisper_code="fr",
        rtl=False,
        flag_code="FR",
        voices=(
            VoiceOption("fr-FR-DeniseNeural", "Denise (France)", "female", "fr-FR"),
            VoiceOption("fr-FR-HenriNeural", "Henri (France)", "male", "fr-FR"),
            VoiceOption("fr-CA-SylvieNeural", "Sylvie (Canada)", "female", "fr-CA"),
            VoiceOption("fr-CA-JeanNeural", "Jean (Canada)", "male", "fr-CA"),
        ),
    ),
    "de": LanguageConfig(
        code="de",
        name="German",
        native_name="Deutsch",
        whisper_code="de",
        rtl=False,
        flag_code="DE",
        voices=(
            VoiceOption("de-DE-KatjaNeural", "Katja (Germany)", "female", "de-DE"),
            VoiceOption("de-DE-KillianNeural", "Killian (Germany)", "male", "de-DE"),
            VoiceOption("de-DE-AmalaNeural", "Amala (Germany)", "female", "de-DE"),
            VoiceOption("de-DE-ConradNeural", "Conrad (Germany)", "male", "de-DE"),
        ),
    ),
    "ar": LanguageConfig(
        code="ar",
        name="Arabic",
        native_name="العربية",
        whisper_code="ar",
        rtl=True,
        flag_code="AR",
        voices=(
            VoiceOption("ar-SA-ZariyahNeural", "Zariyah (Saudi Arabia)", "female", "ar-SA"),
            VoiceOption("ar-SA-HamedNeural", "Hamed (Saudi Arabia)", "male", "ar-SA"),
            VoiceOption("ar-EG-SalmaNeural", "Salma (Egypt)", "female", "ar-EG"),
            VoiceOption("ar-EG-ShakirNeural", "Shakir (Egypt)", "male", "ar-EG"),
        ),
    ),
}


def list_languages() -> List[dict]:
    """Return serialized metadata for all supported languages."""
    return [lang.to_dict() for lang in SUPPORTED_LANGUAGES.values()]


def get_language(code: str) -> Optional[LanguageConfig]:
    """Look up a language configuration by ISO code (case-insensitive)."""
    if not code:
        return None
    return SUPPORTED_LANGUAGES.get(code.strip().lower())


def resolve_language_name(code: Optional[str]) -> str:
    """Return a human-readable language name for any code."""
    if not code or code.strip().lower() == "auto":
        return "Auto Detect"
    lang = get_language(code)
    if lang:
        return lang.name
    return code.strip().upper()

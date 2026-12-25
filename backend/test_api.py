"""API tests that do not call Gemini, Whisper, or Edge TTS."""

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "gemini_configured" in body
    assert body["whisper_model"]


def test_languages_include_required_set():
    response = client.get("/languages")
    assert response.status_code == 200
    codes = {item["code"] for item in response.json()["languages"]}
    assert codes == {"en", "te", "hi", "ta", "kn", "ml", "es", "fr", "de", "ar"}
    telugu = next(item for item in response.json()["languages"] if item["code"] == "te")
    assert telugu["native"] == "తెలుగు"
    assert telugu["voice"]


def test_translate_rejects_unknown_language():
    response = client.post(
        "/translate",
        json={"text": "Hello", "source_lang": "zz", "target_lang": "en"},
    )
    assert response.status_code == 400


def test_translate_rejects_blank_text():
    response = client.post(
        "/translate",
        json={"text": "   ", "source_lang": "en", "target_lang": "hi"},
    )
    assert response.status_code == 400


def test_same_language_does_not_need_gemini():
    response = client.post(
        "/translate",
        json={"text": "నమస్కారం", "source_lang": "te", "target_lang": "te"},
    )
    assert response.status_code == 200
    assert response.json()["translated_text"] == "నమస్కారం"
    assert response.json()["model"] is None


def test_speech_to_text_rejects_bad_extension():
    response = client.post(
        "/speech-to-text",
        files={"file": ("notes.txt", b"hello", "text/plain")},
        data={"language": "en"},
    )
    assert response.status_code == 400


def test_audio_path_is_restricted():
    response = client.get("/audio/not-a-real-file.mp3")
    assert response.status_code == 400
    response = client.get("/audio/../main.py")
    assert response.status_code in {400, 404}

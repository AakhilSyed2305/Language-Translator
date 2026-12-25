# Translator by Aakhil Syed — AI Speech & Text Translator
[![Live Demo](https://img.shields.io/badge/Live-Demo-brightgreen?style=for-the-badge&logo=vercel)](https://language-translator-green-five.vercel.app)

A complete, full-stack multilingual translation web application built with **React + Vite + Tailwind CSS + Framer Motion** on the frontend and **FastAPI + Google Gemini + OpenAI Whisper + Microsoft Edge TTS** on the backend.

Upgraded with **intelligent audio preprocessing** (noise detection, conditional denoising, VAD silence trimming, normalization, confidence checks), **context-aware spelling/grammar correction & next-word prediction** (non-destructive Accept/Reject/Translate Original), **smart processing modes** (`Fast`, `Balanced`, `High Accuracy`), **in-memory/disk caching**, **request cancellation**, and **per-stage latency monitoring**.

---

## Core Modules

1. **Text to Text (Translation)** — Side-by-side translation using Google Gemini (`gemini-3.5-flash-lite`) with auto-detection, language swap, copy, clear, quick multilingual sample phrases, RTL layout for Arabic, and `Ctrl+Enter` shortcut.
2. **Text to Speech (TTS)** — Optionally translates input text into the target language and synthesizes natural-sounding neural MP3 speech via Microsoft Edge TTS with male/female voices, adjustable speaking speed, custom audio player, and download option.
3. **Speech to Text (STT)** — Captures live microphone audio (MediaRecorder) or uploaded audio files (MP3, WAV, M4A, WebM, OGG, FLAC, MP4, AAC) and transcribes spoken speech into Unicode text using OpenAI Whisper with automatic or manual language selection, copy, `.txt` download, and one-click send to Translate.
4. **Speech to Speech (STS)** — Full end-to-end voice-to-voice pipeline: **Whisper STT → Google Gemini Translation → Edge TTS Audio Synthesis**, showing every intermediate result plus playback and MP3 download.

---

## Supported Languages

| Code | Language  | Native Script | Whisper | Edge TTS Voices (Female / Male) |
| ---- | --------- | ------------- | ------- | ------------------------------- |
| `en` | English   | English       | `en`    | `en-US-AriaNeural` / `en-US-GuyNeural` |
| `te` | Telugu    | తెలుగు         | `te`    | `te-IN-ShrutiNeural` / `te-IN-MohanNeural` |
| `hi` | Hindi     | हिन्दी         | `hi`    | `hi-IN-SwaraNeural` / `hi-IN-MadhurNeural` |
| `ta` | Tamil     | தமிழ்          | `ta`    | `ta-IN-PallaviNeural` / `ta-IN-ValluvarNeural` |
| `kn` | Kannada   | ಕನ್ನಡ          | `kn`    | `kn-IN-SapnaNeural` / `kn-IN-GaganNeural` |
| `ml` | Malayalam | മലയാളം         | `ml`    | `ml-IN-SobhanaNeural` / `ml-IN-MidhunNeural` |
| `es` | Spanish   | Español       | `es`    | `es-ES-ElviraNeural` / `es-ES-AlvaroNeural` |
| `fr` | French    | Français      | `fr`    | `fr-FR-DeniseNeural` / `fr-FR-HenriNeural` |
| `de` | German    | Deutsch       | `de`    | `de-DE-KatjaNeural` / `de-DE-KillianNeural` |
| `ar` | Arabic    | العربية       | `ar`    | `ar-SA-ZariyahNeural` / `ar-SA-HamedNeural` |

> **Adding a new language:** Edit only `backend/languages.py` and add a new entry to `SUPPORTED_LANGUAGES`. Both the API and the React UI (`GET /languages`) pick it up automatically.

---

## Project Structure

```text
multilingual-translator/
├── backend/
│   ├── main.py              # FastAPI app, REST endpoints, validation, CORS, audio streaming
│   ├── languages.py         # Single source of truth for languages & neural voice mappings
│   ├── translator.py        # Google Gemini translation service (official google-genai SDK)
│   ├── speech_to_text.py    # OpenAI Whisper STT service (thread-safe lazy loader)
│   ├── text_to_speech.py    # Edge TTS synthesis service & temp MP3 TTL cleanup
│   ├── requirements.txt     # Python dependencies
│   ├── .env.example         # Backend environment variable template
│   └── Dockerfile           # Backend container (includes FFmpeg)
├── frontend/
│   ├── index.html           # UTF-8 + Google Fonts for Indic & Arabic scripts
│   ├── package.json
│   ├── vite.config.js       # Vite config with /api -> http://127.0.0.1:8000 proxy
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   ├── .env.example         # Frontend API URL template
│   ├── Dockerfile           # Multi-stage Nginx production build
│   └── src/
│       ├── main.jsx
│       ├── index.css
│       ├── App.jsx
│       ├── services/
│       │   └── api.js       # Axios client for all backend endpoints
│       ├── components/
│       │   ├── Navbar.jsx
│       │   ├── ModeSelector.jsx
│       │   ├── LanguageSelector.jsx
│       │   ├── AudioRecorder.jsx
│       │   ├── AudioPlayer.jsx
│       │   ├── LoadingOverlay.jsx
│       │   └── Toast.jsx
│       └── pages/
│           ├── TextToTextPage.jsx
│           ├── TextToSpeechPage.jsx
│           ├── SpeechToTextPage.jsx
│           └── SpeechToSpeechPage.jsx
├── .gitignore
└── README.md
```

---

## Prerequisites

- **Python 3.10+** (3.11 recommended)
- **Node.js 18+** and **npm**
- **FFmpeg** (required by OpenAI Whisper to decode MP3/WAV/WebM/M4A/OGG audio):
  - **Windows (winget):** `winget install Gyan.FFmpeg`
  - **Windows (choco):** `choco install ffmpeg`
  - **macOS:** `brew install ffmpeg`
  - **Ubuntu/Debian:** `sudo apt update && sudo apt install ffmpeg`
  - Verify with: `ffmpeg -version`
- **Google Gemini API Key** (free tier available)
- **Internet connection** (required for Gemini translation API and Microsoft Edge TTS)

---

## How to Obtain and Configure the Gemini API Key

1. Open [Google AI Studio](https://aistudio.google.com/apikey) and sign in with your Google account.
2. Click **Create API key** and copy the generated key.
3. Copy `backend/.env.example` to `backend/.env`:
   - Windows PowerShell: `Copy-Item backend\.env.example backend\.env`
   - macOS/Linux: `cp backend/.env.example backend/.env`
4. Open `backend/.env` and replace `your_gemini_api_key_here` with your real key:
   ```env
   GEMINI_API_KEY=AIzaSy...your_actual_key...
   GEMINI_MODEL=gemini-3.5-flash-lite
   WHISPER_MODEL=base
   ```
5. **Security note:** Never paste `GEMINI_API_KEY` into any frontend file or commit `backend/.env` to Git. It is already listed in `.gitignore`.

---

## Local Setup & Run Instructions

### 1. Start the Backend (FastAPI)

```powershell
cd multilingual-translator\backend

# Create and activate virtual environment
python -m venv venv
.\venv\Scripts\Activate.ps1       # On macOS/Linux: source venv/bin/activate

# Install dependencies (first install downloads PyTorch + Whisper)
pip install --upgrade pip
pip install -r requirements.txt

# Configure environment variables
Copy-Item .env.example .env
# Edit .env and add your GEMINI_API_KEY

# Run FastAPI server
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Verify the backend in your browser:
- Health check: `http://localhost:8000/health`
- Languages list: `http://localhost:8000/languages`
- Interactive Swagger docs: `http://localhost:8000/docs`

### 2. Start the Frontend (React + Vite)

Open a **second terminal**:

```powershell
cd multilingual-translator\frontend

npm install
npm run dev
```

Open `http://localhost:5173` in Chrome, Edge, or Firefox.

> By default, Vite proxies `/api/*` directly to `http://127.0.0.1:8000/*`, so you don't even need a `frontend/.env` file for local development. If you host the backend on another URL, copy `frontend/.env.example` to `frontend/.env` and set `VITE_API_BASE_URL`.

---

## API Reference

| Method | Endpoint | Content-Type | Description |
| ------ | -------- | ------------ | ----------- |
| `GET`  | `/health` | JSON | Backend status, Gemini key flag, Whisper model & FFmpeg check |
| `GET`  | `/languages` | JSON | Supported languages, RTL flags, and Edge TTS neural voices |
| `POST` | `/translate` | JSON | Module 2: Context-aware cached translation via Google Gemini (`processing_mode` + `timings_ms`) |
| `POST` | `/analyze-text` | JSON | Spelling, grammar, punctuation & context-aware suggestions (never auto-replaces user text) |
| `POST` | `/predict-text` | JSON | Lightweight next-word prediction suggestions while typing |
| `POST` | `/text-to-speech` | JSON | Module 1: Optional translation + cached Edge TTS MP3 synthesis |
| `POST` | `/speech-to-text` | `multipart/form-data` | Module 3: Noise-aware VAD preprocessing + OpenAI Whisper STT + confidence checks |
| `POST` | `/speech-to-speech` | `multipart/form-data` | Module 4: Preprocess → Whisper STT → Gemini Translate → Edge TTS |
| `GET`  | `/audio/{audio_id}` | `audio/mpeg` | Stream generated MP3 (`?download=true` triggers download) |

---

## Independent Module Testing Instructions

Use these commands while FastAPI is running on port `8000` to verify each module independently (you can also test interactively at `http://localhost:8000/docs`):

### Test 0: Health & Languages
```bash
curl http://localhost:8000/health
curl http://localhost:8000/languages
```

### Test 1: Module 2 — Text to Text (`POST /translate`)
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:8000/translate" `
  -ContentType "application/json; charset=utf-8" `
  -Body '{"text":"Hello, welcome to our translator project.","source_language":"en","target_language":"te"}'
```

### Test 2: Module 1 — Text to Speech (`POST /text-to-speech`)
```powershell
$res = Invoke-RestMethod -Method Post -Uri "http://localhost:8000/text-to-speech" `
  -ContentType "application/json; charset=utf-8" `
  -Body '{"text":"Good morning! How are you?","source_language":"en","target_language":"hi","translate_first":true,"voice_gender":"female","rate":"+0%"}'
$res
Invoke-WebRequest -Uri "http://localhost:8000$($res.download_url)" -OutFile "test_output.mp3"
```

### Test 3: Module 3 — Speech to Text (`POST /speech-to-text`)
```bash
curl -X POST "http://localhost:8000/speech-to-text" \
  -F "audio=@test_output.mp3" \
  -F "language=auto"
```

### Test 4: Module 4 — Speech to Speech (`POST /speech-to-speech`)
```bash
curl -X POST "http://localhost:8000/speech-to-speech" \
  -F "audio=@test_output.mp3" \
  -F "source_language=auto" \
  -F "target_language=ta" \
  -F "voice_gender=female" \
  -F "rate=+0%"
```

Then open `http://localhost:5173` and test all four UI tabs (including live microphone recording, swap languages, copy, clear, play, and MP3 download).

---

## Optional MySQL Extension (Translation History & Accounts)

By default, recent session history is stored in browser `localStorage` so the app runs with zero database setup. To persist history in MySQL for an extended academic submission, install `sqlalchemy` + `pymysql` in `backend/requirements.txt` and create:

```sql
CREATE DATABASE linguabridge CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE linguabridge;

CREATE TABLE translations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  module VARCHAR(20) NOT NULL,
  source_lang VARCHAR(16) NOT NULL,
  target_lang VARCHAR(16) NOT NULL,
  source_text TEXT NOT NULL,
  translated_text TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Always use `utf8mb4` so Telugu, Hindi, Tamil, Kannada, Malayalam, and Arabic characters store without corruption.

---

## Deployment Guide

### Option A: Docker (Recommended for VPS / Cloud Run / Render)
```bash
# Backend
cd backend
docker build -t linguabridge-api .
docker run -p 8000:8000 --env-file .env linguabridge-api

# Frontend
cd ../frontend
docker build --build-arg VITE_API_BASE_URL=https://your-backend-url.com -t linguabridge-web .
docker run -p 8080:80 linguabridge-web
```

### Option B: Managed Cloud Platforms
- **Backend (Render / Railway / Fly.io):**
  - Deploy `backend/` using the provided `Dockerfile` (ensures FFmpeg is preinstalled for Whisper).
  - Configure environment variables: `GEMINI_API_KEY`, `GEMINI_MODEL`, `WHISPER_MODEL=tiny` (or `base` if ≥2 GB RAM), and `CORS_ORIGINS=https://your-frontend.vercel.app`.
- **Frontend (Vercel / Netlify):**
  - Set root directory to `frontend`.
  - Build command: `npm run build`, output directory: `dist`.
  - Set environment variable: `VITE_API_BASE_URL=https://your-backend-domain.com`.

---

## Troubleshooting

- **`GEMINI_API_KEY is not configured`**: Make sure `backend/.env` exists (not only `.env.example`) and restart `uvicorn`.
- **`FFmpeg is not installed or not found on PATH`**: Install FFmpeg, verify with `ffmpeg -version`, and restart your terminal & backend server.
- **Whisper slow on first request**: The first transcription downloads the model weights (`base` ≈ 140 MB). Subsequent calls reuse the cached model in RAM. Use `WHISPER_MODEL=small` or `medium` for higher accuracy on Telugu, Hindi, Tamil, Kannada, and Malayalam.
- **Microphone button shows permission error**: Allow microphone permission in your browser's site settings (microphone access requires `localhost` or `https://`).
- **Edge TTS error**: Verify the backend machine has outbound internet access (Edge TTS streams from Microsoft's online neural speech service).

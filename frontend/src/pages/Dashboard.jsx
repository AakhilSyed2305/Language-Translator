import { ArrowLeftRight, Eraser, LoaderCircle, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import AudioPlayer from "../components/AudioPlayer";
import LanguageField from "../components/LanguageField";
import RecorderPanel from "../components/RecorderPanel";
import ResultCard from "../components/ResultCard";
import Sidebar from "../components/Sidebar";
import { MODES } from "../modes";
import Toast from "../components/Toast";
import {
  errorMessage,
  fetchHealth,
  fetchLanguages,
  mediaUrl,
  speechToSpeech,
  speechToText,
  textToSpeech,
  translateText,
} from "../services/api";

const FALLBACK_LANGUAGES = [
  { code: "en", name: "English", native: "English" },
  { code: "te", name: "Telugu", native: "తెలుగు" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "ta", name: "Tamil", native: "தமிழ்" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ" },
  { code: "ml", name: "Malayalam", native: "മലയാളം" },
  { code: "es", name: "Spanish", native: "Español" },
  { code: "fr", name: "French", native: "Français" },
  { code: "de", name: "German", native: "Deutsch" },
  { code: "ar", name: "Arabic", native: "العربية" },
];

const SAMPLES = {
  en: "Good morning. Where is the nearest railway station?",
  te: "శుభోదయం. సమీపంలోని రైల్వే స్టేషన్ ఎక్కడ ఉంది?",
  hi: "सुप्रभात। सबसे नज़दीकी रेलवे स्टेशन कहाँ है?",
  ta: "காலை வணக்கம். அருகிலுள்ள ரயில் நிலையம் எங்கே உள்ளது?",
  kn: "ಶುಭೋದಯ. ಹತ್ತಿರದ ರೈಲು ನಿಲ್ದಾಣ ಎಲ್ಲಿದೆ?",
  ml: "സുപ്രഭാതം. ഏറ്റവും അടുത്തുള്ള റെയിൽവേ സ്റ്റേഷൻ എവിടെയാണ്?",
  es: "Buenos días. ¿Dónde está la estación de tren más cercana?",
  fr: "Bonjour. Où se trouve la gare la plus proche ?",
  de: "Guten Morgen. Wo ist der nächste Bahnhof?",
  ar: "صباح الخير. أين أقرب محطة قطار؟",
};

const HISTORY_KEY = "voxlingua-history";

function directionFor(code) {
  return code === "ar" ? "rtl" : "ltr";
}

function readHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export default function Dashboard() {
  const [mode, setMode] = useState("text");
  const [languages, setLanguages] = useState(FALLBACK_LANGUAGES);
  const [health, setHealth] = useState(null);
  const [offline, setOffline] = useState(false);
  const [source, setSource] = useState("en");
  const [target, setTarget] = useState("hi");
  const [input, setInput] = useState("");
  const [audioFile, setAudioFile] = useState(null);
  const [original, setOriginal] = useState("");
  const [translated, setTranslated] = useState("");
  const [audioPath, setAudioPath] = useState("");
  const [detected, setDetected] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const [history, setHistory] = useState(readHistory);

  const currentMode = MODES.find((item) => item.id === mode) ?? MODES[0];
  const needsAudio = mode === "stt" || mode === "sts";
  const needsText = mode === "text" || mode === "tts";
  const showTranslation = mode !== "stt";
  const audioUrl = audioPath ? mediaUrl(audioPath) : "";

  const languageName = useCallback(
    (code) => languages.find((item) => item.code === code)?.name || code,
    [languages],
  );

  useEffect(() => {
    let active = true;
    Promise.allSettled([fetchHealth(), fetchLanguages()]).then(([healthResult, languageResult]) => {
      if (!active) return;
      if (healthResult.status === "fulfilled") {
        setHealth(healthResult.value);
        setOffline(false);
      } else {
        setHealth(null);
        setOffline(true);
      }
      if (languageResult.status === "fulfilled" && languageResult.value?.length) {
        setLanguages(languageResult.value);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  function remember(entry) {
    const next = [entry, ...readHistory()].slice(0, 12);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    setHistory(next);
  }

  function clearAll() {
    setInput("");
    setAudioFile(null);
    setOriginal("");
    setTranslated("");
    setAudioPath("");
    setDetected("");
    setError("");
  }

  function swapLanguages() {
    if (source === "auto") return;
    setSource(target);
    setTarget(source);
    if (translated) {
      setInput(translated);
      setOriginal("");
      setTranslated("");
      setAudioPath("");
    }
  }

  async function copyText(text) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setToast({ type: "success", message: "Copied to the clipboard." });
    } catch {
      setToast({ type: "error", message: "The browser blocked clipboard access." });
    }
  }

  async function downloadAudio() {
    try {
      const response = await fetch(audioUrl);
      if (!response.ok) throw new Error("missing");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `voxlingua-${target}.mp3`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setToast({ type: "error", message: "The audio file is no longer available. Generate it again." });
    }
  }

  async function run() {
    setError("");
    setLoading(true);
    setOriginal("");
    setTranslated("");
    setAudioPath("");
    setDetected("");
    try {
      if (needsText && !input.trim()) {
        throw new Error("Enter some text first.");
      }
      if (needsAudio && !audioFile) {
        throw new Error("Record or upload audio first.");
      }

      let result;
      if (mode === "text") {
        result = await translateText({ text: input.trim(), source_lang: source, target_lang: target });
        setOriginal(result.original_text);
        setTranslated(result.translated_text);
      } else if (mode === "tts") {
        result = await textToSpeech({ text: input.trim(), source_lang: source, target_lang: target });
        setOriginal(result.original_text);
        setTranslated(result.translated_text);
        setAudioPath(result.audio_url);
      } else if (mode === "stt") {
        result = await speechToText(audioFile, source);
        setOriginal(result.text);
        setDetected(result.detected_language_name || result.detected_language || "");
      } else {
        result = await speechToSpeech(audioFile, source, target);
        setOriginal(result.original_text);
        setTranslated(result.translated_text);
        setAudioPath(result.audio_url);
        setDetected(result.detected_language_name || result.detected_language || "");
      }

      const savedOriginal = result.original_text || result.text || "";
      const savedTranslation = result.translated_text || "";
      remember({
        id: crypto.randomUUID(),
        mode,
        modeLabel: currentMode.title,
        source: source === "auto" ? "auto" : languageName(source),
        target: mode === "stt" ? "text" : languageName(target),
        original: savedOriginal,
        translated: savedTranslation,
      });
      setToast({ type: "success", message: `${currentMode.title} is ready.` });
    } catch (err) {
      const message = err?.response ? errorMessage(err) : err.message || errorMessage(err);
      setError(message);
      setToast({ type: "error", message });
    } finally {
      setLoading(false);
    }
  }

  function restoreHistory(item) {
    setMode(item.mode);
    setOriginal(item.original || "");
    setTranslated(item.translated || "");
    setInput(item.mode === "text" || item.mode === "tts" ? item.original || "" : "");
    setAudioPath("");
    setError("");
  }

  const inputDirection = directionFor(source === "auto" ? "en" : source);
  const outputDirection = directionFor(target);
  const loadingLabel = useMemo(() => {
    if (mode === "stt" || mode === "sts") {
      return "Working… the first Whisper request can take several minutes while the model downloads.";
    }
    if (mode === "tts") return "Translating and generating speech…";
    return "Translating…";
  }, [mode]);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[280px_1fr]">
      <Sidebar
        mode={mode}
        onMode={(next) => {
          setMode(next);
          setError("");
        }}
        health={health}
        history={history}
        onHistory={restoreHistory}
      />

      <main className="px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
        <div className="mx-auto flex max-w-5xl flex-col gap-5">
          <header>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">Multilingual studio</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-ink">{currentMode.title}</h1>
            <p className="mt-2 max-w-2xl text-stone-600">{currentMode.description}</p>
          </header>

          {offline && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              The backend is not running. In the backend folder, activate the virtual environment and run
              {" "}
              <code className="rounded bg-white px-1">uvicorn main:app --reload --port 8000</code>.
            </div>
          )}
          {health && !health.gemini_configured && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              Add <code className="rounded bg-white px-1">GEMINI_API_KEY</code> to <code className="rounded bg-white px-1">backend/.env</code> and
              restart the server. Create a key at https://aistudio.google.com/apikey. Same-language speech still works without it.
            </div>
          )}

          <section className="rise rounded-3xl border border-line bg-panel p-4 shadow-sm sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <LanguageField
                id="source-language"
                label={needsAudio ? "Spoken language" : "Source language"}
                value={source}
                onChange={setSource}
                languages={languages}
                allowAuto
                disabled={loading}
              />
              {showTranslation && (
                <button
                  type="button"
                  onClick={swapLanguages}
                  disabled={loading || source === "auto"}
                  aria-label="Swap languages"
                  className="mb-1 flex h-11 w-11 shrink-0 items-center justify-center self-end rounded-full border border-line bg-white text-ink transition hover:border-brand hover:text-brand disabled:opacity-40"
                >
                  <ArrowLeftRight size={18} />
                </button>
              )}
              {showTranslation && (
                <LanguageField
                  id="target-language"
                  label="Target language"
                  value={target}
                  onChange={setTarget}
                  languages={languages}
                  disabled={loading}
                />
              )}
            </div>

            <div className="mt-5">
              {needsText ? (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label htmlFor="source-text" className="text-xs font-semibold uppercase tracking-[0.14em] text-stone-500">
                      Text
                    </label>
                    <button
                      type="button"
                      onClick={() => setInput(SAMPLES[source] || SAMPLES.en)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:text-brand-dark"
                    >
                      <Sparkles size={14} />
                      Try a sample
                    </button>
                  </div>
                  <textarea
                    id="source-text"
                    dir={inputDirection}
                    value={input}
                    disabled={loading}
                    maxLength={5000}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder="Type in any supported language…"
                    className="min-h-40 w-full resize-y rounded-2xl border border-line bg-white px-4 py-3 text-base leading-7 outline-none transition focus:border-brand focus:ring-4 focus:ring-indigo-100"
                  />
                  <p className="mt-1 text-right text-xs text-stone-400">{input.length} / 5000</p>
                </div>
              ) : (
                <RecorderPanel file={audioFile} onFile={setAudioFile} disabled={loading} />
              )}
            </div>

            {error && (
              <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>
            )}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={run}
                disabled={loading}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-wait disabled:opacity-70"
              >
                {loading ? <LoaderCircle size={18} className="animate-spin" /> : null}
                {loading ? "Working…" : currentMode.action}
              </button>
              <button
                type="button"
                onClick={clearAll}
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-line bg-white px-5 py-3 text-sm font-semibold text-ink hover:border-stone-400 disabled:opacity-50"
              >
                <Eraser size={16} />
                Clear
              </button>
            </div>
            {loading && <p className="mt-3 text-sm text-stone-500">{loadingLabel}</p>}
          </section>

          <section className={`grid gap-4 ${showTranslation ? "lg:grid-cols-2" : ""}`}>
            <ResultCard
              title={needsAudio ? "Recognized speech" : "Original"}
              text={original}
              direction={inputDirection}
              onCopy={copyText}
              badge={detected ? `Detected language: ${detected}` : ""}
              placeholder={needsAudio ? "Recognized text will appear here." : "The original text will appear here."}
            />
            {showTranslation && (
              <ResultCard
                title="Translation"
                text={translated}
                direction={outputDirection}
                onCopy={copyText}
                placeholder="The translation will appear here."
              />
            )}
          </section>

          {(mode === "tts" || mode === "sts") && (
            <AudioPlayer key={audioUrl} src={audioUrl} onDownload={downloadAudio} />
          )}
        </div>
      </main>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

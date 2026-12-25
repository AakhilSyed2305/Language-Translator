import React, { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import {
  AlertTriangle,
  Clock,
  Globe2,
  RefreshCw,
  Trash2,
  WifiOff,
} from 'lucide-react';
import GoldBackground from './components/GoldBackground.jsx';
import Navbar from './components/Navbar.jsx';
import HeroSection from './components/HeroSection.jsx';
import ModeSelector from './components/ModeSelector.jsx';
import ProcessingModePicker from './components/ProcessingModePicker.jsx';
import CapabilitiesSection from './components/CapabilitiesSection.jsx';
import ScrollScale from './components/ScrollScale.jsx';
import Toast from './components/Toast.jsx';
import TextToTextPage from './pages/TextToTextPage.jsx';
import TextToSpeechPage from './pages/TextToSpeechPage.jsx';
import SpeechToTextPage from './pages/SpeechToTextPage.jsx';
import SpeechToSpeechPage from './pages/SpeechToSpeechPage.jsx';
import {
  API_BASE_URL,
  extractErrorMessage,
  fetchHealth,
  fetchLanguages,
} from './services/api.js';

const HISTORY_STORAGE_KEY = 'linguabridge_recent_history_v1';
const MAX_HISTORY_ITEMS = 8;

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeMode, setActiveMode] = useState('t2t');
  const [processingMode, setProcessingMode] = useState('balanced');
  const [languages, setLanguages] = useState([]);
  const [health, setHealth] = useState(null);
  const [checkingHealth, setCheckingHealth] = useState(true);
  const [connectionError, setConnectionError] = useState('');
  const [toast, setToast] = useState(null);
  const [history, setHistory] = useState(loadHistory);

  // Cross-module handoff state
  const [t2tHandoff, setT2tHandoff] = useState({ text: '', source: 'auto', key: 0 });
  const [ttsHandoff, setTtsHandoff] = useState({ text: '', language: '', key: 0 });

  const showToast = useCallback((type, message) => {
    setToast({ id: Date.now(), type, message });
  }, []);

  const addHistory = useCallback((entry) => {
    const item = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      ...entry,
    };
    setHistory((prev) => {
      const updated = [item, ...prev].slice(0, MAX_HISTORY_ITEMS);
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage quota errors
      }
      return updated;
    });
  }, []);

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore
    }
    showToast('info', 'Recent activity cleared.');
  };

  const loadBackendState = useCallback(async () => {
    setCheckingHealth(true);
    setConnectionError('');
    try {
      const [healthData, languageList] = await Promise.all([
        fetchHealth(),
        fetchLanguages(),
      ]);
      setHealth(healthData);
      setLanguages(languageList);
    } catch (err) {
      setHealth(null);
      setConnectionError(extractErrorMessage(err, 'Could not connect to FastAPI backend.'));
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    loadBackendState();
  }, [loadBackendState]);

  const scrollToStudio = (modeId) => {
    if (modeId) setActiveMode(modeId);
    const el = document.getElementById('translator-studio');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSendToTts = (text, lang) => {
    setTtsHandoff({ text, language: lang, key: Date.now() });
    setActiveMode('tts');
    scrollToStudio('tts');
  };

  const handleSendToTranslate = (text, sourceLang) => {
    const validSource = languages.some((l) => l.code === sourceLang) ? sourceLang : 'auto';
    setT2tHandoff({ text, source: validSource, key: Date.now() });
    setActiveMode('t2t');
    scrollToStudio('t2t');
  };

  return (
    <MotionConfig reducedMotion="user">
      <GoldBackground>
        <Navbar
          health={health}
          checkingHealth={checkingHealth}
          onRefreshHealth={loadBackendState}
          activeLanguageCount={languages.length}
          activeMode={activeMode}
          onSelectMode={setActiveMode}
        />

        <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-4 py-6 sm:px-6 sm:py-8">
          {/* Compact luxury hero section with ScrollScale 0.75 -> 1.0 -> 0.75 */}
          <HeroSection languages={languages} onStart={() => scrollToStudio()} />

          {/* Backend status banners */}
          {connectionError && (
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/95 p-3.5 text-xs text-rose-800 shadow-sm backdrop-blur sm:flex-row sm:items-center">
              <div className="flex items-start gap-2.5">
                <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div>
                  <p className="font-bold">Backend API unreachable</p>
                  <p className="mt-0.5 text-rose-700">
                    {connectionError} (<code className="font-mono">{API_BASE_URL}</code>)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={loadBackendState}
                disabled={checkingHealth}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-rose-600 px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${checkingHealth ? 'animate-spin' : ''}`} />
                Retry
              </button>
            </div>
          )}

          {health?.status === 'ok' && (!health.gemini_configured || !health.ffmpeg_available) && (
            <div className="space-y-1.5 rounded-2xl border border-amber-300/70 bg-amber-50/95 p-3.5 text-xs text-amber-900 shadow-sm backdrop-blur">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Backend setup notice
              </div>
              {!health.gemini_configured && (
                <p>
                  • Set <strong>GEMINI_API_KEY</strong> in <code className="font-mono">backend/.env</code> to enable Gemini translation.
                </p>
              )}
              {!health.ffmpeg_available && (
                <p>
                  • Install <strong>FFmpeg</strong> (or set <code className="font-mono">FFMPEG_PATH</code>) to enable Whisper speech recognition.
                </p>
              )}
            </div>
          )}

          {/* Compact complete translator studio container with ScrollScale 0.75 -> 1.0 -> 0.75 */}
          <div id="translator-studio" className="scroll-mt-20">
            <ScrollScale
              minScale={0.75}
              maxScale={1.0}
              minOpacity={0.48}
              innerClassName="space-y-3"
            >
              <ModeSelector activeMode={activeMode} onChange={setActiveMode} />

              <ProcessingModePicker
                value={processingMode}
                onChange={setProcessingMode}
              />

              <div className="glass-panel rounded-[1.5rem] p-4 sm:p-5">
                {activeMode === 't2t' && (
                  <TextToTextPage
                    key={`t2t-${t2tHandoff.key}`}
                    languages={languages}
                    processingMode={processingMode}
                    initialText={t2tHandoff.text}
                    initialSource={t2tHandoff.source}
                    onNotify={showToast}
                    onSendToTts={handleSendToTts}
                    onAddHistory={addHistory}
                  />
                )}

                {activeMode === 'tts' && (
                  <TextToSpeechPage
                    key={`tts-${ttsHandoff.key}`}
                    languages={languages}
                    processingMode={processingMode}
                    initialText={ttsHandoff.text}
                    initialLanguage={ttsHandoff.language}
                    onNotify={showToast}
                    onAddHistory={addHistory}
                  />
                )}

                {activeMode === 'stt' && (
                  <SpeechToTextPage
                    languages={languages}
                    processingMode={processingMode}
                    onNotify={showToast}
                    onSendToTranslate={handleSendToTranslate}
                    onAddHistory={addHistory}
                  />
                )}

                {activeMode === 'sts' && (
                  <SpeechToSpeechPage
                    languages={languages}
                    processingMode={processingMode}
                    onNotify={showToast}
                    onAddHistory={addHistory}
                  />
                )}
              </div>
            </ScrollScale>
          </div>

          {/* Three AI Pillars & supported languages */}
          <CapabilitiesSection languages={languages} />

          {/* Compact recent session history */}
          {history.length > 0 && (
            <ScrollScale
              minScale={0.75}
              maxScale={1.0}
              minOpacity={0.45}
              innerClassName="glass-panel rounded-2xl p-4 sm:p-5"
            >
              <section>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 text-gold-700" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Recent History
                    </h3>
                    <span className="rounded-full bg-gold-100 px-2 py-0.5 text-[10px] font-bold text-gold-900">
                      {history.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={clearHistory}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-slate-500 transition hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200/80 bg-white/90 p-3 text-xs"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-bold text-gold-800">{item.mode}</span>
                        <span className="text-[10px] text-slate-400">
                          {item.sourceLanguage} → {item.targetLanguage} · {item.timestamp}
                        </span>
                      </div>
                      <p className="line-clamp-1 text-slate-500">{item.input}</p>
                      <p className="mt-0.5 line-clamp-2 font-medium text-slate-900">{item.output}</p>
                    </div>
                  ))}
                </div>
              </section>
            </ScrollScale>
          )}
        </main>

        {/* Premium minimal dark-obsidian & gold footer with ScrollScale 0.75 -> 1.0 -> 0.75 */}
        <footer className="mx-auto w-full max-w-5xl px-4 pb-8 pt-4 sm:px-6">
          <ScrollScale
            minScale={0.75}
            maxScale={1.0}
            minOpacity={0.5}
            innerClassName="glass-footer rounded-[1.75rem] px-6 py-7 text-[#f5efe0] sm:px-8"
          >
            <div className="flex flex-col items-center justify-between gap-5 text-center sm:flex-row sm:text-left">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#f5d878] to-[#b8841e] text-[#0f1116] shadow-md">
                  <Globe2 className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-display text-sm font-extrabold uppercase tracking-[0.11em] text-[#f7e5a0]">
                    Translator by Aakhil Syed
                  </p>
                  <p className="text-[11px] text-[#d6cdb8]">
                    AI Multilingual Speech &amp; Text Intelligence Studio
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-medium">
                {[
                  { id: 't2t', label: 'Text to Text' },
                  { id: 'tts', label: 'Text to Speech' },
                  { id: 'stt', label: 'Speech to Text' },
                  { id: 'sts', label: 'Speech to Speech' },
                ].map((link) => (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => scrollToStudio(link.id)}
                    className="rounded-full border border-gold-300/25 bg-white/5 px-3 py-1 text-[11px] text-[#f3e6be] transition hover:border-gold-300/60 hover:bg-gold-400/15 hover:text-white"
                  >
                    {link.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 flex flex-col items-center justify-between gap-2 border-t border-gold-300/15 pt-4 text-[11px] text-[#bfb59d] sm:flex-row">
              <p>Powered by Google Gemini · OpenAI Whisper · Microsoft Edge TTS</p>
              <p>React · Vite · Tailwind CSS · FastAPI · Framer Motion</p>
            </div>
          </ScrollScale>
        </footer>

        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </GoldBackground>
    </MotionConfig>
  );
}

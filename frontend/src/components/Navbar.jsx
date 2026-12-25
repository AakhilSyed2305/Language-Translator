import React from 'react';
import { RefreshCw, Wifi, WifiOff, AlertTriangle, Globe2 } from 'lucide-react';
import { ScrollProgressBar } from './ScrollScale.jsx';

const NAV_LINKS = [
  { id: 't2t', label: 'Translate' },
  { id: 'tts', label: 'TTS' },
  { id: 'stt', label: 'STT' },
  { id: 'sts', label: 'Speech' },
];

export default function Navbar({
  health,
  checkingHealth,
  onRefreshHealth,
  activeLanguageCount,
  activeMode,
  onSelectMode,
}) {
  const isOnline = health?.status === 'ok';
  const missingKey = isOnline && !health?.gemini_configured;
  const missingFfmpeg = isOnline && !health?.ffmpeg_available;

  let statusTone = 'bg-slate-100/95 text-slate-700 border-slate-200';
  let StatusIcon = WifiOff;
  let statusText = 'Offline';

  if (checkingHealth && !health) {
    statusTone = 'bg-gold-50/95 text-gold-900 border-gold-300';
    StatusIcon = RefreshCw;
    statusText = 'Connecting';
  } else if (isOnline && !missingKey && !missingFfmpeg) {
    statusTone = 'bg-emerald-50/95 text-emerald-800 border-emerald-200';
    StatusIcon = Wifi;
    statusText = 'AI Ready';
  } else if (isOnline) {
    statusTone = 'bg-amber-50/95 text-amber-800 border-amber-200';
    StatusIcon = AlertTriangle;
    statusText = missingKey ? 'Set API Key' : 'No FFmpeg';
  }

  const handleJump = (modeId) => {
    onSelectMode?.(modeId);
    const el = document.getElementById('translator-studio');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <header className="glass-nav sticky top-0 z-30">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <a href="#top" className="flex items-center gap-2 focus:outline-none">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0f1116] text-[#f2d374] shadow-sm ring-1 ring-gold-400/40">
            <Globe2 className="h-4 w-4" />
          </span>
          <div className="flex flex-col leading-none">
            <span className="font-display text-xs font-extrabold uppercase tracking-[0.11em] text-[#0f1116] sm:text-sm">
              Translator <span className="text-gold-700">by Aakhil Syed</span>
            </span>
            {activeLanguageCount > 0 && (
              <span className="mt-0.5 hidden text-[9px] font-semibold tracking-wider text-slate-500 sm:block">
                {activeLanguageCount} LANGUAGES · AI STUDIO
              </span>
            )}
          </div>
        </a>

        <nav aria-label="Quick navigation" className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((link) => {
            const isActive = activeMode === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => handleJump(link.id)}
                className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                  isActive
                    ? 'bg-[#0f1116] text-[#f2d374] shadow-sm'
                    : 'text-slate-700 hover:bg-gold-100/70 hover:text-[#0f1116]'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusTone}`}
            title={
              isOnline
                ? `Gemini: ${health.gemini_configured ? 'Ready' : 'Missing'} | Whisper: ${health.whisper_model} | FFmpeg: ${health.ffmpeg_available ? 'Ready' : 'Missing'}`
                : 'Start FastAPI backend at http://localhost:8000'
            }
          >
            <StatusIcon className={`h-3 w-3 ${checkingHealth && !health ? 'animate-spin' : ''}`} />
            <span>{statusText}</span>
          </div>

          <button
            type="button"
            onClick={onRefreshHealth}
            disabled={checkingHealth}
            className="glass-chip inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-700 transition hover:text-[#0f1116] disabled:opacity-50"
            title="Refresh backend connection"
            aria-label="Refresh backend connection"
          >
            <RefreshCw className={`h-3 w-3 ${checkingHealth ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>
      <ScrollProgressBar />
    </header>
  );
}

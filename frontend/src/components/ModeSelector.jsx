import React from 'react';
import { AudioLines, Languages, Mic, Volume2 } from 'lucide-react';

export const MODES = [
  {
    id: 't2t',
    label: 'Text to Text',
    subtitle: 'Gemini translation',
    icon: Languages,
    badge: 'Gemini',
  },
  {
    id: 'tts',
    label: 'Text to Speech',
    subtitle: 'Neural voice audio',
    icon: Volume2,
    badge: 'Edge TTS',
  },
  {
    id: 'stt',
    label: 'Speech to Text',
    subtitle: 'Mic or upload STT',
    icon: Mic,
    badge: 'Whisper',
  },
  {
    id: 'sts',
    label: 'Speech to Speech',
    subtitle: 'Full voice pipeline',
    icon: AudioLines,
    badge: 'Full AI',
  },
];

export default function ModeSelector({ activeMode, onChange }) {
  return (
    <nav aria-label="Translation modes" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {MODES.map((mode) => {
        const Icon = mode.icon;
        const isActive = activeMode === mode.id;

        return (
          <button
            key={mode.id}
            type="button"
            onClick={() => onChange(mode.id)}
            aria-pressed={isActive}
            className={`group relative flex items-center gap-2.5 rounded-2xl p-3 text-left transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-400/70 ${
              isActive
                ? 'glass-card-active'
                : 'glass-card hover:-translate-y-0.5 hover:bg-white/95'
            }`}
          >
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${
                isActive
                  ? 'bg-[#0f1116] text-[#f2d374] shadow-sm'
                  : 'bg-gradient-to-br from-[#faf5e4] to-[#f1e1a9] text-[#7a5412] ring-1 ring-gold-300/60'
              }`}
            >
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#0f1116] sm:text-[13px]">
                {mode.label}
              </p>
              <p className="truncate text-[10px] font-medium text-slate-500">
                {mode.subtitle}
              </p>
            </div>
          </button>
        );
      })}
    </nav>
  );
}

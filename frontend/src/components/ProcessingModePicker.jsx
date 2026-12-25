import React from 'react';
import { Gauge, ShieldCheck, Zap } from 'lucide-react';

const MODES = [
  {
    id: 'fast',
    label: 'Fast',
    icon: Zap,
    hint: 'Minimal preprocessing & fastest decoding for clear inputs.',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    icon: Gauge,
    hint: 'Conditional noise cleaning, VAD trim & accurate translation.',
  },
  {
    id: 'high_accuracy',
    label: 'High Accuracy',
    icon: ShieldCheck,
    hint: 'Careful denoising, beam-search STT & thorough checks.',
  },
];

export default function ProcessingModePicker({ value = 'balanced', onChange, disabled = false }) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-1.5"
      role="group"
      aria-label="Processing mode"
    >
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
        Mode
      </span>
      <div className="inline-flex items-center gap-1">
        {MODES.map((mode) => {
          const Icon = mode.icon;
          const active = value === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => onChange(mode.id)}
              disabled={disabled}
              title={mode.hint}
              aria-pressed={active}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                active
                  ? 'bg-[#0f1116] text-[#f2d374] shadow-sm'
                  : 'text-slate-600 hover:bg-gold-100/70 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3 w-3" />
              <span>{mode.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

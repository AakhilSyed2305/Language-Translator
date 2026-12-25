import React from 'react';
import { Clock, Zap } from 'lucide-react';

function fmtMs(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return null;
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export default function TimingBadge({ timings, cached = false }) {
  if (!timings) return null;

  const items = [
    { key: 'upload_ms', label: 'Upload' },
    { key: 'preprocessing_ms', label: 'Audio' },
    { key: 'whisper_ms', label: 'Whisper' },
    { key: 'correction_ms', label: 'Check' },
    { key: 'translation_ms', label: 'Gemini' },
    { key: 'tts_ms', label: 'TTS' },
  ]
    .map((entry) => ({ label: entry.label, val: fmtMs(timings[entry.key]) }))
    .filter((entry) => entry.val);

  const total = fmtMs(timings.total_ms);
  if (items.length === 0 && !total) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium text-slate-500">
      <Clock className="h-3 w-3 text-gold-700" />
      {items.map((item) => (
        <span
          key={item.label}
          className="rounded-full bg-slate-100/90 px-2 py-0.5 text-slate-600"
        >
          {item.label}: <strong className="font-mono text-slate-800">{item.val}</strong>
        </span>
      ))}
      {total && (
        <span className="rounded-full bg-gold-100/90 px-2 py-0.5 text-gold-900">
          Total: <strong className="font-mono">{total}</strong>
        </span>
      )}
      {cached && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200">
          <Zap className="h-2.5 w-2.5" />
          Cached
        </span>
      )}
    </div>
  );
}

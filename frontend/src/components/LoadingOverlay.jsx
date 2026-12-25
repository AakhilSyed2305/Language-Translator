import React from 'react';
import { Loader2 } from 'lucide-react';

export default function LoadingOverlay({ title = 'Processing with AI...', subtitle, steps = [] }) {
  return (
    <div className="animate-fade-in flex flex-col items-center justify-center rounded-xl border border-gold-300/60 bg-[#fdfaf0] px-4 py-5 text-center">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0f1116] text-[#f2d374] shadow-sm">
        <Loader2 className="h-4 w-4 animate-spin" />
      </div>
      <p className="mt-2.5 text-xs font-bold text-slate-900">{title}</p>
      {subtitle && <p className="mt-0.5 max-w-md text-[11px] text-slate-500">{subtitle}</p>}
      {steps.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
          {steps.map((step, index) => (
            <span
              key={step}
              className="inline-flex items-center gap-1 rounded-full border border-gold-300/60 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-gold-900"
            >
              <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-gold-100 text-[9px] font-bold text-gold-900">
                {index + 1}
              </span>
              {step}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

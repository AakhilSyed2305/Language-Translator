import React from 'react';
import { ArrowDown, Sparkles } from 'lucide-react';
import ScrollScale from './ScrollScale.jsx';

export default function HeroSection({ languages = [], onStart }) {
  const displayLanguages =
    languages.length > 0
      ? languages
      : [
          { code: 'en', native_name: 'English' },
          { code: 'te', native_name: 'తెలుగు' },
          { code: 'hi', native_name: 'हिन्दी' },
          { code: 'ta', native_name: 'தமிழ்' },
          { code: 'kn', native_name: 'ಕನ್ನಡ' },
          { code: 'ml', native_name: 'മലയാളം' },
          { code: 'es', native_name: 'Español' },
          { code: 'fr', native_name: 'Français' },
          { code: 'de', native_name: 'Deutsch' },
          { code: 'ar', native_name: 'العربية' },
        ];

  return (
    <section id="top" className="pt-2 sm:pt-4">
      <ScrollScale
        minScale={0.75}
        maxScale={1.0}
        minOpacity={0.5}
        innerClassName="glass-hero-surface mx-auto flex max-w-3xl flex-col items-center rounded-[1.75rem] px-6 py-9 text-center sm:px-10 sm:py-12"
      >
        <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-gold-300/70 bg-white/95 px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#6d4910] shadow-sm">
          <Sparkles className="h-3 w-3 text-gold-500" />
          AI Speech &amp; Text Studio
        </div>

        <h1 className="font-display text-3xl font-black uppercase leading-[1.02] tracking-[-0.02em] text-[#090a0d] sm:text-5xl">
          Translator
          <span className="mt-1 block text-xl font-extrabold tracking-[0.06em] text-gold-700 sm:text-3xl">
            by Aakhil Syed
          </span>
        </h1>

        <p className="mt-3.5 max-w-md text-xs font-medium leading-relaxed text-slate-700 sm:text-sm">
          Seamless voice and text translation powered by Google Gemini, OpenAI Whisper, and natural
          Edge neural voices across 10 languages.
        </p>

        <button
          type="button"
          onClick={onStart}
          className="group mt-6 inline-flex items-center gap-2 rounded-full bg-[#090a0d] px-7 py-2.5 font-display text-[11px] font-bold uppercase tracking-[0.16em] text-white shadow-[0_12px_26px_-8px_rgba(9,10,13,0.45)] transition hover:-translate-y-0.5 hover:bg-[#1b1914] active:scale-[0.98]"
        >
          <span>Start Translating</span>
          <ArrowDown className="h-3.5 w-3.5 text-[#f2d374] transition-transform group-hover:translate-y-0.5" />
        </button>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-1.5">
          {displayLanguages.slice(0, 7).map((lang) => (
            <span
              key={lang.code}
              className="rounded-full border border-gold-200/80 bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 shadow-sm"
            >
              {lang.native_name}
            </span>
          ))}
          {displayLanguages.length > 7 && (
            <span className="rounded-full bg-gold-100 px-2.5 py-0.5 text-[10px] font-bold text-gold-900">
              +{displayLanguages.length - 7} more
            </span>
          )}
        </div>
      </ScrollScale>
    </section>
  );
}

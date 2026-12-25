import React from 'react';
import { AudioWaveform, Cpu, Globe2, ShieldCheck, Sparkles, Volume2 } from 'lucide-react';
import ScrollScale from './ScrollScale.jsx';

const FEATURES = [
  {
    id: 'gemini',
    icon: Sparkles,
    eyebrow: 'Translation',
    title: 'Google Gemini Engine',
    description:
      'Preserves meaning, punctuation, and native scripts across Indic, European, and RTL Arabic languages with automatic model fallback.',
  },
  {
    id: 'whisper',
    icon: AudioWaveform,
    eyebrow: 'Recognition',
    title: 'OpenAI Whisper STT',
    description:
      'Transcribes live microphone audio and uploaded files with beam-search decoding and native-script prompts for higher Indic accuracy.',
  },
  {
    id: 'edge-tts',
    icon: Volume2,
    eyebrow: 'Synthesis',
    title: 'Natural Edge TTS',
    description:
      'Generates expressive regional neural voices with voice selection, speed and pitch tuning, instant playback, and MP3 download.',
  },
];

const HIGHLIGHTS = [
  { icon: Globe2, label: '10 Native Scripts', detail: 'Telugu, Hindi, Tamil, Kannada, Malayalam, Arabic & more' },
  { icon: Cpu, label: 'Unified AI Pipeline', detail: 'Whisper STT → Gemini Translation → Edge TTS audio' },
  { icon: ShieldCheck, label: 'Secure Key Handling', detail: 'API keys stay strictly in backend/.env' },
];

export default function CapabilitiesSection({ languages = [] }) {
  return (
    <section aria-label="Platform capabilities" className="space-y-5">
      <ScrollScale minScale={0.75} maxScale={1.0} minOpacity={0.48}>
        <div className="mx-auto max-w-xl text-center">
          <span className="inline-flex items-center rounded-full border border-white/80 bg-[#0f1116]/85 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#f2d374] shadow-sm backdrop-blur">
            Architecture
          </span>
          <h2 className="mt-2.5 font-display text-xl font-black uppercase tracking-[-0.015em] text-[#0f1116] drop-shadow-[0_1px_12px_rgba(255,248,218,0.65)] sm:text-2xl">
            Three AI Pillars. One Studio.
          </h2>
        </div>
      </ScrollScale>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {FEATURES.map((feature) => {
          const Icon = feature.icon;
          return (
            <ScrollScale
              key={feature.id}
              minScale={0.75}
              maxScale={1.0}
              minOpacity={0.42}
              className="flex"
              innerClassName="glass-card flex h-full w-full flex-col rounded-2xl p-5"
            >
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#0f1116] text-[#f2d374] shadow-sm ring-1 ring-gold-400/30">
                <Icon className="h-4 w-4" />
              </div>
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-gold-700">
                {feature.eyebrow}
              </span>
              <h3 className="mt-1 font-display text-sm font-extrabold text-[#0f1116] sm:text-base">
                {feature.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                {feature.description}
              </p>
            </ScrollScale>
          );
        })}
      </div>

      <ScrollScale
        minScale={0.75}
        maxScale={1.0}
        minOpacity={0.44}
        innerClassName="glass-panel rounded-2xl p-5"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#faf5e4] to-[#f1e1a9] text-[#7a5412] ring-1 ring-gold-300/60">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-[#0f1116]">{item.label}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-600">{item.detail}</p>
                </div>
              </div>
            );
          })}
        </div>

        {languages.length > 0 && (
          <div className="mt-4 border-t border-slate-200/70 pt-4">
            <div className="flex flex-wrap gap-1.5">
              {languages.map((lang) => (
                <span
                  key={lang.code}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-slate-800"
                >
                  <span className="text-[9px] font-bold text-gold-700">{lang.flag_code}</span>
                  <span>{lang.name}</span>
                  <span className="text-slate-500">· {lang.native_name}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </ScrollScale>
    </section>
  );
}

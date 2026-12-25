import React from 'react';
import { ArrowLeftRight, ChevronDown } from 'lucide-react';

export function SingleLanguageSelect({
  label,
  value,
  onChange,
  languages,
  allowAuto = false,
  autoLabel = 'Auto Detect',
  disabled = false,
  id,
}) {
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label
          htmlFor={id}
          className="text-[10px] font-bold uppercase tracking-wider text-slate-600"
        >
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="w-full appearance-none rounded-xl border border-slate-200/90 bg-white/95 py-2 pl-3 pr-8 text-xs font-semibold text-slate-900 shadow-sm transition hover:border-gold-400 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-400/25 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 sm:text-[13px]"
        >
          {allowAuto && <option value="auto">{autoLabel}</option>}
          {languages.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.name} ({lang.native_name})
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
      </div>
    </div>
  );
}

export default function LanguageSelector({
  languages,
  sourceLanguage,
  targetLanguage,
  onSourceChange,
  onTargetChange,
  onSwap,
  allowAutoSource = true,
  sourceLabel = 'Source Language',
  targetLabel = 'Target Language',
  disabled = false,
}) {
  const canSwap = sourceLanguage !== 'auto' && sourceLanguage !== targetLanguage && !disabled;

  return (
    <div className="grid grid-cols-1 items-end gap-2.5 sm:grid-cols-[1fr_auto_1fr]">
      <SingleLanguageSelect
        id="source-language-select"
        label={sourceLabel}
        value={sourceLanguage}
        onChange={onSourceChange}
        languages={languages}
        allowAuto={allowAutoSource}
        autoLabel="Auto Detect"
        disabled={disabled}
      />

      <div className="flex justify-center">
        <button
          type="button"
          onClick={onSwap}
          disabled={!canSwap}
          title={
            sourceLanguage === 'auto'
              ? 'Select a specific source language to swap'
              : 'Swap source and target languages'
          }
          aria-label="Swap source and target languages"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-gold-300/60 bg-white/95 text-[#6d4910] shadow-sm transition hover:border-gold-500 hover:bg-gold-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <SingleLanguageSelect
        id="target-language-select"
        label={targetLabel}
        value={targetLanguage}
        onChange={onTargetChange}
        languages={languages}
        allowAuto={false}
        disabled={disabled}
      />
    </div>
  );
}

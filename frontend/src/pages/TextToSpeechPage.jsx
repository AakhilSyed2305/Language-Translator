import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  Loader2,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import AudioPlayer from '../components/AudioPlayer.jsx';
import LanguageSelector from '../components/LanguageSelector.jsx';
import LoadingOverlay from '../components/LoadingOverlay.jsx';
import TimingBadge from '../components/TimingBadge.jsx';
import {
  extractErrorMessage,
  isRequestCanceled,
  resolveAudioUrl,
  textToSpeech,
} from '../services/api.js';

const MAX_CHARS = 5000;

export default function TextToSpeechPage({
  languages,
  processingMode = 'balanced',
  initialText = '',
  initialLanguage = '',
  onNotify,
  onAddHistory,
}) {
  const [sourceLanguage, setSourceLanguage] = useState('en');
  const [targetLanguage, setTargetLanguage] = useState('te');
  const [translateFirst, setTranslateFirst] = useState(true);
  const [selectedVoiceId, setSelectedVoiceId] = useState('');
  const [ratePercent, setRatePercent] = useState(0);
  const [pitchHz, setPitchHz] = useState(0);
  const [inputText, setInputText] = useState(initialText || '');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const abortRef = useRef(null);

  useEffect(() => {
    if (initialText) setInputText(initialText);
    if (initialLanguage) {
      setSourceLanguage(initialLanguage);
      setTargetLanguage(initialLanguage);
      setTranslateFirst(false);
    }
  }, [initialText, initialLanguage]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const sourceCfg = languages.find((l) => l.code === sourceLanguage);
  const targetCfg = languages.find((l) => l.code === targetLanguage);
  const availableVoices = targetCfg?.voices || [];
  const activeVoice =
    availableVoices.find((v) => v.id === selectedVoiceId) || availableVoices[0];

  useEffect(() => {
    if (!availableVoices.some((v) => v.id === selectedVoiceId)) {
      setSelectedVoiceId(availableVoices[0]?.id || '');
    }
  }, [targetLanguage, availableVoices, selectedVoiceId]);

  const handleSwap = () => {
    if (sourceLanguage === 'auto' || sourceLanguage === targetLanguage) return;
    const prevSource = sourceLanguage;
    setSourceLanguage(targetLanguage);
    setTargetLanguage(prevSource);
  };

  const handleGenerate = async () => {
    const trimmed = inputText.trim();
    if (!trimmed) {
      setError('Please enter text to convert to speech.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError('');
    setLoading(true);
    setResult(null);

    try {
      const rateString = `${ratePercent >= 0 ? '+' : ''}${ratePercent}%`;
      const pitchString = `${pitchHz >= 0 ? '+' : ''}${pitchHz}Hz`;
      const data = await textToSpeech({
        text: trimmed,
        sourceLanguage,
        targetLanguage,
        translateFirst,
        voiceGender: activeVoice?.gender || 'female',
        voiceId: activeVoice?.id || null,
        rate: rateString,
        pitch: pitchString,
        processingMode,
        signal: controller.signal,
      });
      setResult(data);
      onNotify?.(
        'success',
        data.cached
          ? `Audio ready from cache (${data.target_language_name}).`
          : `Audio generated in ${data.target_language_name}.`,
      );
      onAddHistory?.({
        mode: 'Text to Speech',
        sourceLanguage: data.source_language_name,
        targetLanguage: data.target_language_name,
        input: data.original_text,
        output: data.translated_text,
      });
    } catch (err) {
      if (isRequestCanceled(err)) {
        onNotify?.('info', 'Speech generation cancelled.');
        return;
      }
      const message = extractErrorMessage(err, 'Failed to generate speech.');
      setError(message);
      onNotify?.('error', message);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!result?.translated_text) return;
    try {
      await navigator.clipboard.writeText(result.translated_text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      onNotify?.('success', 'Copied spoken text to clipboard.');
    } catch {
      onNotify?.('error', 'Clipboard copy was blocked.');
    }
  };

  const handleClear = () => {
    abortRef.current?.abort();
    setInputText('');
    setResult(null);
    setError('');
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0f1116] text-[#f2d374]">
            <Volume2 className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-display text-base font-extrabold text-[#0f1116] sm:text-lg">
              Text to Speech
            </h2>
            <p className="text-xs text-slate-500">Optional translation + cached Edge neural voice</p>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 rounded-full border border-slate-200/90 bg-white px-3 py-1 text-xs font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={translateFirst}
            onChange={(e) => setTranslateFirst(e.target.checked)}
            disabled={loading}
            className="h-3.5 w-3.5 rounded border-slate-300 text-gold-600 focus:ring-gold-500"
          />
          <span>Translate first</span>
        </label>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/75 p-3">
        <LanguageSelector
          languages={languages}
          sourceLanguage={sourceLanguage}
          targetLanguage={targetLanguage}
          onSourceChange={setSourceLanguage}
          onTargetChange={setTargetLanguage}
          onSwap={handleSwap}
          allowAutoSource={true}
          sourceLabel="Input Language"
          targetLabel="Speech Language"
          disabled={loading}
        />

        <div className="grid grid-cols-1 gap-3 border-t border-slate-200/70 pt-2.5 sm:grid-cols-3 sm:items-end">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="tts-voice-select"
              className="text-[10px] font-bold uppercase tracking-wider text-slate-600"
            >
              Voice ({availableVoices.length})
            </label>
            <div className="relative">
              <select
                id="tts-voice-select"
                value={activeVoice?.id || ''}
                onChange={(e) => setSelectedVoiceId(e.target.value)}
                disabled={loading || availableVoices.length === 0}
                className="w-full appearance-none rounded-xl border border-slate-200/90 bg-white/95 py-1.5 pl-3 pr-8 text-xs font-semibold text-slate-900 shadow-sm transition hover:border-gold-400 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-400/25 disabled:opacity-50"
              >
                {availableVoices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.label} — {voice.gender === 'female' ? 'Female' : 'Male'}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-600">
              <span>Speed</span>
              <span className="font-mono text-slate-800">
                {ratePercent >= 0 ? `+${ratePercent}` : ratePercent}%
              </span>
            </div>
            <input
              type="range"
              min={-30}
              max={30}
              step={5}
              value={ratePercent}
              onChange={(e) => setRatePercent(Number(e.target.value))}
              disabled={loading}
              className="studio-range my-1.5 w-full"
              aria-label="Speaking speed percentage"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-600">
              <span>Pitch</span>
              <span className="font-mono text-slate-800">
                {pitchHz >= 0 ? `+${pitchHz}` : pitchHz}Hz
              </span>
            </div>
            <input
              type="range"
              min={-20}
              max={20}
              step={2}
              value={pitchHz}
              onChange={(e) => setPitchHz(Number(e.target.value))}
              disabled={loading}
              className="studio-range my-1.5 w-full"
              aria-label="Speaking pitch adjustment"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-col rounded-xl border border-slate-200/90 bg-white shadow-sm transition focus-within:border-gold-400 focus-within:ring-2 focus-within:ring-gold-400/20">
        <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Text to Speak{sourceCfg ? ` · ${sourceCfg.native_name}` : ''}
          </span>
          <button
            type="button"
            onClick={handleClear}
            disabled={!inputText && !result}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-slate-500 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
          >
            <Trash2 className="h-3 w-3" />
            Clear
          </button>
        </div>

        <textarea
          value={inputText}
          onChange={(e) => setInputText(e.target.value.slice(0, MAX_CHARS))}
          dir={sourceCfg?.rtl ? 'rtl' : 'ltr'}
          lang={sourceCfg?.code || undefined}
          placeholder="Enter text to synthesize speech..."
          rows={3}
          className="w-full resize-none bg-transparent p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />

        <div className="flex items-center justify-between border-t border-slate-100 px-3 py-1.5 text-[10px] text-slate-400">
          <span>
            {translateFirst && sourceLanguage !== targetLanguage
              ? `Translates to ${targetCfg?.name || targetLanguage} → Edge TTS`
              : `Direct speech in ${targetCfg?.name || targetLanguage}`}
          </span>
          <span className="font-mono">
            {inputText.length}/{MAX_CHARS}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <TimingBadge timings={result?.timings_ms} cached={result?.cached} />

        <div className="ml-auto flex items-center gap-2">
          {loading && (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading || !inputText.trim() || languages.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0f1116] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-md shadow-slate-900/20 transition hover:bg-[#1c1f27] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#f2d374]" />
                Generating speech...
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5 text-[#f2d374]" />
                Generate Speech
              </>
            )}
          </button>
        </div>
      </div>

      {loading && (
        <LoadingOverlay
          title={translateFirst && sourceLanguage !== targetLanguage ? 'Translating & generating speech...' : 'Generating speech...'}
          steps={
            translateFirst && sourceLanguage !== targetLanguage
              ? ['Translating', 'Generating speech']
              : ['Generating speech']
          }
        />
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="animate-slide-up space-y-3">
          {result.was_translated && (
            <div className="rounded-xl border border-gold-300/60 bg-[#fdfaf0] p-3">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gold-900">
                  Spoken Text · {result.target_language_name}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-white"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p
                dir={targetCfg?.rtl ? 'rtl' : 'ltr'}
                lang={result.target_language}
                className="script-output whitespace-pre-wrap text-sm font-medium text-slate-900"
              >
                {result.translated_text}
              </p>
            </div>
          )}

          <AudioPlayer
            src={resolveAudioUrl(result.audio_url)}
            downloadUrl={`${resolveAudioUrl(result.download_url)}&filename=${encodeURIComponent(result.filename)}`}
            filename={result.filename}
            title={`Speech Ready · ${result.target_language_name}`}
            subtitle={`${result.voice_label} · ${result.rate} · ${result.pitch || '+0Hz'}`}
            autoPlay={false}
          />
        </div>
      )}
    </section>
  );
}

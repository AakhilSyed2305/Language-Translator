import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  AudioLines,
  Check,
  ChevronDown,
  Copy,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import AudioPlayer from '../components/AudioPlayer.jsx';
import AudioRecorder from '../components/AudioRecorder.jsx';
import LanguageSelector from '../components/LanguageSelector.jsx';
import LoadingOverlay from '../components/LoadingOverlay.jsx';
import TimingBadge from '../components/TimingBadge.jsx';
import {
  extractErrorMessage,
  isRequestCanceled,
  resolveAudioUrl,
  speechToSpeech,
} from '../services/api.js';

const CONF_STYLES = {
  high: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  medium: 'bg-amber-50 text-amber-800 ring-amber-200',
  low: 'bg-rose-50 text-rose-800 ring-rose-200',
};

export default function SpeechToSpeechPage({
  languages,
  processingMode = 'balanced',
  onNotify,
  onAddHistory,
}) {
  const [sourceLanguage, setSourceLanguage] = useState('auto');
  const [targetLanguage, setTargetLanguage] = useState('te');
  const [selectedVoiceId, setSelectedVoiceId] = useState('');
  const [ratePercent, setRatePercent] = useState(0);
  const [pitchHz, setPitchHz] = useState(0);
  const [audioData, setAudioData] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedField, setCopiedField] = useState('');
  const abortRef = useRef(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (audioData?.previewUrl) URL.revokeObjectURL(audioData.previewUrl);
    };
  }, [audioData]);

  const targetCfg = languages.find((l) => l.code === targetLanguage);
  const detectedCfg = languages.find((l) => l.code === result?.detected_language);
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

  const handleAudioReady = (data) => {
    if (audioData?.previewUrl) URL.revokeObjectURL(audioData.previewUrl);
    setAudioData(data);
    setResult(null);
    setError('');
  };

  const handleClear = () => {
    abortRef.current?.abort();
    if (audioData?.previewUrl) URL.revokeObjectURL(audioData.previewUrl);
    setAudioData(null);
    setResult(null);
    setError('');
  };

  const handleRunPipeline = async () => {
    if (!audioData?.blob) {
      setError('Please record your voice or upload an audio file first.');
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
      const data = await speechToSpeech({
        audioBlob: audioData.blob,
        filename: audioData.filename,
        sourceLanguage,
        targetLanguage,
        voiceGender: activeVoice?.gender || 'female',
        voiceId: activeVoice?.id || null,
        rate: rateString,
        pitch: pitchString,
        processingMode,
        signal: controller.signal,
      });
      setResult(data);
      onNotify?.('success', `Voice translated into ${data.target_language_name}!`);
      onAddHistory?.({
        mode: 'Speech to Speech',
        sourceLanguage: data.detected_language_name,
        targetLanguage: data.target_language_name,
        input: data.transcript,
        output: data.translated_text,
      });
    } catch (err) {
      if (isRequestCanceled(err)) {
        onNotify?.('info', 'Speech translation cancelled.');
        return;
      }
      const message = extractErrorMessage(err, 'Speech-to-speech translation failed.');
      setError(message);
      onNotify?.('error', message);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (text, field) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(''), 1800);
      onNotify?.('success', 'Copied to clipboard.');
    } catch {
      onNotify?.('error', 'Clipboard copy was blocked.');
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0f1116] text-[#f2d374]">
            <AudioLines className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-display text-base font-extrabold text-[#0f1116] sm:text-lg">
              Speech to Speech
            </h2>
            <p className="text-xs text-slate-500">Intelligent voice-to-voice pipeline</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
          <span className="rounded-full bg-gold-100/90 px-2 py-0.5 text-gold-900">VAD + Whisper</span>
          <ArrowRight className="h-3 w-3 text-slate-400" />
          <span className="rounded-full bg-gold-100/90 px-2 py-0.5 text-gold-900">Gemini</span>
          <ArrowRight className="h-3 w-3 text-slate-400" />
          <span className="rounded-full bg-[#0f1116] px-2 py-0.5 text-[#f2d374]">Edge TTS</span>
        </div>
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
          sourceLabel="Spoken Language"
          targetLabel="Output Voice Language"
          disabled={loading}
        />

        <div className="grid grid-cols-1 gap-3 border-t border-slate-200/70 pt-2.5 sm:grid-cols-3 sm:items-end">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="sts-voice-select"
              className="text-[10px] font-bold uppercase tracking-wider text-slate-600"
            >
              Voice ({availableVoices.length})
            </label>
            <div className="relative">
              <select
                id="sts-voice-select"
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
              aria-label="Output voice speed"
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
              aria-label="Output voice pitch"
            />
          </div>
        </div>

        {sourceLanguage === 'auto' && (
          <p className="text-[11px] text-slate-500">
            <strong>Tip:</strong> Selecting your exact <em>Spoken Language</em> boosts Whisper accuracy for Telugu, Hindi, Tamil, Kannada &amp; Malayalam.
          </p>
        )}
      </div>

      <AudioRecorder
        audioData={audioData}
        onAudioReady={handleAudioReady}
        onClear={handleClear}
        onError={(msg) => setError(msg)}
        disabled={loading}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <TimingBadge
          timings={result?.timings_ms}
          cached={Boolean(result?.translation_cached && result?.tts_cached)}
        />

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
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
          {result && (
            <button
              type="button"
              onClick={handleClear}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset
            </button>
          )}

          <button
            type="button"
            onClick={handleRunPipeline}
            disabled={loading || !audioData || languages.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0f1116] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-md shadow-slate-900/20 transition hover:bg-[#1c1f27] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#f2d374]" />
                Processing...
              </>
            ) : (
              <>
                <AudioLines className="h-3.5 w-3.5 text-[#f2d374]" />
                Translate Speech
              </>
            )}
          </button>
        </div>
      </div>

      {loading && (
        <LoadingOverlay
          title="Running Speech-to-Speech Pipeline..."
          steps={
            processingMode === 'fast'
              ? ['Recognising speech', 'Translating', 'Generating speech']
              : ['Analysing audio', 'Recognising speech', 'Translating', 'Generating speech']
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
          {result.warnings?.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-900">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                Audio &amp; Quality Notes
              </div>
              <ul className="mt-1 list-inside list-disc space-y-0.5 text-[11px] text-amber-800">
                {result.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200/90 bg-white p-3 shadow-sm">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                    1. Recognized
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                    {result.detected_language_name}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ring-1 ${
                      CONF_STYLES[result.confidence_level] || CONF_STYLES.medium
                    }`}
                  >
                    {result.confidence_level}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(result.transcript, 'transcript')}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100"
                >
                  {copiedField === 'transcript' ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  Copy
                </button>
              </div>
              <p
                dir={detectedCfg?.rtl ? 'rtl' : 'ltr'}
                lang={result.detected_language}
                className="script-output whitespace-pre-wrap text-sm text-slate-800"
              >
                {result.transcript}
              </p>
            </div>

            <div className="rounded-xl border border-gold-300/60 bg-[#fdfaf0] p-3 shadow-sm">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gold-900">
                    2. Translated
                  </span>
                  <span className="rounded-full bg-gold-100 px-2 py-0.5 text-[10px] font-semibold text-gold-900">
                    {result.target_language_name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(result.translated_text, 'translation')}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-white"
                >
                  {copiedField === 'translation' ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  Copy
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
          </div>

          <AudioPlayer
            src={resolveAudioUrl(result.audio_url)}
            downloadUrl={`${resolveAudioUrl(result.download_url)}&filename=${encodeURIComponent(result.filename)}`}
            filename={result.filename}
            title={`3. Translated Audio · ${result.target_language_name}`}
            subtitle={`${result.voice_label} · ${result.rate} · ${result.pitch || '+0Hz'} · Whisper ${result.stt_model}`}
            autoPlay={false}
          />
        </div>
      )}
    </section>
  );
}

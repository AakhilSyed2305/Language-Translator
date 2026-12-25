import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  Loader2,
  Mic,
  Trash2,
  X,
} from 'lucide-react';
import AudioRecorder from '../components/AudioRecorder.jsx';
import { SingleLanguageSelect } from '../components/LanguageSelector.jsx';
import LoadingOverlay from '../components/LoadingOverlay.jsx';
import TimingBadge from '../components/TimingBadge.jsx';
import {
  extractErrorMessage,
  isRequestCanceled,
  speechToText,
} from '../services/api.js';

const CONF_STYLES = {
  high: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  medium: 'bg-amber-50 text-amber-800 ring-amber-200',
  low: 'bg-rose-50 text-rose-800 ring-rose-200',
};

export default function SpeechToTextPage({
  languages,
  processingMode = 'balanced',
  onNotify,
  onSendToTranslate,
  onAddHistory,
}) {
  const [spokenLanguage, setSpokenLanguage] = useState('auto');
  const [audioData, setAudioData] = useState(null);
  const [result, setResult] = useState(null);
  const [reviewedText, setReviewedText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const abortRef = useRef(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (audioData?.previewUrl) URL.revokeObjectURL(audioData.previewUrl);
    };
  }, [audioData]);

  const detectedCfg = languages.find((l) => l.code === result?.detected_language);

  const handleAudioReady = (data) => {
    if (audioData?.previewUrl) URL.revokeObjectURL(audioData.previewUrl);
    setAudioData(data);
    setResult(null);
    setReviewedText('');
    setError('');
  };

  const handleClearAudio = () => {
    abortRef.current?.abort();
    if (audioData?.previewUrl) URL.revokeObjectURL(audioData.previewUrl);
    setAudioData(null);
    setResult(null);
    setReviewedText('');
    setError('');
  };

  const handleTranscribe = async () => {
    if (!audioData?.blob) {
      setError('Please record audio or upload an audio file first.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError('');
    setLoading(true);
    setResult(null);

    try {
      const data = await speechToText({
        audioBlob: audioData.blob,
        filename: audioData.filename,
        language: spokenLanguage,
        processingMode,
        signal: controller.signal,
      });
      setResult(data);
      setReviewedText(data.text || '');
      onNotify?.(
        data.low_confidence ? 'info' : 'success',
        data.low_confidence
          ? `Recognized (${data.detected_language_name}) — please review low-confidence text.`
          : `Speech recognized (${data.detected_language_name}).`,
      );
      if (data.text) {
        onAddHistory?.({
          mode: 'Speech to Text',
          sourceLanguage: data.detected_language_name,
          targetLanguage: 'Transcript',
          input: audioData.filename,
          output: data.text,
        });
      }
    } catch (err) {
      if (isRequestCanceled(err)) {
        onNotify?.('info', 'Transcription cancelled.');
        return;
      }
      const message = extractErrorMessage(err, 'Speech transcription failed.');
      setError(message);
      onNotify?.('error', message);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!reviewedText) return;
    try {
      await navigator.clipboard.writeText(reviewedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      onNotify?.('success', 'Transcript copied to clipboard.');
    } catch {
      onNotify?.('error', 'Clipboard copy was blocked.');
    }
  };

  const handleDownloadTxt = () => {
    if (!reviewedText) return;
    const blob = new Blob([reviewedText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `transcript_${result?.detected_language || 'audio'}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const diag = result?.audio_diagnostics;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0f1116] text-[#f2d374]">
            <Mic className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-display text-base font-extrabold text-[#0f1116] sm:text-lg">
              Speech to Text
            </h2>
            <p className="text-xs text-slate-500">Noise-aware VAD + OpenAI Whisper</p>
          </div>
        </div>

        <div className="w-full sm:w-60">
          <SingleLanguageSelect
            id="stt-language-select"
            value={spokenLanguage}
            onChange={setSpokenLanguage}
            languages={languages}
            allowAuto={true}
            autoLabel="Auto Detect Spoken Language"
            disabled={loading}
          />
        </div>
      </div>

      <AudioRecorder
        audioData={audioData}
        onAudioReady={handleAudioReady}
        onClear={handleClearAudio}
        onError={(msg) => setError(msg)}
        disabled={loading}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <TimingBadge timings={result?.timings_ms} />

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
              onClick={handleClearAudio}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset
            </button>
          )}

          <button
            type="button"
            onClick={handleTranscribe}
            disabled={loading || !audioData}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0f1116] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-md shadow-slate-900/20 transition hover:bg-[#1c1f27] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#f2d374]" />
                Recognising speech...
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5 text-[#f2d374]" />
                Transcribe Speech
              </>
            )}
          </button>
        </div>
      </div>

      {loading && (
        <LoadingOverlay
          title={processingMode === 'fast' ? 'Recognising speech...' : 'Analysing audio & recognising speech...'}
          steps={
            processingMode === 'fast'
              ? ['Recognising speech']
              : ['Analysing audio', 'Detecting speech', 'Conditional denoise', 'Recognising speech']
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
        <div className="animate-slide-up space-y-2.5">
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

          <div className="rounded-xl border border-gold-300/60 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gold-900">
                  Review &amp; Edit
                </span>
                <span className="rounded-full bg-gold-100 px-2 py-0.5 text-[10px] font-semibold text-gold-900">
                  {result.detected_language_name} ({result.detected_language})
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ring-1 ${
                    CONF_STYLES[result.confidence_level] || CONF_STYLES.medium
                  }`}
                >
                  {result.confidence_level} confidence
                </span>
                {diag?.noise_reduction_applied && (
                  <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                    Noise reduced
                  </span>
                )}
                {diag?.silence_trimmed && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                    Silence trimmed
                  </span>
                )}
                {diag?.estimated_snr_db > 0 && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                    SNR {diag.estimated_snr_db} dB
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={!reviewedText}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadTxt}
                  disabled={!reviewedText}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  <Download className="h-3 w-3" />
                  TXT
                </button>
                <button
                  type="button"
                  onClick={() => onSendToTranslate?.(reviewedText, result.detected_language)}
                  disabled={!reviewedText.trim()}
                  className="inline-flex items-center gap-1 rounded-md bg-[#0f1116] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-gold-700 disabled:opacity-40"
                >
                  Translate
                  <ArrowRight className="h-3 w-3 text-[#f2d374]" />
                </button>
              </div>
            </div>

            <textarea
              value={reviewedText}
              onChange={(e) => setReviewedText(e.target.value)}
              dir={detectedCfg?.rtl ? 'rtl' : 'ltr'}
              lang={result.detected_language || undefined}
              rows={3}
              placeholder="No speech detected. Try again with clearer audio."
              className="script-output w-full resize-y bg-transparent p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
        </div>
      )}
    </section>
  );
}

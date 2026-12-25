import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Languages,
  Loader2,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import LanguageSelector from '../components/LanguageSelector.jsx';
import TimingBadge from '../components/TimingBadge.jsx';
import {
  analyzeText,
  extractErrorMessage,
  isRequestCanceled,
  predictText,
  translateText,
} from '../services/api.js';

const MAX_CHARS = 5000;

const QUICK_SAMPLES = [
  {
    label: 'English',
    source: 'en',
    target: 'te',
    text: 'Hello! Welcome to our AI-powered multilingual speech and text translator.',
  },
  {
    label: 'Grammar Test',
    source: 'en',
    target: 'te',
    text: 'I am go to college yesterday',
  },
  {
    label: 'తెలుగు',
    source: 'te',
    target: 'en',
    text: 'నమస్కారం! మీరు ఎలా ఉన్నారు? ఈ రోజు చాలా మంచి రోజు.',
  },
  {
    label: 'हिन्दी',
    source: 'hi',
    target: 'en',
    text: 'नमस्ते! कृत्रिम बुद्धिमत्ता भाषा की बाधाओं को दूर करने में मदद कर रही है।',
  },
];

export default function TextToTextPage({
  languages,
  processingMode = 'balanced',
  initialText = '',
  initialSource = 'auto',
  onNotify,
  onSendToTts,
  onAddHistory,
}) {
  const [sourceLanguage, setSourceLanguage] = useState(initialSource || 'auto');
  const [targetLanguage, setTargetLanguage] = useState('te');
  const [inputText, setInputText] = useState(initialText || '');
  const [result, setResult] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [predictions, setPredictions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [copiedSource, setCopiedSource] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState(false);

  const abortRef = useRef(null);
  const predictAbortRef = useRef(null);

  useEffect(() => {
    if (initialText) setInputText(initialText);
    if (initialSource && initialSource !== 'unknown') setSourceLanguage(initialSource);
  }, [initialText, initialSource]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      predictAbortRef.current?.abort();
    };
  }, []);

  // Gentle debounced next-word predictions (only in balanced / high_accuracy modes)
  useEffect(() => {
    const trimmed = inputText.trim();
    const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;

    if (
      processingMode === 'fast' ||
      wordCount < 2 ||
      trimmed.length > 220 ||
      /[.!?।؟]$/.test(trimmed) ||
      loading ||
      analyzing
    ) {
      setPredictions([]);
      return undefined;
    }

    const timer = setTimeout(async () => {
      predictAbortRef.current?.abort();
      const controller = new AbortController();
      predictAbortRef.current = controller;
      try {
        const res = await predictText({
          text: trimmed,
          language: sourceLanguage,
          signal: controller.signal,
        });
        setPredictions(res.suggestions || []);
      } catch {
        // Silently ignore aborted or transient prediction errors
      }
    }, 900);

    return () => clearTimeout(timer);
  }, [inputText, sourceLanguage, processingMode, loading, analyzing]);

  const sourceCfg = languages.find((l) => l.code === sourceLanguage);
  const targetCfg = languages.find((l) => l.code === targetLanguage);

  const handleSwap = () => {
    if (sourceLanguage === 'auto' || sourceLanguage === targetLanguage) return;
    const prevSource = sourceLanguage;
    const prevTarget = targetLanguage;
    setSourceLanguage(prevTarget);
    setTargetLanguage(prevSource);
    setAnalysis(null);
    setPredictions([]);
    if (result?.translated_text) {
      setInputText(result.translated_text);
      setResult(null);
    }
  };

  const handleTranslate = async (overrideText) => {
    const textToUse = (typeof overrideText === 'string' ? overrideText : inputText).trim();
    if (!textToUse) {
      setError('Please enter some text to translate.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError('');
    setLoading(true);
    try {
      const data = await translateText({
        text: textToUse,
        sourceLanguage,
        targetLanguage,
        processingMode,
        signal: controller.signal,
      });
      setResult(data);
      onNotify?.(
        'success',
        data.cached
          ? `Translated from cache to ${data.target_language_name}.`
          : `Translated to ${data.target_language_name}.`,
      );
      onAddHistory?.({
        mode: 'Text to Text',
        sourceLanguage: data.source_language_name,
        targetLanguage: data.target_language_name,
        input: data.original_text,
        output: data.translated_text,
      });
    } catch (err) {
      if (isRequestCanceled(err)) {
        onNotify?.('info', 'Translation cancelled.');
        return;
      }
      const message = extractErrorMessage(err, 'Translation failed.');
      setError(message);
      onNotify?.('error', message);
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyze = async () => {
    const trimmed = inputText.trim();
    if (!trimmed) {
      setError('Enter text before checking spelling and grammar.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError('');
    setAnalyzing(true);
    try {
      const data = await analyzeText({
        text: trimmed,
        language: sourceLanguage,
        useAi: processingMode !== 'fast',
        signal: controller.signal,
      });
      setAnalysis(data);
      if (data.next_word_suggestions?.length) {
        setPredictions(data.next_word_suggestions);
      }
      if (!data.has_suggestions) {
        onNotify?.('success', 'Text looks good — no issues detected.');
      }
    } catch (err) {
      if (isRequestCanceled(err)) return;
      const message = extractErrorMessage(err, 'Text check failed.');
      setError(message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setLoading(false);
    setAnalyzing(false);
  };

  const applyPrediction = (word) => {
    const needsSpace = inputText.length > 0 && !/\s$/.test(inputText);
    setInputText(`${inputText}${needsSpace ? ' ' : ''}${word}`);
    setPredictions([]);
    setAnalysis(null);
  };

  const acceptSuggestion = () => {
    if (!analysis?.suggested_text) return;
    setInputText(analysis.suggested_text);
    const accepted = analysis.suggested_text;
    setAnalysis(null);
    onNotify?.('success', 'Suggestion applied.');
    handleTranslate(accepted);
  };

  const handleCopy = async (text, which) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'source') {
        setCopiedSource(true);
        setTimeout(() => setCopiedSource(false), 1800);
      } else {
        setCopiedTarget(true);
        setTimeout(() => setCopiedTarget(false), 1800);
      }
      onNotify?.('success', 'Copied to clipboard.');
    } catch {
      onNotify?.('error', 'Clipboard copy was blocked by your browser.');
    }
  };

  const handleClear = () => {
    abortRef.current?.abort();
    setInputText('');
    setResult(null);
    setAnalysis(null);
    setPredictions([]);
    setError('');
  };

  const applySample = (sample) => {
    setSourceLanguage(sample.source);
    setTargetLanguage(sample.target);
    setInputText(sample.text);
    setResult(null);
    setAnalysis(null);
    setPredictions([]);
    setError('');
  };

  return (
    <section className="space-y-4">
      {/* Compact header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0f1116] text-[#f2d374]">
            <Languages className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-display text-base font-extrabold text-[#0f1116] sm:text-lg">
              Text to Text
            </h2>
            <p className="text-xs text-slate-500">Context-aware Gemini translation &amp; checking</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-0.5 text-[11px] font-medium text-slate-400">Try:</span>
          {QUICK_SAMPLES.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => applySample(sample)}
              className="rounded-full border border-slate-200/90 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:border-gold-400 hover:bg-gold-50 hover:text-gold-900"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      {/* Language selector */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/75 p-3">
        <LanguageSelector
          languages={languages}
          sourceLanguage={sourceLanguage}
          targetLanguage={targetLanguage}
          onSourceChange={(code) => {
            setSourceLanguage(code);
            setResult(null);
            setAnalysis(null);
          }}
          onTargetChange={(code) => {
            setTargetLanguage(code);
            setResult(null);
          }}
          onSwap={handleSwap}
          allowAutoSource={true}
          disabled={loading}
        />
      </div>

      {/* Side-by-side panels */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {/* Original */}
        <div className="flex flex-col rounded-xl border border-slate-200/90 bg-white shadow-sm transition focus-within:border-gold-400 focus-within:ring-2 focus-within:ring-gold-400/20">
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Original{sourceCfg ? ` · ${sourceCfg.native_name}` : ''}
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => handleCopy(inputText, 'source')}
                disabled={!inputText}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40"
              >
                {copiedSource ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                {copiedSource ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleClear}
                disabled={!inputText && !result && !analysis}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-slate-500 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" />
                Clear
              </button>
            </div>
          </div>

          <textarea
            value={inputText}
            onChange={(e) => {
              setInputText(e.target.value.slice(0, MAX_CHARS));
              if (analysis) setAnalysis(null);
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                handleTranslate();
              }
            }}
            dir={sourceCfg?.rtl ? 'rtl' : 'ltr'}
            lang={sourceCfg?.code || undefined}
            placeholder="Type or paste text to translate..."
            rows={4}
            className="w-full flex-1 resize-none bg-transparent p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />

          {/* Subtle next-word prediction chips */}
          {predictions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 border-t border-slate-100 bg-slate-50/70 px-3 py-1.5">
              <span className="text-[10px] font-semibold text-slate-400">Next:</span>
              {predictions.map((word) => (
                <button
                  key={word}
                  type="button"
                  onClick={() => applyPrediction(word)}
                  className="rounded-full border border-gold-300/60 bg-white px-2 py-0.5 text-[10px] font-semibold text-gold-900 transition hover:bg-gold-50"
                >
                  + {word}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-100 px-3 py-1.5 text-[10px] text-slate-400">
            <span>Ctrl + Enter to translate</span>
            <span className="font-mono">
              {inputText.length}/{MAX_CHARS}
            </span>
          </div>
        </div>

        {/* Translated */}
        <div className="flex flex-col rounded-xl border border-gold-300/60 bg-gradient-to-br from-[#fdfaf0] via-white to-[#faf5e4] shadow-sm">
          <div className="flex items-center justify-between border-b border-gold-200/60 px-3 py-2">
            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-gold-900">
              Translation{targetCfg ? ` · ${targetCfg.native_name}` : ''}
              {result?.source_language && sourceLanguage === 'auto' && (
                <span className="rounded-full bg-gold-100 px-1.5 py-0.5 text-[9px] font-bold normal-case text-gold-900">
                  {result.source_language_name}
                </span>
              )}
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => handleCopy(result?.translated_text, 'target')}
                disabled={!result?.translated_text}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:bg-white hover:text-slate-900 disabled:opacity-40"
              >
                {copiedTarget ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                {copiedTarget ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => onSendToTts?.(result?.translated_text, targetLanguage)}
                disabled={!result?.translated_text}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-gold-800 transition hover:bg-gold-100 disabled:opacity-40"
              >
                <Volume2 className="h-3 w-3" />
                Speak
              </button>
            </div>
          </div>

          <div
            dir={targetCfg?.rtl ? 'rtl' : 'ltr'}
            lang={targetCfg?.code || undefined}
            className="script-output flex min-h-[120px] flex-1 flex-col p-3 text-sm text-slate-900"
          >
            {loading ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-1.5 text-gold-800">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span className="text-[11px] font-semibold">Translating...</span>
              </div>
            ) : result?.translated_text ? (
              <p className="whitespace-pre-wrap break-words font-medium">{result.translated_text}</p>
            ) : (
              <p className="text-xs text-slate-400">Translated output will appear here.</p>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-gold-200/60 px-3 py-1.5 text-[10px] text-slate-500">
            <span>
              {result
                ? result.translation_skipped
                  ? 'Same language'
                  : result.model
                : 'Ready'}
            </span>
            {result?.translated_text && (
              <span className="font-mono">{result.translated_text.length} chars</span>
            )}
          </div>
        </div>
      </div>

      {/* Non-destructive spelling / grammar suggestion card */}
      {analysis?.has_suggestions && (
        <div className="animate-slide-up rounded-xl border border-gold-300/70 bg-[#fdfaf0] p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-gold-900">
              <Wand2 className="h-3.5 w-3.5 text-gold-700" />
              Suggested Improvement
            </span>
            <span className="text-[10px] text-slate-500">{analysis.summary}</span>
          </div>

          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200/80 bg-white/90 p-2">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Original</span>
              <p className="mt-0.5 text-slate-700">{analysis.original_text}</p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2">
              <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-700">Suggested</span>
              <p className="mt-0.5 font-medium text-emerald-950">{analysis.suggested_text}</p>
            </div>
          </div>

          {analysis.issues?.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {analysis.issues.map((issue, idx) => (
                <span
                  key={`${issue.type}-${idx}`}
                  className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 ring-1 ring-slate-200"
                >
                  <strong className="capitalize text-gold-800">{issue.type.replace('_', ' ')}:</strong>{' '}
                  {issue.message}
                </span>
              ))}
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={acceptSuggestion}
              className="inline-flex items-center gap-1 rounded-full bg-[#0f1116] px-3 py-1 text-[11px] font-semibold text-[#f2d374] hover:bg-[#1c1f27]"
            >
              <Check className="h-3 w-3" />
              Accept &amp; Translate
            </button>
            <button
              type="button"
              onClick={() => handleTranslate(analysis.original_text)}
              className="rounded-full border border-slate-300 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              Translate Original
            </button>
            <button
              type="button"
              onClick={() => setAnalysis(null)}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100"
            >
              <X className="h-3 w-3" />
              Reject
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}

      {/* Action bar & timings */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TimingBadge timings={result?.timings_ms} cached={result?.cached} />

        <div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
          {(loading || analyzing) && (
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
          )}

          <button
            type="button"
            onClick={handleAnalyze}
            disabled={loading || analyzing || !inputText.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-gold-300/80 bg-white px-4 py-2 text-xs font-bold text-gold-900 shadow-sm transition hover:bg-gold-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {analyzing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5 text-gold-700" />
            )}
            Check Text
          </button>

          <button
            type="button"
            onClick={() => handleTranslate()}
            disabled={loading || !inputText.trim() || languages.length === 0}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#0f1116] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-md shadow-slate-900/20 transition hover:bg-[#1c1f27] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#f2d374]" />
                Translating...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5 text-[#f2d374]" />
                Translate Text
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}

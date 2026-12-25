import React, { useEffect, useRef, useState } from 'react';
import {
  FileAudio,
  Mic,
  Square,
  Trash2,
  UploadCloud,
  AlertCircle,
} from 'lucide-react';

const ACCEPTED_AUDIO_TYPES =
  '.mp3,.wav,.m4a,.webm,.ogg,.flac,.mp4,.mpeg,.mpga,.aac,.wma,audio/*';

function formatTimer(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function pickSupportedMimeType() {
  if (typeof window === 'undefined' || !window.MediaRecorder) return { mimeType: '', ext: 'webm' };

  const candidates = [
    { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
    { mimeType: 'audio/webm', ext: 'webm' },
    { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
    { mimeType: 'audio/mp4', ext: 'mp4' },
  ];

  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export default function AudioRecorder({
  audioData,
  onAudioReady,
  onClear,
  onError,
  disabled = false,
}) {
  const [isRecording, setIsRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [micError, setMicError] = useState('');

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const fileInputRef = useRef(null);

  const stopStreamTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopStreamTracks();
    };
  }, []);

  const startRecording = async () => {
    setMicError('');
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      const msg =
        'Microphone recording is not supported in this browser. Try Chrome, Edge, or Firefox, or upload an audio file instead.';
      setMicError(msg);
      onError?.(msg);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const { mimeType, ext } = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalType = mimeType || recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalType });
        stopStreamTracks();
        clearInterval(timerRef.current);
        setIsRecording(false);

        if (blob.size === 0) {
          const msg = 'No audio was captured. Please check your microphone and try again.';
          setMicError(msg);
          onError?.(msg);
          return;
        }

        const filename = `mic_recording_${Date.now()}.${ext}`;
        const previewUrl = URL.createObjectURL(blob);
        onAudioReady({
          blob,
          filename,
          size: blob.size,
          source: 'microphone',
          previewUrl,
          duration: seconds,
        });
      };

      recorder.start(250);
      setIsRecording(true);
      setSeconds(0);
      timerRef.current = setInterval(() => {
        setSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      stopStreamTracks();
      let msg = 'Could not access microphone.';
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        msg =
          'Microphone permission was denied. Please allow microphone access in your browser address bar and try again.';
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        msg = 'No microphone was detected on this device. Connect a mic or upload an audio file.';
      } else if (err.message) {
        msg = `Microphone error: ${err.message}`;
      }
      setMicError(msg);
      onError?.(msg);
    }
  };

  const stopRecording = () => {
    clearInterval(timerRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      setIsRecording(false);
      stopStreamTracks();
    }
  };

  const handleSelectedFile = (file) => {
    if (!file) return;
    setMicError('');

    const maxBytes = 25 * 1024 * 1024;
    if (file.size === 0) {
      const msg = 'Selected audio file is empty.';
      setMicError(msg);
      onError?.(msg);
      return;
    }
    if (file.size > maxBytes) {
      const msg = 'Audio file exceeds the 25 MB limit. Please upload a smaller recording.';
      setMicError(msg);
      onError?.(msg);
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    onAudioReady({
      blob: file,
      filename: file.name,
      size: file.size,
      source: 'upload',
      previewUrl,
      duration: null,
    });
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    if (disabled || isRecording) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) handleSelectedFile(file);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Compact microphone capture card */}
        <div
          className={`flex items-center gap-3.5 rounded-xl border p-3.5 transition-all ${
            isRecording
              ? 'border-rose-300 bg-rose-50/90 ring-2 ring-rose-500/20'
              : 'border-slate-200/90 bg-white/85'
          }`}
        >
          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            disabled={disabled}
            className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white shadow-md transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
              isRecording
                ? 'bg-rose-600 shadow-rose-500/30 hover:bg-rose-700'
                : 'bg-[#0f1116] text-[#f2d374] shadow-slate-900/25 ring-1 ring-gold-400/40 hover:bg-[#1c1f27]'
            }`}
            aria-label={isRecording ? 'Stop recording' : 'Start microphone recording'}
          >
            {isRecording && (
              <span className="absolute inset-0 animate-ping rounded-full bg-rose-400/40" />
            )}
            {isRecording ? (
              <Square className="relative h-4 w-4 fill-current" />
            ) : (
              <Mic className="relative h-5 w-5" />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-900 sm:text-[13px]">
              {isRecording ? 'Recording...' : 'Record Microphone'}
            </p>
            {isRecording ? (
              <div className="mt-1 flex items-center gap-2">
                <div className="flex h-4 items-center gap-0.5" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <span
                      key={idx}
                      className="h-3.5 w-0.5 origin-center animate-pulse-bar rounded-full bg-rose-500"
                      style={{ animationDelay: `${idx * 0.12}s` }}
                    />
                  ))}
                </div>
                <span className="font-mono text-xs font-semibold text-rose-700">
                  {formatTimer(seconds)}
                </span>
                <span className="text-[11px] text-rose-600">Tap stop</span>
              </div>
            ) : (
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                Click mic to speak clearly
              </p>
            )}
          </div>
        </div>

        {/* Compact file upload dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled && !isRecording) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => {
            if (!disabled && !isRecording) fileInputRef.current?.click();
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !disabled && !isRecording) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer items-center gap-3.5 rounded-xl border border-dashed p-3.5 transition-all ${
            isDragging
              ? 'border-gold-500 bg-gold-50/90'
              : 'border-slate-300/90 bg-white/85 hover:border-gold-400 hover:bg-gold-50/40'
          } ${disabled || isRecording ? 'cursor-not-allowed opacity-50' : ''}`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_AUDIO_TYPES}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleSelectedFile(file);
              e.target.value = '';
            }}
            disabled={disabled || isRecording}
          />
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#faf5e4] to-[#f1e1a9] text-[#7a5412] ring-1 ring-gold-300/60">
            <UploadCloud className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-900 sm:text-[13px]">Upload Audio File</p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500">
              MP3 · WAV · M4A · WebM · OGG (max 25 MB)
            </p>
          </div>
        </div>
      </div>

      {micError && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/95 px-3 py-2 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
          <span>{micError}</span>
        </div>
      )}

      {/* Compact audio preview bar */}
      {audioData && (
        <div className="animate-slide-up rounded-xl border border-gold-300/60 bg-gold-50/60 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0f1116] text-[#f2d374]">
                <FileAudio className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">{audioData.filename}</p>
                <p className="text-[11px] text-slate-500">
                  {audioData.source === 'microphone' ? 'Recorded' : 'Uploaded'} · {formatBytes(audioData.size)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClear}
              disabled={disabled}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
            >
              <Trash2 className="h-3 w-3" />
              Remove
            </button>
          </div>
          <audio controls src={audioData.previewUrl} className="h-9 w-full" preload="metadata" />
        </div>
      )}
    </div>
  );
}

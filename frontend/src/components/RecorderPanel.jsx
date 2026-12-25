import { Mic, Square, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const MAX_SECONDS = 120;

function formatClock(total) {
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export default function RecorderPanel({ file, onFile, disabled }) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState({ file: null, url: "" });
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const inputRef = useRef(null);

  if (file !== preview.file) {
    if (preview.url) URL.revokeObjectURL(preview.url);
    setPreview({ file, url: file ? URL.createObjectURL(file) : "" });
  }
  const previewUrl = preview.url;

  useEffect(() => {
    if (!recording) return undefined;
    const timer = setInterval(() => {
      setSeconds((current) => current + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    if (recording && seconds >= MAX_SECONDS) stopRecording();
  }, [recording, seconds]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function pickFile(nextFile) {
    if (!nextFile) return;
    if (!nextFile.type.startsWith("audio/") && !/\.(webm|wav|mp3|m4a|ogg|flac|mp4)$/i.test(nextFile.name)) {
      setError("Choose an audio file (WebM, WAV, MP3, M4A, OGG, or FLAC).");
      return;
    }
    setError("");
    onFile(nextFile);
  }

  async function startRecording() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser cannot record audio. Upload a file instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const type = recorder.mimeType || "audio/webm";
        const extension = type.includes("mp4") ? "mp4" : type.includes("ogg") ? "ogg" : "webm";
        const blob = new Blob(chunksRef.current, { type });
        const recorded = new File([blob], `recording.${extension}`, { type });
        onFile(recorded);
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      };
      recorderRef.current = recorder;
      recorder.start();
      setSeconds(0);
      setRecording(true);
    } catch (err) {
      const denied = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
      setError(
        denied
          ? "Microphone access was blocked. Allow the microphone in the browser, or upload an audio file."
          : "The microphone could not be started. Upload an audio file instead.",
      );
    }
  }

  function stopRecording() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    setRecording(false);
  }

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold text-ink">Record or upload speech</p>
            <p className="mt-1 text-sm text-stone-500">
              Up to two minutes. WebM, WAV, MP3, M4A, OGG, and FLAC are accepted.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {recording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white"
              >
                <Square size={16} />
                Stop {formatClock(seconds)}
              </button>
            ) : (
              <button
                type="button"
                disabled={disabled}
                onClick={startRecording}
                className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand disabled:opacity-50"
              >
                <Mic size={16} />
                Record
              </button>
            )}
            <button
              type="button"
              disabled={disabled || recording}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl border border-line bg-sand px-4 py-2.5 text-sm font-semibold text-ink transition hover:border-brand disabled:opacity-50"
            >
              <Upload size={16} />
              Upload
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="audio/*,.webm,.wav,.mp3,.m4a,.ogg,.flac"
              className="hidden"
              onChange={(event) => {
                pickFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
        </div>
        {recording && (
          <div className="eq mt-4 flex h-8 items-end gap-1" aria-hidden="true">
            {Array.from({ length: 16 }, (_, index) => (
              <span
                key={index}
                className="w-1.5 flex-1 rounded-full bg-brand"
                style={{ height: `${10 + ((index * 17) % 22)}px`, animationDelay: `${index * 70}ms` }}
              />
            ))}
          </div>
        )}
      </div>

      {file && (
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-white px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-xs text-stone-500">{Math.max(1, Math.round(file.size / 1024))} KB</p>
          </div>
          {previewUrl && <audio src={previewUrl} controls className="h-9 max-w-[46%] sm:max-w-xs" />}
          <button
            type="button"
            aria-label="Remove audio"
            onClick={() => onFile(null)}
            className="rounded-lg p-2 text-stone-500 hover:bg-sand hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

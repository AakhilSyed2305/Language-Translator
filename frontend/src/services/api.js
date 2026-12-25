import axios from 'axios';

// Uses Vite dev proxy (/api -> http://127.0.0.1:8000) when VITE_API_BASE_URL is not set.
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 180000,
});

export function isRequestCanceled(error) {
  return axios.isCancel(error) || error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError';
}

export function extractErrorMessage(error, fallback = 'An unexpected error occurred.') {
  if (!error) return fallback;
  if (isRequestCanceled(error)) return 'Request cancelled.';

  if (error.response?.data) {
    const { detail } = error.response.data;
    if (typeof detail === 'string' && detail.trim()) return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      return detail.map((item) => item?.msg || JSON.stringify(item)).join(' • ');
    }
  }

  if (error.code === 'ECONNABORTED') {
    return 'Request timed out. Try Fast Mode or a shorter audio clip.';
  }

  if (error.message === 'Network Error' || !error.response) {
    return `Unable to reach backend (${API_BASE_URL}). Make sure FastAPI is running on port 8000.`;
  }

  return error.message || fallback;
}

export function resolveAudioUrl(path) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

export async function fetchHealth() {
  const { data } = await apiClient.get('/health', { timeout: 8000 });
  return data;
}

export async function fetchLanguages() {
  const { data } = await apiClient.get('/languages', { timeout: 10000 });
  return data.languages || [];
}

export async function analyzeText({ text, language = 'auto', useAi = true, signal }) {
  const { data } = await apiClient.post(
    '/analyze-text',
    { text, language, use_ai: useAi },
    { signal },
  );
  return data;
}

export async function predictText({ text, language = 'auto', signal }) {
  const { data } = await apiClient.post(
    '/predict-text',
    { text, language },
    { signal, timeout: 12000 },
  );
  return data;
}

export async function translateText({
  text,
  sourceLanguage = 'auto',
  targetLanguage,
  processingMode = 'balanced',
  signal,
}) {
  const { data } = await apiClient.post(
    '/translate',
    {
      text,
      source_language: sourceLanguage,
      target_language: targetLanguage,
      processing_mode: processingMode,
    },
    { signal },
  );
  return data;
}

export async function textToSpeech({
  text,
  sourceLanguage = 'auto',
  targetLanguage,
  translateFirst = true,
  voiceGender = 'female',
  voiceId = null,
  rate = '+0%',
  pitch = '+0Hz',
  processingMode = 'balanced',
  signal,
}) {
  const payload = {
    text,
    source_language: sourceLanguage,
    target_language: targetLanguage,
    translate_first: translateFirst,
    voice_gender: voiceGender,
    rate,
    pitch,
    processing_mode: processingMode,
  };
  if (voiceId) payload.voice_id = voiceId;
  const { data } = await apiClient.post('/text-to-speech', payload, { signal });
  return data;
}

export async function speechToText({
  audioBlob,
  filename = 'recording.webm',
  language = 'auto',
  processingMode = 'balanced',
  signal,
}) {
  const formData = new FormData();
  formData.append('audio', audioBlob, filename);
  formData.append('language', language || 'auto');
  formData.append('processing_mode', processingMode || 'balanced');

  const { data } = await apiClient.post('/speech-to-text', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    signal,
  });
  return data;
}

export async function speechToSpeech({
  audioBlob,
  filename = 'recording.webm',
  sourceLanguage = 'auto',
  targetLanguage,
  voiceGender = 'female',
  voiceId = null,
  rate = '+0%',
  pitch = '+0Hz',
  processingMode = 'balanced',
  signal,
}) {
  const formData = new FormData();
  formData.append('audio', audioBlob, filename);
  formData.append('source_language', sourceLanguage || 'auto');
  formData.append('target_language', targetLanguage);
  formData.append('voice_gender', voiceGender || 'female');
  formData.append('rate', rate || '+0%');
  formData.append('pitch', pitch || '+0Hz');
  formData.append('processing_mode', processingMode || 'balanced');
  if (voiceId) formData.append('voice_id', voiceId);

  const { data } = await apiClient.post('/speech-to-speech', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    signal,
  });
  return data;
}

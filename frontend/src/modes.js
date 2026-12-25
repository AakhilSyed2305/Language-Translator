import { AudioLines, Languages, Mic, Volume2 } from "lucide-react";

export const MODES = [
  {
    id: "text",
    title: "Text to Text",
    description: "Translate writing and compare both languages.",
    action: "Translate",
    icon: Languages,
  },
  {
    id: "tts",
    title: "Text to Speech",
    description: "Translate text, then play and download the voice.",
    action: "Speak translation",
    icon: Volume2,
  },
  {
    id: "stt",
    title: "Speech to Text",
    description: "Turn a recording into text with Whisper.",
    action: "Transcribe",
    icon: Mic,
  },
  {
    id: "sts",
    title: "Speech to Speech",
    description: "Speak, translate, and hear the result.",
    action: "Translate speech",
    icon: AudioLines,
  },
];

import { AudioLines } from "lucide-react";
import { MODES } from "../modes";

export default function Sidebar({ mode, onMode, health, history, onHistory }) {
  return (
    <aside className="flex flex-col bg-ink text-stone-100 lg:min-h-screen">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sand text-ink">
          <AudioLines size={22} />
        </div>
        <div>
          <p className="text-lg font-semibold tracking-tight">VoxLingua</p>
          <p className="text-xs text-stone-400">Speech & Text Translator</p>
        </div>
      </div>

      <nav className="flex gap-2 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible lg:px-3">
        {MODES.map((item) => {
          const Icon = item.icon;
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onMode(item.id)}
              className={`min-w-[13rem] rounded-2xl px-3 py-3 text-left transition lg:min-w-0 ${
                active ? "bg-white text-ink" : "hover:bg-white/10"
              }`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Icon size={16} />
                {item.title}
              </span>
              <span className={`mt-1 block text-xs ${active ? "text-stone-500" : "text-stone-400"}`}>
                {item.description}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="mt-2 hidden flex-1 px-4 lg:block">
        <p className="px-1 text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Recent</p>
        <div className="mt-2 space-y-1">
          {history.length === 0 && <p className="px-1 text-sm text-stone-500">Translations you run will appear here.</p>}
          {history.slice(0, 6).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onHistory(item)}
              className="block w-full rounded-xl px-2 py-2 text-left hover:bg-white/10"
            >
              <span className="block truncate text-sm">{item.translated || item.original}</span>
              <span className="text-[11px] uppercase tracking-wide text-stone-500">
                {item.modeLabel} · {item.source} → {item.target}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-auto px-5 py-4 text-xs text-stone-400">
        <p className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${health ? "bg-emerald-400" : "bg-amber-400"}`} />
          {health ? "Backend connected" : "Backend offline"}
        </p>
        <p className="mt-2 leading-5">Gemini · Whisper · Edge TTS</p>
      </div>
    </aside>
  );
}

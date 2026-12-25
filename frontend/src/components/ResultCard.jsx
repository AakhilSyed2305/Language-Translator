import { Copy } from "lucide-react";

export default function ResultCard({ title, text, direction = "ltr", onCopy, placeholder, badge }) {
  return (
    <section className="flex min-h-56 flex-col rounded-2xl border border-line bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
          {badge && <p className="mt-0.5 text-xs text-stone-500">{badge}</p>}
        </div>
        <button
          type="button"
          disabled={!text}
          onClick={() => onCopy(text)}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-stone-500 transition hover:bg-sand hover:text-ink disabled:opacity-40"
        >
          <Copy size={14} />
          Copy
        </button>
      </div>
      <div
        dir={direction}
        className="flex-1 whitespace-pre-wrap text-base leading-7 text-ink"
      >
        {text || <span className="text-stone-400">{placeholder}</span>}
      </div>
    </section>
  );
}

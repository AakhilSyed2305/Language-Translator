export default function LanguageField({
  id,
  label,
  value,
  onChange,
  languages,
  allowAuto = false,
  disabled = false,
}) {
  return (
    <label className="block min-w-0 flex-1" htmlFor={id}>
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-stone-500">
        {label}
      </span>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-xl border border-line bg-white px-3 py-3 text-sm font-medium text-ink shadow-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {allowAuto && <option value="auto">Auto detect</option>}
        {languages.map((language) => (
          <option key={language.code} value={language.code}>
            {language.name} · {language.native}
          </option>
        ))}
      </select>
    </label>
  );
}

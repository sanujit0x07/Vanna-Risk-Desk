import type { ReactNode } from "react";
import LOGOS from "@/lib/token-logos.json";

/** Token logo from the app's own copy of Vanna's token art; a monogram where there is none. Nothing loads from a third party. */
export function TokenMark({ symbol, size = 28 }: { symbol: string; size?: number }) {
  const file = (LOGOS as Record<string, string>)[symbol];
  if (file) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/tokens/${file}`} alt="" width={size} height={size} className="shrink-0 rounded-full bg-surface object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-violet-50 font-semibold text-violet-700"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
    >
      {symbol.replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Vanna's mark with the Risk Desk wordmark. */
export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/vanna-mark.svg" alt="" width={32} height={32} className="size-8" />
      <span className="flex flex-col leading-tight">
        <span className="text-[16px] font-semibold tracking-tight">Risk Desk</span>
        <span className="text-[11px] text-paragraph">by Vanna</span>
      </span>
    </span>
  );
}

/** Listable or not, as a shape and a word. `title` carries the reasons for a hover. */
export function ListBadge({ listable, title }: { listable: boolean; title?: string }) {
  return listable ? (
    <span title={title} className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2 py-0.5 font-sans text-[12px] font-semibold text-blue-800">
      <span aria-hidden className="inline-block size-1.5 rounded-full bg-blue-800" />
      Listable
    </span>
  ) : (
    <span title={title} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 font-sans text-[12px] font-semibold text-paragraph">
      <span aria-hidden className="text-[11px] leading-none">✕</span>
      Not listed
    </span>
  );
}

/** One headline number. */
export function Stat({ label, value, note, accent = false }: { label: string; value: ReactNode; note?: ReactNode; accent?: boolean }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <dt className="text-[12px] font-semibold text-paragraph">{label}</dt>
      <dd className={`num mt-2 text-[24px] leading-9 font-semibold ${accent ? "text-violet-600" : "text-ink"}`}>{value}</dd>
      {note != null && <dd className="mt-0.5 text-[12px] text-paragraph">{note}</dd>}
    </div>
  );
}

/** Segmented filter. */
export function Segments<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border border-line bg-surface p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`h-8 rounded-lg px-3 text-[13px] font-semibold ${value === o.id ? "bg-violet-50 text-violet-700" : "text-paragraph hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Search box for token lists. */
export function SearchBox({ value, onChange, placeholder = "Search tokens" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="h-10 w-full rounded-xl border border-input bg-surface px-3 text-[14px] placeholder:text-placeholder sm:w-56"
    />
  );
}

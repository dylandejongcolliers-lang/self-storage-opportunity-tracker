import Link from "next/link";
import { AGE_BANDS, type AgeBandKey } from "@/lib/listing-age";

// Literal class names only (Tailwind v4 scans source text, so no string-built classes).
const BAND_STYLE: Record<
  AgeBandKey,
  { bar: string; dot: string; text: string }
> = {
  fresh: { bar: "bg-emerald-500", dot: "bg-emerald-500", text: "text-emerald-700" },
  "45-60": { bar: "bg-yellow-400", dot: "bg-yellow-400", text: "text-yellow-700" },
  "60-90": { bar: "bg-orange-500", dot: "bg-orange-500", text: "text-orange-700" },
  "90+": { bar: "bg-red-600", dot: "bg-red-600", text: "text-red-700" },
};

/**
 * Tracker-age bar: every listing (discarded included), left to right by how long it has been
 * on the tracker (fresh -> 45-59 days yellow -> 60-89 orange -> 90+ red). The
 * stale bands link to the Listings filter for that band.
 */
export function AgeBar({
  counts,
  total,
  activeAge,
}: {
  counts: Record<AgeBandKey, number>;
  /** Every listing on the tracker, same number as the page header. */
  total: number;
  activeAge: string;
}) {
  // Every listing counts, discarded ones included, so the bands add up to `total`.
  const all = AGE_BANDS.reduce((sum, b) => sum + counts[b.key], 0);
  const stale = all - counts.fresh;
  const pct = (n: number) => (all ? Math.round((n / all) * 100) : 0);

  return (
    <section
      aria-label="Listing age on the tracker"
      className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
    >
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-sm font-semibold text-slate-900">
          Listing age
          <span className="ml-2 font-normal text-slate-500">
            {stale} of {all} listings are 45+ days old
          </span>
        </h2>
        <span className="text-xs text-slate-400">
          Click a colored band to filter
        </span>
      </div>

      <div className="flex h-4 w-full gap-0.5 overflow-hidden rounded-full bg-slate-100">
        {AGE_BANDS.map((b) => {
          const n = counts[b.key];
          if (n === 0) return null;
          const style = BAND_STYLE[b.key];
          const dimmed = activeAge !== "all" && activeAge !== "stale" && activeAge !== b.key;
          const cls = `${style.bar} h-full min-w-1.5 transition-opacity ${dimmed ? "opacity-30" : ""}`;
          const title = `${b.label}: ${n} listing${n === 1 ? "" : "s"}`;
          return b.key === "fresh" ? (
            <div key={b.key} className={cls} style={{ flexGrow: n, flexBasis: 0 }} title={title} />
          ) : (
            <Link
              key={b.key}
              href={activeAge === b.key ? "/dashboard" : `/dashboard?age=${encodeURIComponent(b.key)}`}
              className={`${cls} hover:opacity-80`}
              style={{ flexGrow: n, flexBasis: 0 }}
              title={`${title} (click to filter)`}
              aria-label={title}
            />
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
          {AGE_BANDS.map((b) => (
            <li key={b.key} className="flex items-center gap-1.5">
              <span className={`inline-block size-2.5 rounded-full ${BAND_STYLE[b.key].dot}`} />
              <span className="text-slate-600">{b.label}</span>
              <span className={`font-semibold tabular-nums ${BAND_STYLE[b.key].text}`}>
                {counts[b.key]}
              </span>
              <span className="text-slate-400">({pct(counts[b.key])}%)</span>
            </li>
          ))}
        </ul>
        <p className="text-sm font-medium tabular-nums text-slate-700">
          {total.toLocaleString("en-US")} total listings
        </p>
      </div>
    </section>
  );
}

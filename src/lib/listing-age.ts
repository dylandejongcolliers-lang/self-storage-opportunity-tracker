// How long a listing has been on the tracker. Computed on the fly (nothing is
// stored), so the "45+ days" flag appears on its own as listings age.

export const STALE_DAYS = 45;
const DAY_MS = 86_400_000;

export function daysOnTracker(createdAt: Date | string, now = Date.now()): number {
  return Math.floor((now - new Date(createdAt).getTime()) / DAY_MS);
}

/** Listings added on or before this moment are "stale". */
export function staleCutoff(now = Date.now()): Date {
  return new Date(now - STALE_DAYS * DAY_MS);
}

/**
 * The age bands on the tracker bar. `from` is inclusive, `to` exclusive (days
 * on the tracker). Fresh = under 45 days; the other three are the stale bands.
 */
export const AGE_BANDS = [
  { key: "fresh", label: "Under 45 days", from: 0, to: 45 },
  { key: "45-60", label: "45–59 days", from: 45, to: 60 },
  { key: "60-90", label: "60–89 days", from: 60, to: 90 },
  { key: "90+", label: "90+ days", from: 90, to: null },
] as const;

export type AgeBandKey = (typeof AGE_BANDS)[number]["key"];

/** URL values of the `age` filter that pick one band. */
export const AGE_BAND_PARAMS = ["fresh", "45-60", "60-90", "90+"] as const;

export function isAgeBandParam(v: unknown): v is (typeof AGE_BAND_PARAMS)[number] {
  return (AGE_BAND_PARAMS as readonly unknown[]).includes(v);
}

/** createdAt range (Prisma-style gt/lte) for one band: from..to days old. */
export function bandCreatedAtRange(
  band: { from: number; to: number | null },
  now = Date.now(),
): { gt?: Date; lte?: Date } {
  const range: { gt?: Date; lte?: Date } = {};
  // `from` days old or older  =>  createdAt <= now - from days
  if (band.from > 0) range.lte = new Date(now - band.from * DAY_MS);
  // younger than `to` days    =>  createdAt >  now - to days
  if (band.to != null) range.gt = new Date(now - band.to * DAY_MS);
  return range;
}

export function isStale(
  l: { createdAt: Date | string; reviewStatus: string | null },
  now = Date.now(),
): boolean {
  return l.reviewStatus !== "Discarded" && daysOnTracker(l.createdAt, now) >= STALE_DAYS;
}

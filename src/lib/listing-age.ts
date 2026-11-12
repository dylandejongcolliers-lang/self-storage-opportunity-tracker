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

export function isStale(
  l: { createdAt: Date | string; reviewStatus: string | null },
  now = Date.now(),
): boolean {
  return l.reviewStatus !== "Discarded" && daysOnTracker(l.createdAt, now) >= STALE_DAYS;
}

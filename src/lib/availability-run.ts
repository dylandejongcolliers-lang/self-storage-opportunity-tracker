import { prisma } from "@/lib/prisma";
import {
  checkAvailability,
  isCheckable,
  type AvailabilityVerdict,
} from "@/lib/availability";

export type AvailabilityChange = {
  id: string;
  propertyName: string;
  verdict: string;
  action: "discarded" | "flagged";
  detail: string;
};

export type AvailabilityRunResult = {
  dryRun: boolean;
  scanned: number;
  checkable: number;
  stillAvailable: number;
  unclear: number;
  changes: AvailabilityChange[];
  durationMs: number;
};

const LABEL: Record<string, string> = {
  sold: "Sold",
  under_contract: "Under contract",
  removed: "Removed by broker",
};

/**
 * Re-check every listing that has a readable broker link and take the dead ones
 * off the active list:
 *  - not yet reviewed  -> Discarded, with the reason filled in (reversible)
 *  - you marked it Interested / Reviewing -> never overridden; flagged for review
 * Listings we can't read (Crexi, LoopNet, index-page links, no link) are untouched.
 */
export async function runAvailabilityCheck(
  opts: { dryRun?: boolean } = {},
): Promise<AvailabilityRunResult> {
  const started = Date.now();
  const dryRun = opts.dryRun === true;

  const listings = await prisma.listing.findMany({
    where: {
      listingLink: { not: null },
      OR: [{ reviewStatus: null }, { reviewStatus: { not: "Discarded" } }],
    },
    select: {
      id: true,
      propertyName: true,
      listingLink: true,
      reviewStatus: true,
      flaggedForReview: true,
    },
  });
  const todo = listings.filter((l) => l.listingLink && isCheckable(l.listingLink));

  const results: { l: (typeof todo)[number]; v: AvailabilityVerdict }[] = [];
  const queue = [...todo];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (queue.length) {
        const l = queue.shift()!;
        results.push({ l, v: await checkAvailability(l.listingLink!) });
      }
    }),
  );

  const changes: AvailabilityChange[] = [];
  let stillAvailable = 0;
  let unclear = 0;

  for (const { l, v } of results) {
    if (v.kind === "available") {
      stillAvailable++;
      continue;
    }
    if (v.kind === "unknown") {
      unclear++;
      continue;
    }
    const label = LABEL[v.kind];
    if (l.reviewStatus == null) {
      changes.push({
        id: l.id,
        propertyName: l.propertyName,
        verdict: label,
        action: "discarded",
        detail: v.why,
      });
      if (!dryRun) {
        await prisma.listing.update({
          where: { id: l.id },
          data: {
            reviewStatus: "Discarded",
            reviewReason: `${label} (auto-check)`,
            reviewedAt: new Date(),
          },
        });
      }
    } else {
      changes.push({
        id: l.id,
        propertyName: l.propertyName,
        verdict: label,
        action: "flagged",
        detail: v.why,
      });
      if (!dryRun && !l.flaggedForReview) {
        await prisma.listing.update({
          where: { id: l.id },
          data: {
            flaggedForReview: true,
            flagReason: `Looks off-market: ${label.toLowerCase()} (you marked it ${l.reviewStatus})`,
          },
        });
      }
    }
  }

  const out: AvailabilityRunResult = {
    dryRun,
    scanned: listings.length,
    checkable: todo.length,
    stillAvailable,
    unclear,
    changes,
    durationMs: Date.now() - started,
  };
  console.log(
    `[availability] ${dryRun ? "DRY RUN " : ""}scanned=${out.scanned} checkable=${out.checkable} available=${stillAvailable} unclear=${unclear} changed=${changes.length} in ${out.durationMs}ms`,
  );
  return out;
}

// The Listings page's filter / search / sort rules, shared so the page and the
// spreadsheet export always agree on exactly which listings are "on screen".

import type { Prisma } from "@prisma/client";
import {
  AGE_BANDS,
  bandCreatedAtRange,
  isAgeBandParam,
  staleCutoff,
} from "@/lib/listing-age";
import {
  isReviewStatus,
  isSortKey,
  isStage,
  parsePriceInput,
  type ReviewStatus,
  type SortKey,
} from "@/lib/listings";

export type SearchParams = { [key: string]: string | string[] | undefined };

export const REVIEW_WHERE: Prisma.ListingWhereInput = {
  OR: [{ marketId: null }, { flaggedForReview: true }],
};

/** On the tracker 45+ days (discarded included, same as the age bar). */
export function STALE_WHERE(): Prisma.ListingWhereInput {
  return { createdAt: { lte: staleCutoff() } };
}

/** Every listing (discarded included) in one age band of the tracker bar. */
export function AGE_BAND_WHERE(
  key: (typeof AGE_BANDS)[number]["key"],
): Prisma.ListingWhereInput {
  const band = AGE_BANDS.find((b) => b.key === key)!;
  return { createdAt: bandCreatedAtRange(band) };
}

export function orderByFor(
  sort: SortKey,
): Prisma.ListingOrderByWithRelationInput[] {
  switch (sort) {
    case "oldest":
      return [{ dateFirstSeen: "asc" }, { createdAt: "asc" }];
    case "priceHigh":
      return [{ askingPrice: { sort: "desc", nulls: "last" } }];
    case "priceLow":
      return [{ askingPrice: { sort: "asc", nulls: "last" } }];
    case "property":
      return [{ propertyName: "asc" }];
    case "stage":
      return [{ stage: "asc" }, { dateFirstSeen: "desc" }];
    case "newest":
    default:
      return [{ dateFirstSeen: "desc" }, { createdAt: "desc" }];
  }
}

const str = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined;

export type ListingQuery = {
  where: Prisma.ListingWhereInput;
  sort: SortKey;
  view: "all" | "review" | "board";
  marketFilter: string[]; // selected market slugs and/or "unassigned"; [] = all
  stageFilter: string; // "all" | Stage
  statusFilter: string; // "all" | "none" (not reviewed) | ReviewStatus
  // stale = on the tracker 45+ days; the others pick one band
  ageFilter: "all" | "stale" | "fresh" | "45-60" | "60-90" | "90+";
  minPrice: number | null; // whole dollars
  maxPrice: number | null;
  /** With a price range set, also keep listings that have no asking price. */
  includeNoPrice: boolean;
  q: string;
};

/**
 * Turn the page's URL params into a Prisma `where`. `activeBoardId` must
 * already be validated by the caller (i.e. the board really exists).
 */
export function buildListingQuery({
  sp,
  marketSlugs,
  activeBoardId,
}: {
  sp: SearchParams;
  marketSlugs: Set<string>;
  activeBoardId?: string;
}): ListingQuery {
  const marketParam = str(sp.market);
  const stageParam = str(sp.stage);
  const statusParam = str(sp.status);
  const sortParam = str(sp.sort);
  const sort: SortKey = isSortKey(sortParam) ? sortParam : "newest";

  const view: "all" | "review" | "board" = activeBoardId
    ? "board"
    : sp.view === "review"
      ? "review"
      : "all";

  const where: Prisma.ListingWhereInput = {};
  const and: Prisma.ListingWhereInput[] = [];

  let stageFilter = "all";
  if (stageParam && isStage(stageParam)) {
    where.stage = stageParam;
    stageFilter = stageParam;
  }

  let statusFilter = "all";
  if (statusParam === "none") {
    where.reviewStatus = null;
    statusFilter = "none";
  } else if (statusParam && isReviewStatus(statusParam)) {
    where.reviewStatus = statusParam as ReviewStatus;
    statusFilter = statusParam;
  }

  // `market` is a comma-separated list of market slugs (states), optionally
  // including "unassigned". Unknown values are ignored; empty = all markets.
  const marketFilter = [
    ...new Set(
      (marketParam ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s === "unassigned" || marketSlugs.has(s)),
    ),
  ];
  if (marketFilter.length) {
    const slugs = marketFilter.filter((s) => s !== "unassigned");
    const ors: Prisma.ListingWhereInput[] = [];
    if (slugs.length) ors.push({ market: { slug: { in: slugs } } });
    if (marketFilter.includes("unassigned")) ors.push({ marketId: null });
    and.push({ OR: ors });
  }

  const ageParam = str(sp.age);
  const ageFilter: ListingQuery["ageFilter"] =
    ageParam === "stale" ? "stale" : isAgeBandParam(ageParam) ? ageParam : "all";
  if (ageFilter === "stale") {
    and.push(STALE_WHERE());
  } else if (ageFilter !== "all") {
    and.push(AGE_BAND_WHERE(ageFilter));
  }

  // Asking-price range (URL: minPrice / maxPrice, whole dollars). A listing
  // with no asking price can't be placed in a range, so it drops out unless
  // "include no price" (URL: noPrice=1) is on.
  let minPrice = parsePriceInput(str(sp.minPrice));
  let maxPrice = parsePriceInput(str(sp.maxPrice));
  if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
    [minPrice, maxPrice] = [maxPrice, minPrice];
  }
  const includeNoPrice = str(sp.noPrice) === "1";
  if (minPrice != null || maxPrice != null) {
    const range = {
      ...(minPrice != null ? { gte: minPrice } : {}),
      ...(maxPrice != null ? { lte: maxPrice } : {}),
    };
    if (includeNoPrice) {
      and.push({ OR: [{ askingPrice: range }, { askingPrice: null }] });
    } else {
      where.askingPrice = range;
    }
  }

  if (view === "review") and.push({ OR: REVIEW_WHERE.OR });
  if (activeBoardId) where.boardLinks = { some: { boardId: activeBoardId } };

  const q = (str(sp.q) ?? "").trim();
  if (q) {
    and.push({
      OR: [
        { propertyName: { contains: q, mode: "insensitive" } },
        { address: { contains: q, mode: "insensitive" } },
        { city: { contains: q, mode: "insensitive" } },
        { state: { contains: q, mode: "insensitive" } },
        { source: { contains: q, mode: "insensitive" } },
        { brokerContact: { contains: q, mode: "insensitive" } },
        { internalNotes: { contains: q, mode: "insensitive" } },
        { market: { name: { contains: q, mode: "insensitive" } } },
      ],
    });
  }
  if (and.length) where.AND = and;

  return {
    where,
    sort,
    view,
    marketFilter,
    stageFilter,
    statusFilter,
    ageFilter,
    minPrice,
    maxPrice,
    includeNoPrice,
    q,
  };
}

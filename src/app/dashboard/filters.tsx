"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDownIcon } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  formatPriceShort,
  parsePriceInput,
  REVIEW_STATUSES,
  REVIEW_STATUS_DOT,
  REVIEW_STATUS_LABELS,
  SORTS,
  SORT_LABELS,
  STAGES,
  STAGE_LABELS,
} from "@/lib/listings";
import { AGE_BANDS, STALE_DAYS, type AgeBandKey } from "@/lib/listing-age";
import type { MarketLite } from "@/lib/markets";

const STATUS_PREFIX = "status:";

/**
 * One end of the price range. Type "2m", "750k" or "2,500,000" and press
 * Enter (or click away) to apply; clear the box to remove that end. Remounted
 * (via `key`) whenever the URL value changes, so it always shows what's applied.
 */
function PriceInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number | null;
  onCommit: (n: number | null) => void;
}) {
  const shown = value == null ? "" : formatPriceShort(value);
  function commit(el: HTMLInputElement) {
    if (el.value.trim() === "") {
      if (value != null) onCommit(null);
      return;
    }
    const n = parsePriceInput(el.value);
    if (n == null) {
      el.value = shown; // not a price: put back what is applied
    } else if (n !== value) {
      onCommit(n);
    } else {
      el.value = shown;
    }
  }
  return (
    <Input
      defaultValue={shown}
      placeholder={label}
      aria-label={label}
      inputMode="text"
      autoComplete="off"
      className="h-7 w-[92px] px-2 text-sm"
      onBlur={(e) => commit(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          commit(e.currentTarget);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

export function Filters({
  market,
  stage,
  status,
  age,
  minPrice,
  maxPrice,
  includeNoPrice,
  staleCount,
  ageCounts,
  sort,
  markets,
}: {
  /** Selected market slugs and/or "unassigned"; empty = all markets. */
  market: string[];
  stage: string;
  /** "all" | "none" (not reviewed) | Interested | Reviewing | Discarded */
  status: string;
  /** "all" | "fresh" (under 45 days) | "stale" (45+ days) | "45-60" | "60-90" | "90+" */
  age: string;
  /** Applied asking-price range in whole dollars (null = open-ended). */
  minPrice: number | null;
  maxPrice: number | null;
  /** Keep listings with no asking price while a price range is applied. */
  includeNoPrice: boolean;
  staleCount: number;
  ageCounts: Record<AgeBandKey, number>;
  sort: string;
  markets: MarketLite[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const sortedMarkets = [...markets].sort((a, b) => a.name.localeCompare(b.name));

  // Local copy of the market selection so several quick clicks don't overwrite
  // each other while the page re-renders. Re-synced whenever the URL changes.
  const marketKey = market.join(",");
  const [prevMarketKey, setPrevMarketKey] = useState(marketKey);
  const [localMarkets, setLocalMarkets] = useState<string[] | null>(null);
  if (prevMarketKey !== marketKey) {
    setPrevMarketKey(marketKey);
    setLocalMarkets(null);
  }
  const selectedMarkets = localMarkets ?? market;

  function setMarkets(next: string[]) {
    setLocalMarkets(next);
    setParams({ market: next.length ? next.join(",") : null });
  }
  function toggleMarket(slug: string, on: boolean) {
    setMarkets(
      on
        ? [...selectedMarkets, slug]
        : selectedMarkets.filter((s) => s !== slug),
    );
  }
  const marketLabel =
    selectedMarkets.length === 0
      ? "All markets"
      : selectedMarkets.length === 1
        ? selectedMarkets[0] === "unassigned"
          ? "Needs assignment"
          : (markets.find((m) => m.slug === selectedMarkets[0])?.name ?? "1 market")
        : `${selectedMarkets.length} markets`;

  /** Set/clear several params at once (null or "all" clears). */
  function setParams(updates: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (!value || value === "all") next.delete(key);
      else next.set(key, value);
    }
    const qs = next.toString();
    router.push(qs ? `/dashboard?${qs}` : "/dashboard");
  }

  // One dropdown holds either a stage or a review status, so picking one
  // clears the other.
  const stageOrStatus =
    status !== "all" ? `${STATUS_PREFIX}${status}` : stage;

  function onStageOrStatus(v: string) {
    if (v === "all") setParams({ stage: null, status: null });
    else if (v.startsWith(STATUS_PREFIX))
      setParams({ stage: null, status: v.slice(STATUS_PREFIX.length) });
    else setParams({ stage: v, status: null });
  }

  const hasFilters =
    market.length > 0 ||
    stage !== "all" ||
    status !== "all" ||
    age !== "all" ||
    minPrice != null ||
    maxPrice != null ||
    includeNoPrice ||
    sort !== "newest";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="w-[190px] justify-between font-normal"
            aria-label="Filter by market"
          >
            <span className="truncate">{marketLabel}</span>
            <ChevronDownIcon className="size-4 shrink-0 opacity-50" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="max-h-80 w-[240px]">
          <DropdownMenuItem
            disabled={selectedMarkets.length === 0}
            onSelect={() => setMarkets([])}
          >
            All markets
          </DropdownMenuItem>
          <DropdownMenuCheckboxItem
            checked={selectedMarkets.includes("unassigned")}
            onCheckedChange={(on) => toggleMarket("unassigned", on)}
            onSelect={(e) => e.preventDefault()}
          >
            Needs assignment
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
          {sortedMarkets.map((m) => (
            <DropdownMenuCheckboxItem
              key={m.id}
              checked={selectedMarkets.includes(m.slug)}
              onCheckedChange={(on) => toggleMarket(m.slug, on)}
              onSelect={(e) => e.preventDefault()}
            >
              {m.name}
              {m.active ? "" : " · inactive"}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Select value={stageOrStatus} onValueChange={onStageOrStatus}>
        <SelectTrigger className="w-[200px]" size="sm">
          <SelectValue placeholder="Stage / status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All stages &amp; statuses</SelectItem>
          <SelectGroup>
            <SelectLabel>Status</SelectLabel>
            {REVIEW_STATUSES.map((s) => (
              <SelectItem key={s} value={`${STATUS_PREFIX}${s}`}>
                <span className="flex items-center gap-2">
                  <span
                    className={`size-2 rounded-full ${REVIEW_STATUS_DOT[s]}`}
                  />
                  {REVIEW_STATUS_LABELS[s]}
                </span>
              </SelectItem>
            ))}
            <SelectItem value={`${STATUS_PREFIX}none`}>
              <span className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-slate-300" />
                Not reviewed
              </span>
            </SelectItem>
          </SelectGroup>
          <SelectGroup>
            <SelectLabel>Stage</SelectLabel>
            {STAGES.map((s) => (
              <SelectItem key={s} value={s}>
                {STAGE_LABELS[s]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>

      <div
        className="flex items-center gap-1.5"
        role="group"
        aria-label="Asking price range"
      >
        <PriceInput
          key={`min-${minPrice ?? ""}`}
          label="Min price"
          value={minPrice}
          onCommit={(n) => setParams({ minPrice: n == null ? null : String(n) })}
        />
        <span className="text-slate-400">–</span>
        <PriceInput
          key={`max-${maxPrice ?? ""}`}
          label="Max price"
          value={maxPrice}
          onCommit={(n) => setParams({ maxPrice: n == null ? null : String(n) })}
        />
        <label
          className="ml-1 flex cursor-pointer items-center gap-1.5 text-sm text-slate-600"
          title="Keep listings with no asking price while a min/max price is applied"
        >
          <input
            type="checkbox"
            className="size-4 cursor-pointer accent-slate-700"
            checked={includeNoPrice}
            onChange={(e) => setParams({ noPrice: e.target.checked ? "1" : null })}
          />
          Include no price
        </label>
      </div>

      <Select value={age} onValueChange={(v) => setParams({ age: v })}>
        <SelectTrigger className="w-[190px]" size="sm">
          <SelectValue placeholder="Days on tracker" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Any time on tracker</SelectItem>
          <SelectItem value="fresh">
            Under {STALE_DAYS} days ({ageCounts.fresh})
          </SelectItem>
          <SelectItem value="stale">
            {STALE_DAYS}+ days ({staleCount})
          </SelectItem>
          {AGE_BANDS.filter((b) => b.key !== "fresh").map((b) => (
            <SelectItem key={b.key} value={b.key}>
              {b.label} ({ageCounts[b.key]})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={sort} onValueChange={(v) => setParams({ sort: v })}>
        <SelectTrigger className="w-[190px]" size="sm">
          <SelectValue placeholder="Sort" />
        </SelectTrigger>
        <SelectContent>
          {SORTS.map((s) => (
            <SelectItem key={s} value={s}>
              {SORT_LABELS[s]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {hasFilters ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push("/dashboard")}
        >
          Clear
        </Button>
      ) : null}
    </div>
  );
}

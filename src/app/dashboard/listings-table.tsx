"use client";

import { Fragment, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Listing } from "@prisma/client";
import { toast } from "sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import {
  ASSIGNEES,
  REVIEW_BLOCK_TINT,
  REVIEW_DETAIL_TINT,
  REVIEW_REASON_SUGGESTIONS,
  REVIEW_ROW_TINT,
  REVIEW_STATUSES,
  REVIEW_STATUS_BADGE,
  REVIEW_STATUS_DOT,
  REVIEW_STATUS_LABELS,
  STAGES,
  STAGE_BADGE_CLASS,
  STAGE_LABELS,
  formatDate,
  formatMoney,
  formatNumber,
  formatPercent,
  isReviewStatus,
  type Assignee,
  type ReviewStatus,
  type Stage,
} from "@/lib/listings";
import { groupByRegion, type MarketLite } from "@/lib/markets";
import { clientTagClass } from "@/lib/clients";
import { listingTitle } from "@/lib/listing-title";
import { daysOnTracker, isStale } from "@/lib/listing-age";
import type { BoardLite } from "@/lib/boards";
import { deleteListing, updateListingFields } from "./actions";
import { removeListingsFromBoard } from "./board-actions";
import { EditListingDialog } from "./edit-listing-dialog";
import { PushToBoardDialog } from "./push-to-board-dialog";
import { MatchToClientDialog, type ClientLite } from "./match-to-client-dialog";
import { FlagForReviewDialog } from "./flag-for-review-dialog";

export type ListingRow = Listing & {
  market: MarketLite | null;
  boardLinks: { addedNote: string }[];
  matches: {
    weekStatus: string;
    client: { id: string; name: string };
  }[];
};

type PatchFn = (
  id: string,
  fields: {
    stage?: Stage;
    assignedTo?: Assignee | null;
    marketId?: string | null;
    flaggedForReview?: boolean;
    reviewStatus?: ReviewStatus | null;
    reviewReason?: string;
  },
) => void;

/** The row's review status if it's one of the three, else null. */
function statusOf(l: { reviewStatus: string | null }): ReviewStatus | null {
  return isReviewStatus(l.reviewStatus) ? l.reviewStatus : null;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`size-4 text-slate-400 transition-transform ${open ? "rotate-90" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M7 5l6 5-6 5" />
    </svg>
  );
}

function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${STAGE_BADGE_CLASS[stage]}`}
    >
      {STAGE_LABELS[stage]}
    </span>
  );
}

function ReviewBadge({ status }: { status: ReviewStatus | null }) {
  if (!status) return null;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${REVIEW_STATUS_BADGE[status]}`}
    >
      <span className={`size-2 rounded-full ${REVIEW_STATUS_DOT[status]}`} />
      {REVIEW_STATUS_LABELS[status]}
    </span>
  );
}

function StaleBadge({ createdAt }: { createdAt: Date | string }) {
  const days = daysOnTracker(createdAt);
  return (
    <span
      title={`On the tracker ${days} days. Confirm it is still available.`}
      className="inline-flex items-center rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-medium text-orange-700 ring-1 ring-inset ring-orange-600/25"
    >
      {days} days
    </span>
  );
}

function FlaggedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/25">
      Flagged
    </span>
  );
}

function ClientTags({
  matches,
}: {
  matches: {
    weekStatus: string;
    client: { id: string; name: string };
  }[];
}) {
  return matches.map((m) => {
    const passed = m.weekStatus === "Passed";
    return (
      <span
        key={m.client.id}
        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
          passed
            ? "bg-slate-100 text-slate-500 ring-slate-300 line-through decoration-slate-400"
            : clientTagClass(m.client.id)
        }`}
      >
        {passed ? `${m.client.name}-Passed` : m.client.name}
      </span>
    );
  });
}

function MarketBadge({ market }: { market: MarketLite | null }) {
  if (!market) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/25">
        Needs market
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
      <span
        className="size-2 rounded-full"
        style={{ backgroundColor: market.color }}
      />
      {market.name}
    </span>
  );
}

function ExternalLink({
  href,
  children,
}: {
  href: string | null;
  children: React.ReactNode;
}) {
  if (!href) return <span className="text-slate-400">—</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-brand font-medium underline underline-offset-2"
    >
      {children}
    </a>
  );
}

function DetailField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-800">{children}</dd>
    </div>
  );
}

/** The expanded detail body — shared by the desktop row and the mobile card. */
function ListingDetail({
  listing,
  markets,
  patch,
  onRemove,
  onPush,
  onMatch,
  onFlag,
  onRemoveFromBoard,
  activeBoardId,
  pending,
}: {
  listing: ListingRow;
  markets: MarketLite[];
  patch: PatchFn;
  onRemove: (l: ListingRow) => void;
  onPush: (id: string) => void;
  onMatch: (id: string) => void;
  onFlag: (id: string) => void;
  onRemoveFromBoard: (id: string) => void;
  activeBoardId?: string;
  pending: boolean;
}) {
  const l = listing;
  const groups = groupByRegion(
    markets.filter((m) => m.active || m.id === l.marketId),
  );
  const boardNote = l.boardLinks[0]?.addedNote ?? "";
  const status = statusOf(l);
  const [reasonOpen, setReasonOpen] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <div>
          <dt className="text-xs font-medium text-slate-500">Market</dt>
          <dd className="mt-1">
            <Select
              value={l.marketId ?? "none"}
              onValueChange={(v) =>
                patch(l.id, { marketId: v === "none" ? null : v })
              }
            >
              <SelectTrigger size="sm" className="w-[200px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                {groups.map(({ region, markets: list }) => (
                  <SelectGroup key={region}>
                    <SelectLabel>{region}</SelectLabel>
                    {list.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-500">Stage</dt>
          <dd className="mt-1">
            <Select
              value={l.stage}
              onValueChange={(v) => patch(l.id, { stage: v as Stage })}
            >
              <SelectTrigger size="sm" className="w-[190px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STAGES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STAGE_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-500">Assigned to</dt>
          <dd className="mt-1">
            <Select
              value={l.assignedTo ?? "none"}
              onValueChange={(v) =>
                patch(l.id, {
                  assignedTo: v === "none" ? null : (v as Assignee),
                })
              }
            >
              <SelectTrigger size="sm" className="w-[150px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                {ASSIGNEES.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-500">Status</dt>
          <dd className="mt-1">
            <Select
              value={status ?? "none"}
              onValueChange={(v) => {
                if (v === "none") {
                  setReasonOpen(false);
                  patch(l.id, { reviewStatus: null });
                } else if (isReviewStatus(v) && v !== status) {
                  // A reason belongs to the status it was given for, so a
                  // change of status starts with a clean slate.
                  setReasonOpen(false);
                  patch(l.id, { reviewStatus: v, reviewReason: "" });
                }
              }}
            >
              <SelectTrigger size="sm" className="w-[170px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">
                  <span className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-slate-300" />
                    Not reviewed
                  </span>
                </SelectItem>
                {REVIEW_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    <span className="flex items-center gap-2">
                      <span
                        className={`size-2 rounded-full ${REVIEW_STATUS_DOT[s]}`}
                      />
                      {REVIEW_STATUS_LABELS[s]}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </dd>
        </div>
        {status ? (
          <div className="min-w-[220px] flex-1 sm:max-w-md">
            <dt className="text-xs font-medium text-slate-500">
              Reason{" "}
              <span className="font-normal text-slate-400">(optional)</span>
            </dt>
            <dd className="mt-1">
              {reasonOpen || l.reviewReason ? (
                <>
                  <Input
                    key={l.reviewReason}
                    defaultValue={l.reviewReason}
                    autoFocus={reasonOpen && !l.reviewReason}
                    maxLength={500}
                    list={`review-reasons-${l.id}`}
                    placeholder={
                      status === "Discarded"
                        ? "Why was it discarded?"
                        : "Add a note on why…"
                    }
                    className="h-8 text-sm"
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v !== l.reviewReason) {
                        patch(l.id, { reviewReason: v });
                      }
                      if (!v) setReasonOpen(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                  {status === "Discarded" ? (
                    <datalist id={`review-reasons-${l.id}`}>
                      {REVIEW_REASON_SUGGESTIONS.map((r) => (
                        <option key={r} value={r} />
                      ))}
                    </datalist>
                  ) : null}
                </>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-slate-500"
                  onClick={() => setReasonOpen(true)}
                >
                  + Add a reason
                </Button>
              )}
            </dd>
          </div>
        ) : null}
      </div>

      <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
        <DetailField label="City">
          {l.city || <span className="text-slate-400">—</span>}
        </DetailField>
        <DetailField label="State">
          {l.state || <span className="text-slate-400">—</span>}
        </DetailField>
        <DetailField label="Units">{formatNumber(l.unitCount)}</DetailField>
        <DetailField label="NRSF">{formatNumber(l.nrsf)}</DetailField>
        <DetailField label="First seen">{formatDate(l.dateFirstSeen)}</DetailField>
        <DetailField label="Source">
          {l.source || <span className="text-slate-400">—</span>}
        </DetailField>
        <DetailField label="Broker contact">
          {l.brokerContact || <span className="text-slate-400">—</span>}
        </DetailField>
        <DetailField label="Listing link">
          <ExternalLink href={l.listingLink}>Open</ExternalLink>
        </DetailField>
        <DetailField label="Deal room">
          <ExternalLink href={l.dealRoomLink}>Open</ExternalLink>
        </DetailField>
      </dl>

      <div>
        <dt className="text-xs font-medium text-slate-500">Internal notes</dt>
        <dd className="mt-0.5 whitespace-pre-wrap text-sm text-slate-800">
          {l.internalNotes || <span className="text-slate-400">—</span>}
        </dd>
      </div>

      {activeBoardId && boardNote ? (
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 ring-1 ring-inset ring-slate-200">
          <span className="font-medium">Board note:</span> {boardNote}
        </div>
      ) : null}

      {l.matches.length > 0 ? (
        <div>
          <dt className="text-xs font-medium text-slate-500">
            In buy box for
          </dt>
          <dd className="mt-1.5 flex flex-wrap gap-1.5">
            <ClientTags matches={l.matches} />
          </dd>
        </div>
      ) : null}

      {l.flaggedForReview ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-amber-50 px-3 py-2 ring-1 ring-inset ring-amber-600/20">
          <div className="min-w-0 text-sm text-amber-800">
            <span className="font-medium">Flagged for review</span>
            {l.flagReason ? ` — ${l.flagReason}` : ""}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto text-amber-800 hover:text-amber-900"
            disabled={pending}
            onClick={() => patch(l.id, { flaggedForReview: false })}
          >
            Clear flag
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <EditListingDialog listing={l} markets={markets} />
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => onMatch(l.id)}
        >
          Push to client buy box
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => onPush(l.id)}
        >
          Add to board
        </Button>
        {!l.flaggedForReview ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => onFlag(l.id)}
          >
            Flag for review
          </Button>
        ) : null}
        {activeBoardId ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => onRemoveFromBoard(l.id)}
          >
            Remove from this board
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
          onClick={() => onRemove(l)}
          disabled={pending}
        >
          Delete
        </Button>
      </div>
    </div>
  );
}

export function ListingsTable({
  listings,
  markets,
  boards,
  clients,
  activeBoardId,
  emptyReview = false,
  emptyBoard = false,
}: {
  listings: ListingRow[];
  markets: MarketLite[];
  boards: BoardLite[];
  clients: ClientLite[];
  activeBoardId?: string;
  emptyReview?: boolean;
  emptyBoard?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [openId, setOpenId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pushOpen, setPushOpen] = useState(false);
  const [pushIds, setPushIds] = useState<string[]>([]);
  const [matchOpen, setMatchOpen] = useState(false);
  const [matchIds, setMatchIds] = useState<string[]>([]);
  const [flagOpen, setFlagOpen] = useState(false);
  const [flagIds, setFlagIds] = useState<string[]>([]);

  const patch: PatchFn = (id, fields) => {
    startTransition(async () => {
      const res = await updateListingFields(id, fields);
      if (!res.ok) {
        toast.error("Could not save that change.");
        return;
      }
      router.refresh();
    });
  };

  function remove(listing: ListingRow) {
    if (
      !window.confirm(`Delete "${listing.propertyName}"? This cannot be undone.`)
    ) {
      return;
    }
    startTransition(async () => {
      const res = await deleteListing(listing.id);
      if (!res.ok) {
        toast.error("Could not delete that listing.");
        return;
      }
      toast.success("Listing deleted.");
      router.refresh();
    });
  }

  function removeFromBoard(ids: string[]) {
    if (!activeBoardId || ids.length === 0) return;
    startTransition(async () => {
      const res = await removeListingsFromBoard(activeBoardId, ids);
      if (!res.ok) {
        toast.error("Could not remove from the board.");
        return;
      }
      toast.success(
        `Removed ${res.removed} from the board (listings kept).`,
      );
      setSelected(new Set());
      router.refresh();
    });
  }

  function openPush(ids: string[]) {
    setPushIds(ids);
    setPushOpen(true);
  }

  function openMatch(ids: string[]) {
    setMatchIds(ids);
    setMatchOpen(true);
  }

  function openFlag(ids: string[]) {
    setFlagIds(ids);
    setFlagOpen(true);
  }

  function toggle(id: string) {
    setOpenId((cur) => (cur === id ? null : id));
  }

  function toggleSelect(id: string) {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allSelected =
    listings.length > 0 && listings.every((l) => selected.has(l.id));

  function toggleSelectAll() {
    setSelected(allSelected ? new Set() : new Set(listings.map((l) => l.id)));
  }

  if (listings.length === 0) {
    return (
      <div className="px-6 py-16 text-center">
        <p className="text-sm font-medium text-slate-900">
          {emptyReview
            ? "Review queue is clear"
            : emptyBoard
              ? "This board is empty"
              : "No listings yet"}
        </p>
        <p className="mt-1 text-sm text-slate-500">
          {emptyReview
            ? "Nothing needs a market assignment or is flagged for review."
            : emptyBoard
              ? "Use “Add to board” on any listing to add it here."
              : "Use “Add listing” or “Bulk add” to enter your first opportunities."}
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Mobile: cards */}
      <ul
        className={`divide-y divide-slate-200 lg:hidden ${pending ? "opacity-60" : ""}`}
      >
        {listings.map((l) => {
          const open = openId === l.id;
          const status = statusOf(l);
          return (
            <li
              key={l.id}
              className={`px-4 py-3.5 ${status ? REVIEW_BLOCK_TINT[status] : ""}`}
            >
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1 size-4 rounded border-slate-300"
                  checked={selected.has(l.id)}
                  onChange={() => toggleSelect(l.id)}
                  aria-label={`Select ${l.propertyName}`}
                />
                <button
                  type="button"
                  onClick={() => toggle(l.id)}
                  className="flex min-w-0 flex-1 items-start gap-2 text-left"
                >
                  <span className="pt-1">
                    <Chevron open={open} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-slate-900">
                      {listingTitle(l)}
                    </span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <MarketBadge market={l.market} />
                      <StageBadge stage={l.stage as Stage} />
                      <ReviewBadge status={status} />
                      {l.flaggedForReview ? <FlaggedBadge /> : null}
                      {isStale(l) ? <StaleBadge createdAt={l.createdAt} /> : null}
                      <ClientTags matches={l.matches} />
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-semibold tabular-nums text-slate-900">
                      {formatMoney(l.askingPrice)}
                    </span>
                    <span className="block text-xs tabular-nums text-slate-500">
                      {formatPercent(l.capRate)} cap
                    </span>
                    <span className="block text-xs tabular-nums text-slate-500">
                      {l.nrsf != null ? `${formatNumber(l.nrsf)} SF` : "— SF"}
                    </span>
                  </span>
                </button>
              </div>

              {open ? (
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <ListingDetail
                    listing={l}
                    markets={markets}
                    patch={patch}
                    onRemove={remove}
                    onPush={(id) => openPush([id])}
                    onMatch={(id) => openMatch([id])}
                    onFlag={(id) => openFlag([id])}
                    onRemoveFromBoard={(id) => removeFromBoard([id])}
                    activeBoardId={activeBoardId}
                    pending={pending}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {/* Desktop: table */}
      <div className="hidden lg:block">
        {/* Fixed layout: the data columns have set widths and the Property
            column takes whatever is left (wrapping its text), so the table
            always fits the page instead of scrolling sideways. */}
        <Table
          className={`table-fixed ${pending ? "opacity-60 transition-opacity" : ""}`}
        >
          <TableHeader>
            <TableRow className="border-slate-200 hover:bg-transparent [&>th]:h-11 [&>th]:text-[13px] [&>th]:font-semibold [&>th]:text-slate-700">
              <TableHead className="w-10 pl-4">
                <input
                  type="checkbox"
                  className="size-4 rounded border-slate-300"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  aria-label="Select all"
                />
              </TableHead>
              <TableHead className="w-8" />
              <TableHead>Property</TableHead>
              <TableHead className="w-[210px]">Market</TableHead>
              <TableHead className="w-[150px]">Stage</TableHead>
              <TableHead className="w-[125px] whitespace-nowrap pr-4 text-right">
                Asking price
              </TableHead>
              <TableHead className="w-[95px] whitespace-nowrap pr-4 text-right">
                Cap rate
              </TableHead>
              <TableHead className="w-[115px] whitespace-nowrap pr-6 text-right">
                NRSF
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {listings.map((l) => {
              const open = openId === l.id;
              const status = statusOf(l);
              return (
                <Fragment key={l.id}>
                  <TableRow
                    onClick={() => toggle(l.id)}
                    className={`cursor-pointer border-slate-100 ${
                      status
                        ? REVIEW_ROW_TINT[status]
                        : open
                          ? "bg-slate-50"
                          : "hover:bg-slate-50/70"
                    }`}
                  >
                    <TableCell
                      className="pl-4"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        className="size-4 rounded border-slate-300"
                        checked={selected.has(l.id)}
                        onChange={() => toggleSelect(l.id)}
                        aria-label={`Select ${l.propertyName}`}
                      />
                    </TableCell>
                    <TableCell>
                      <Chevron open={open} />
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <div className="font-medium break-words text-slate-900">
                        {listingTitle(l)}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <MarketBadge market={l.market} />
                        <ReviewBadge status={status} />
                        {l.flaggedForReview ? <FlaggedBadge /> : null}
                      {isStale(l) ? <StaleBadge createdAt={l.createdAt} /> : null}
                        <ClientTags matches={l.matches} />
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <StageBadge stage={l.stage as Stage} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap pr-4 text-right font-medium tabular-nums text-slate-900">
                      {formatMoney(l.askingPrice)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap pr-4 text-right tabular-nums text-slate-700">
                      {formatPercent(l.capRate)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap pr-6 text-right tabular-nums text-slate-700">
                      {formatNumber(l.nrsf)}
                    </TableCell>
                  </TableRow>
                  {open ? (
                    <TableRow
                      className={`border-slate-100 ${
                        status
                          ? REVIEW_DETAIL_TINT[status]
                          : "bg-slate-50 hover:bg-slate-50"
                      }`}
                    >
                      <TableCell colSpan={8} className="px-6 py-5">
                        <ListingDetail
                          listing={l}
                          markets={markets}
                          patch={patch}
                          onRemove={remove}
                          onPush={(id) => openPush([id])}
                          onMatch={(id) => openMatch([id])}
                          onFlag={(id) => openFlag([id])}
                          onRemoveFromBoard={(id) => removeFromBoard([id])}
                          activeBoardId={activeBoardId}
                          pending={pending}
                        />
                      </TableCell>
                    </TableRow>
                  ) : null}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Bulk action bar */}
      {selected.size > 0 ? (
        <div className="sticky bottom-4 z-10 mx-4 mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-lg">
          <span className="text-sm font-medium text-slate-900">
            {selected.size} selected
          </span>
          <Button
            size="sm"
            disabled={pending}
            onClick={() => openMatch([...selected])}
          >
            Push to client buy box
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => openPush([...selected])}
          >
            Add to board
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => openFlag([...selected])}
          >
            Flag for review
          </Button>
          {activeBoardId ? (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => removeFromBoard([...selected])}
            >
              Remove from board
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            onClick={() => setSelected(new Set())}
          >
            Clear
          </Button>
        </div>
      ) : null}

      <PushToBoardDialog
        open={pushOpen}
        onOpenChange={setPushOpen}
        listingIds={pushIds}
        boards={boards}
        onDone={() => setSelected(new Set())}
      />
      <MatchToClientDialog
        open={matchOpen}
        onOpenChange={setMatchOpen}
        listingIds={matchIds}
        clients={clients}
        onDone={() => setSelected(new Set())}
      />
      <FlagForReviewDialog
        open={flagOpen}
        onOpenChange={setFlagOpen}
        listingIds={flagIds}
        onDone={() => setSelected(new Set())}
      />
    </>
  );
}

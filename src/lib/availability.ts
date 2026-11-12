// Is a listing still on the market? Reads the broker's own listing page and
// classifies it. Pure (no DB) so it can be tested on its own.
//
// Only trust what a page clearly says. Anything ambiguous, blocked or broken is
// "unknown" and the listing is left alone — a wrong "sold" would hide a live deal.

export type AvailabilityVerdict =
  | { kind: "available" }
  | { kind: "sold"; why: string }
  | { kind: "under_contract"; why: string }
  | { kind: "removed"; why: string }
  | { kind: "unknown"; why: string };

/**
 * Sites whose listing pages clearly show sold / under contract / removed.
 * Crexi and LoopNet are deliberately absent: they block automated reads with
 * bot protection and we do not try to get around that. Sites that only link to
 * a generic index page (List Self Storage, Urow, SVN, Franklin Street) cannot
 * be told apart per listing, so they are skipped too.
 */
const SUPPORTED_HOSTS = [
  "marcusmillichap.com",
  "argus-selfstorage.com",
  "matthews.com",
  "melestoragegroup.com",
  "selfstorageadvisory.com",
  "leclaireschlossergroup.com",
];

const UA = "Mozilla/5.0 (compatible; StorageTrackerAvailabilityCheck/1.0)";

function textOf(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ");
}

/** True when this link is something we can read automatically. */
export function isCheckable(link: string): boolean {
  try {
    const u = new URL(link);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    return (
      /^https?:$/.test(u.protocol) &&
      SUPPORTED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))
    );
  } catch {
    return false;
  }
}

/**
 * Classify one fetched page. Exported separately from the fetch so the rules
 * can be unit-tested against saved HTML.
 */
export function classifyPage(input: {
  originalUrl: string;
  finalUrl: string;
  status: number;
  html: string;
}): AvailabilityVerdict {
  const { originalUrl, finalUrl, status, html } = input;
  const host = new URL(originalUrl).hostname.replace(/^www\./, "");
  const orig = new URL(originalUrl);
  const fin = new URL(finalUrl);

  if (status === 404 || status === 410) {
    return { kind: "removed", why: `page returns ${status}` };
  }
  if (status !== 200) return { kind: "unknown", why: `HTTP ${status}` };

  const text = textOf(html);

  // Marcus & Millichap: removed listings bounce to the search page with an error.
  if (host.endsWith("marcusmillichap.com")) {
    if (
      /error=SelectedPropertyNotFound/i.test(fin.search) ||
      /property you are trying to visit is no longer available/i.test(text)
    ) {
      return { kind: "removed", why: "Marcus & Millichap: property no longer listed" };
    }
    return { kind: "available" };
  }

  // Argus: a status banner right after the "Back to Results" link.
  if (host.endsWith("argus-selfstorage.com")) {
    const m = /Back to Results\s+(SOLD|UNDER CONTRACT|PENDING|UNDER LOI)\b/i.exec(text);
    if (m) {
      return /sold/i.test(m[1])
        ? { kind: "sold", why: "Argus page says SOLD" }
        : { kind: "under_contract", why: `Argus page says ${m[1].toUpperCase()}` };
    }
    return { kind: "available" };
  }

  // Matthews: dead listings redirect to the general /listings index.
  if (host.endsWith("matthews.com")) {
    if (/^\/(listings|properties)\/?$/.test(fin.pathname) && fin.pathname !== orig.pathname) {
      return { kind: "removed", why: "Matthews: listing redirects to the index" };
    }
    return { kind: "available" };
  }

  // Cushman & Wakefield (Mele): a "Sold" tag sits beside the NRSF figure.
  if (host.endsWith("melestoragegroup.com")) {
    if (/<\s*>\s*Sold\s+NRSF/i.test(text)) {
      return { kind: "sold", why: "Cushman & Wakefield page marked Sold" };
    }
    return { kind: "available" };
  }

  // CBRE and LeClaire-Schlosser: only a hard 404 (handled above) is reliable.
  if (
    host.endsWith("selfstorageadvisory.com") ||
    host.endsWith("leclaireschlossergroup.com")
  ) {
    return { kind: "available" };
  }

  // Everything else (generic index pages, JS-only sites) can't be read reliably.
  return { kind: "unknown", why: "site not supported for automatic checks" };
}

export async function checkAvailability(link: string): Promise<AvailabilityVerdict> {
  if (!isCheckable(link)) {
    return { kind: "unknown", why: "site blocks automated checks" };
  }
  try {
    const res = await fetch(link, {
      redirect: "follow",
      headers: { "user-agent": UA, accept: "text/html" },
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
    const html = (await res.text()).slice(0, 700_000);
    return classifyPage({ originalUrl: link, finalUrl: res.url, status: res.status, html });
  } catch (err) {
    return {
      kind: "unknown",
      why: `could not load page (${err instanceof Error ? err.message : "error"})`,
    };
  }
}

import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { runAvailabilityCheck } from "@/lib/availability-run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function tokenMatches(
  header: string | null,
  expected: string | undefined,
): boolean {
  if (!expected) return false;
  const m = /^Bearer\s+(.+)$/i.exec(header ?? "");
  if (!m) return false;
  const got = Buffer.from(m[1]);
  const want = Buffer.from(expected);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/**
 * GET or POST /api/cron/check-availability[?dryRun=1]
 * Weekly job (see vercel.json). Auth: Vercel's CRON_SECRET, the ingest token,
 * or a dashboard session. `dryRun=1` reports what it would change and changes
 * nothing.
 */
async function handle(request: Request) {
  const auth = request.headers.get("authorization");
  const allowed =
    tokenMatches(auth, process.env.CRON_SECRET) ||
    tokenMatches(auth, process.env.INGEST_API_TOKEN) ||
    (await isAuthenticated());
  if (!allowed) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";
  try {
    return NextResponse.json({
      ok: true,
      ...(await runAvailabilityCheck({ dryRun })),
    });
  } catch (err) {
    console.error("[availability] failed:", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Check failed." },
      { status: 500 },
    );
  }
}

export const GET = handle;
export const POST = handle;

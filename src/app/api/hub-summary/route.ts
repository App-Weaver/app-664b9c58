import { NextRequest, NextResponse } from "next/server";
import { getServerSession, getSessionUserIds } from "@/lib/auth/server";
import type { GameProgressReport } from "@/lib/hub-bridge";
import { getDb } from "@/lib/schema";

/** Per-day play summary pulled by The Margin so browser play shows up in the native hub. */
export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { synced: false, reason: "unauthorized", reports: [] as GameProgressReport[] },
      { status: 401 },
    );
  }

  const rawDays = Number(req.nextUrl.searchParams.get("days") ?? 14);
  const days = Number.isFinite(rawDays) ? Math.min(60, Math.max(1, Math.floor(rawDays))) : 14;
  const sql = await getDb().catch(() => null);
  if (!sql) {
    return NextResponse.json({ synced: false, reason: "unavailable", reports: [] as GameProgressReport[] }, { status: 503 });
  }

  const ids = getSessionUserIds(session).map((id) => `u:${id}`);
  const rows = await sql`
    SELECT date_key, submitted_at, hands, net::float AS net, ev_accuracy::float AS ev_accuracy
    FROM runs
    WHERE kind = 'daily' AND player_id = ANY(${ids}) AND created_at > now() - make_interval(days => ${days})
    ORDER BY date_key DESC`;
  const reports = rows.map(
    (r): GameProgressReport => ({
      date: r.date_key,
      status: r.submitted_at ? "solved" : "in-progress",
      summaryNote: r.submitted_at ? `${r.ev_accuracy.toFixed(1)}% EV accuracy, ${r.net > 0 ? "+" : ""}${r.net} units` : undefined,
      metrics: r.submitted_at ? { score: Math.round(r.ev_accuracy * 10), moves: r.hands } : undefined,
      updatedAt: new Date(r.submitted_at ?? Date.now()).toISOString(),
    }),
  );
  return NextResponse.json({ synced: true, days, reports });
}

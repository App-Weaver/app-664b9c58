import { NextRequest } from "next/server";
import { ApiError, getPlayer, requireDb, respond } from "@/lib/api";
import { isCurrentDateKey } from "@/lib/dates";

const MIN_HANDS = 25;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const player = await getPlayer(req);
    const sql = await requireDb();
    const q = req.nextUrl.searchParams;
    const byNet = q.get("sort") === "net";
    const daily = q.get("board") !== "ranked";
    const date = q.get("date");
    if (daily && !isCurrentDateKey(date)) throw new ApiError(400, "That daily board is not open.");

    const rows = await sql`
      WITH best AS (
        SELECT DISTINCT ON (player_id) player_id, hands, net, ev_accuracy, decisions, correct, avg_ms, submitted_at
        FROM runs
        WHERE submitted_at IS NOT NULL AND kind = ${daily ? "daily" : "ranked"}
          AND (${!daily} OR date_key = ${date})
          AND (${daily} OR hands >= ${MIN_HANDS})
        ORDER BY player_id, (CASE WHEN ${byNet} THEN net ELSE ev_accuracy END) DESC, net DESC
      ), placed AS (
        SELECT b.*, ROW_NUMBER() OVER (
          ORDER BY (CASE WHEN ${byNet} THEN net ELSE ev_accuracy END) DESC,
                   (CASE WHEN ${byNet} THEN ev_accuracy ELSE net END) DESC, submitted_at
        )::int AS place FROM best b
      )
      SELECT p.place, p.player_id, p.hands, p.net::float AS net, p.ev_accuracy::float AS ev_accuracy,
        p.decisions, p.correct, p.avg_ms, pl.name
      FROM placed p LEFT JOIN players pl ON pl.id = p.player_id
      WHERE p.place <= 50 OR p.player_id = ANY(${player.ids})
      ORDER BY p.place`;
    return {
      minHands: daily ? null : MIN_HANDS,
      rows: rows.map(({ player_id, name, ...r }) => ({
        ...r,
        name: name || (String(player_id).startsWith("g:") ? `Guest ${String(player_id).slice(2, 6).toUpperCase()}` : "Player"),
        you: player.ids.includes(player_id),
      })),
    };
  });
}

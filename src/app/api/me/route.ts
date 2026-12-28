import { ApiError, getPlayer, readJson, requireDb, respond, saveName } from "@/lib/api";
import { cleanName } from "@/lib/bj/names";
import { sanitizePrefs } from "@/lib/prefs";

export async function GET(req: Request) {
  return respond(async () => {
    const player = await getPlayer(req);
    const fallback = player.session ? cleanName(player.session.user.name) || "Player" : null;
    const sql = await requireDb().catch(() => null);
    if (!sql) return { id: player.id, signedIn: Boolean(player.session), name: fallback, prefs: null, online: false };

    if (player.session && player.guest) {
      // Scores set as a guest on this device move to the account.
      await sql`
        UPDATE runs r SET player_id = ${player.id}
        WHERE r.player_id = ${player.guest} AND r.submitted_at IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM runs o WHERE o.kind = 'daily' AND r.kind = 'daily'
              AND o.player_id = ${player.id} AND o.date_key = r.date_key)`;
    }
    const rows = await sql`
      SELECT name, prefs FROM players WHERE id = ANY(${player.ids})
      ORDER BY (id = ${player.id}) DESC, updated_at DESC`;
    return {
      id: player.id,
      signedIn: Boolean(player.session),
      name: rows.find((r) => r.name)?.name ?? fallback,
      prefs: rows.find((r) => r.prefs)?.prefs ?? null,
      online: true,
    };
  });
}

export async function PUT(req: Request) {
  return respond(async () => {
    const player = await getPlayer(req);
    const sql = await requireDb();
    const body = await readJson(req, 10_000);
    const out: { name?: string } = {};
    if (body.name !== undefined) {
      out.name = await saveName(sql, player.id, body.name);
      for (const id of player.session ? player.ids : []) {
        if (id !== player.id) await sql`UPDATE players SET name = ${out.name} WHERE id = ${id}`;
      }
    }
    if (body.prefs !== undefined) {
      if (!player.session) throw new ApiError(401, "Sign in to sync preferences.");
      const prefs = JSON.stringify(sanitizePrefs(body.prefs));
      await sql`
        INSERT INTO players (id, prefs) VALUES (${player.id}, ${prefs}::jsonb)
        ON CONFLICT (id) DO UPDATE SET prefs = EXCLUDED.prefs, updated_at = now()`;
    }
    return out;
  });
}

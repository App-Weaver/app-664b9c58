import { ApiError, getPlayer, readJson, requireDb, respond } from "@/lib/api";
import { parseResult } from "@/lib/results";

/** Merge this device's finished shoes into the account and return the combined history. */
export async function POST(req: Request) {
  return respond(async () => {
    const player = await getPlayer(req);
    if (!player.session) throw new ApiError(401, "Sign in to sync your stats.");
    const sql = await requireDb();
    const body = await readJson(req, 2_000_000);
    const results = (Array.isArray(body.results) ? body.results.slice(0, 300) : [])
      .map(parseResult)
      .filter((r) => r !== null);
    if (results.length) {
      await sql`
        INSERT INTO shoe_results (id, user_id, finished_at, result)
        SELECT r->>'id', ${player.id}, to_timestamp((r->>'at')::float8 / 1000), r
        FROM jsonb_array_elements(${JSON.stringify(results)}::jsonb) r
        ON CONFLICT DO NOTHING`;
    }
    const rows = await sql`
      SELECT DISTINCT ON (finished_at, id) result FROM shoe_results
      WHERE user_id = ANY(${player.ids}) ORDER BY finished_at DESC, id LIMIT 500`;
    return { results: rows.map((r) => r.result) };
  });
}

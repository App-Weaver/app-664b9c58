import { ApiError, getPlayer, readJson, requireDb, respond } from "@/lib/api";
import { cleanName } from "@/lib/bj/names";
import { createRoom, sanitizeSettings } from "@/lib/bj/room";
import { newRoomCode } from "@/lib/rooms";

export async function POST(req: Request) {
  return respond(async () => {
    const player = await getPlayer(req);
    const sql = await requireDb();
    const body = await readJson(req, 5000);
    const name = cleanName(body.name);
    if (!name) throw new ApiError(400, "Enter a display name.");
    const settings = sanitizeSettings((body.settings ?? {}) as object);
    await sql`DELETE FROM rooms WHERE updated_at < now() - interval '24 hours'`;
    for (let i = 0; i < 5; i++) {
      const code = newRoomCode();
      const now = Date.now();
      const room = createRoom(code, player.id, name, settings, now);
      const [row] = await sql`
        INSERT INTO rooms (code, state) VALUES (${code}, ${JSON.stringify(room)}::jsonb)
        ON CONFLICT DO NOTHING RETURNING code`;
      if (row) {
        await sql`INSERT INTO room_presence (code, player_id, seen_at) VALUES (${code}, ${player.id}, ${now})`;
        return { code };
      }
    }
    throw new ApiError(503, "Could not open a room. Try again.");
  });
}

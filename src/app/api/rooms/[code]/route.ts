import { NextRequest } from "next/server";
import { ApiError, getPlayer, readJson, requireDb, respond, type Db } from "@/lib/api";
import { applyRoomAction, tick, viewRoom, type NewShoe, type Room, type RoomAction } from "@/lib/bj/room";
import { OFFLINE_MS, loadRoom, mutateRoom, prepareShoe } from "@/lib/rooms";

export const maxDuration = 30;

const HOLD_MS = 8000;
const STEP_MS = 200;

type Context = { params: Promise<{ code: string }> };

async function roomCode(ctx: Context) {
  const code = (await ctx.params).code.toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) throw new ApiError(404, "No room has that code. Check it with your host.", "not_found");
  return code;
}

const touch = (sql: Db, code: string, pid: string, now: number) => sql`
  INSERT INTO room_presence (code, player_id, seen_at) SELECT code, ${pid}, ${now} FROM rooms WHERE code = ${code}
  ON CONFLICT (code, player_id) DO UPDATE SET seen_at = EXCLUDED.seen_at`;

/** Copy who is still polling into the room. Returns true when someone came or went. */
function applyPresence(room: Room, seen: Map<string, number>, now: number): boolean {
  let changed = false;
  for (const m of room.members) {
    const at = Math.max(seen.get(m.pid) ?? 0, m.seenAt);
    const online = now - at < OFFLINE_MS;
    if (online !== m.online) {
      m.online = online;
      m.seenAt = at;
      changed = true;
    }
  }
  return changed;
}

/** Long poll: answers as soon as the room moves past the caller's version. */
export async function GET(req: NextRequest, ctx: Context) {
  return respond(async () => {
    const code = await roomCode(ctx);
    const player = await getPlayer(req);
    const sql = await requireDb();
    const have = Number(req.nextUrl.searchParams.get("v") ?? 0);
    const started = Date.now();

    let { room, version } = await loadRoom(sql, code);
    if (!room.members.some((m) => m.pid === player.id)) {
      const removed = room.banned.includes(player.id);
      throw new ApiError(403, removed ? "The host removed you from this room." : "Join this room to see the table.", removed ? "removed" : "not_member");
    }
    await touch(sql, code, player.id, started);
    const rows = await sql`SELECT player_id, seen_at::float8 AS seen_at FROM room_presence WHERE code = ${code}`;
    const seen = new Map(rows.map((r) => [r.player_id as string, r.seen_at as number]));
    if (applyPresence(structuredClone(room), seen, started)) {
      ({ room, version } = await mutateRoom(sql, code, (r) => {
        const now = Date.now();
        const moved = applyPresence(r, seen, now);
        return tick(r, now) || moved;
      }));
    }

    let wake = room.deadline;
    for (;;) {
      const now = Date.now();
      if (wake !== null && now >= wake) {
        ({ room, version } = await mutateRoom(sql, code, (r) => tick(r, Date.now())));
        wake = room.deadline;
      }
      if (version !== have) return viewRoom(room, player.id, Date.now(), version);
      if (now - started > HOLD_MS || req.signal.aborted) return { unchanged: true, version, now };
      await new Promise((r) => setTimeout(r, STEP_MS));
      const [row] = await sql`
        SELECT version, wake_at::float8 AS wake_at, CASE WHEN version <> ${version} THEN state END AS state
        FROM rooms WHERE code = ${code}`;
      if (!row) throw new ApiError(404, "This room has closed.", "not_found");
      wake = row.wake_at;
      if (row.state) {
        room = row.state as Room;
        version = row.version;
        if (!room.members.some((m) => m.pid === player.id)) throw new ApiError(403, "The host removed you from this room.", "removed");
      }
    }
  });
}

export async function POST(req: Request, ctx: Context) {
  return respond(async () => {
    const code = await roomCode(ctx);
    const player = await getPlayer(req);
    const sql = await requireDb();
    const action = (await readJson(req, 5000)) as unknown as RoomAction;
    const now = Date.now();
    const touched = action.type === "leave" ? null : touch(sql, code, player.id, now).catch(() => null);
    const { room, version } = await mutateRoom(sql, code, async (r) => {
      const fresh: NewShoe | null = action.type === "start" ? await prepareShoe(r.settings.rules) : null;
      applyRoomAction(r, player.id, action, Date.now(), fresh ? () => fresh : undefined);
    });
    await touched;
    if (!room.members.some((m) => m.pid === player.id)) return { left: true };
    return viewRoom(room, player.id, Date.now(), version);
  });
}

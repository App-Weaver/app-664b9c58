import { randomInt } from "node:crypto";
import { ApiError, type Db } from "@/lib/api";
import { newSalt, shoeCommitment, shuffledShoe } from "@/lib/bj/cards";
import { nextWake, type NewShoe, type Room } from "@/lib/bj/room";
import type { Rules } from "@/lib/bj/rules";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Polls refresh presence at least every 8 seconds; three misses means the player is gone. */
export const OFFLINE_MS = 20_000;

export const newRoomCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export async function prepareShoe(rules: Rules): Promise<NewShoe> {
  const shoe = shuffledShoe(rules.decks);
  const salt = newSalt();
  return { shoe, salt, commit: await shoeCommitment(shoe, salt) };
}

export async function loadRoom(sql: Db, code: string): Promise<{ room: Room; version: number }> {
  const [row] = await sql`SELECT state, version FROM rooms WHERE code = ${code}`;
  if (!row) throw new ApiError(404, "No room has that code. Check it with your host.", "not_found");
  return { room: row.state as Room, version: row.version };
}

/** Read, change and write back, retrying when another player's change landed first. */
export async function mutateRoom(
  sql: Db,
  code: string,
  change: (room: Room) => Promise<boolean | void> | boolean | void,
): Promise<{ room: Room; version: number }> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const { room, version } = await loadRoom(sql, code);
    if ((await change(room)) === false) return { room, version };
    const [saved] = await sql`
      UPDATE rooms SET state = ${JSON.stringify(room)}::jsonb, version = version + 1, wake_at = ${nextWake(room)}, updated_at = now()
      WHERE code = ${code} AND version = ${version}
      RETURNING version`;
    if (saved) return { room, version: saved.version };
    await new Promise((r) => setTimeout(r, 15 + Math.random() * 40 * (attempt + 1)));
  }
  throw new ApiError(409, "The table is busy. Try that again.");
}

import { createHash } from "node:crypto";
import type { NeonQueryFunction } from "@neondatabase/serverless";
import { NextResponse } from "next/server";
import { getServerSession, getSessionUserIds, type VerifiedSession } from "@/lib/auth/server";
import { cleanName } from "@/lib/bj/names";
import { getDb } from "@/lib/schema";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code = "error",
  ) {
    super(message);
  }
}

export type Db = NeonQueryFunction<false, false>;

export async function requireDb(): Promise<Db> {
  const sql = await getDb();
  if (!sql) throw new ApiError(503, "Online play isn't set up yet. The app owner needs to set DATABASE_URL.", "db_unconfigured");
  return sql;
}

/** Wrap a handler so failures reach the client as a readable message. */
export async function respond(fn: () => Promise<unknown>): Promise<NextResponse> {
  try {
    const body = await fn();
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ApiError || (error instanceof Error && "status" in error && typeof error.status === "number")) {
      const e = error as Error & { status: number; code?: string };
      return NextResponse.json({ error: e.code ?? "error", message: e.message }, { status: e.status });
    }
    console.error(error);
    return NextResponse.json({ error: "server_error", message: "Something went wrong. Try again." }, { status: 500 });
  }
}

export async function readJson(req: Request, maxBytes = 100_000): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > maxBytes) throw new ApiError(413, "That request is too large.");
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    // Falls through to the error below.
  }
  throw new ApiError(400, "That request could not be read.");
}

/** Public ID for a device token. The token itself stays private to its owner. */
export function guestId(req: Request): string | null {
  const token = req.headers.get("x-player-token") ?? "";
  if (!/^[A-Za-z0-9-]{20,64}$/.test(token)) return null;
  return `g:${createHash("sha256").update(token).digest("hex").slice(0, 24)}`;
}

export type Player = { id: string; guest: string | null; session: VerifiedSession | null; ids: string[] };

export async function getPlayer(req: Request): Promise<Player> {
  // Guests send neither, so skip the round trip to the auth service.
  const mayHaveSession = req.headers.has("authorization") || /neon-?auth/i.test(req.headers.get("cookie") ?? "");
  const session = mayHaveSession ? await getServerSession() : null;
  const guest = guestId(req);
  if (session) return { id: `u:${session.user.id}`, guest, session, ids: getSessionUserIds(session).map((id) => `u:${id}`) };
  if (!guest) throw new ApiError(400, "This device has no player ID. Reload and try again.");
  return { id: guest, guest, session: null, ids: [guest] };
}

export async function saveName(sql: Db, id: string, raw: unknown): Promise<string> {
  const name = cleanName(raw);
  if (!name) throw new ApiError(400, "Enter a display name of 1 to 24 characters.");
  await sql`
    INSERT INTO players (id, name) VALUES (${id}, ${name})
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, updated_at = now()`;
  return name;
}

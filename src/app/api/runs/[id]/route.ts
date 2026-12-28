import { ApiError, getPlayer, readJson, requireDb, respond } from "@/lib/api";
import { START_BANKROLL, sanitizeRules } from "@/lib/bj/rules";
import { applyOp, createSession, evAccuracy, isOver, summarize, type Op } from "@/lib/bj/session";

function parseOps(input: unknown): Op[] {
  if (!Array.isArray(input) || input.length > 2500) throw new ApiError(400, "That play log could not be read.");
  return input.map((raw): Op => {
    const o = (raw ?? {}) as Record<string, unknown>;
    const ms = Number(o.ms);
    if (o.t === "b" && typeof o.v === "number") return { t: "b", v: o.v };
    if (o.t === "a" && (o.v === "H" || o.v === "S" || o.v === "D" || o.v === "P" || o.v === "R")) return { t: "a", v: o.v, ms };
    if (o.t === "i" && typeof o.v === "boolean") return { t: "i", v: o.v, ms };
    if (o.t === "q" && (typeof o.v === "number" || typeof o.v === "string")) return { t: "q", v: o.v, ms };
    throw new ApiError(400, "That play log could not be read.");
  });
}

/** Replay the player's inputs against the stored shoe and score the result here, not in the browser. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { id } = await ctx.params;
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new ApiError(404, "That run was not found.");
    const player = await getPlayer(req);
    const sql = await requireDb();
    const owners = player.guest ? [...player.ids, player.guest] : player.ids;
    const [run] = await sql`
      SELECT kind, rules, shoe, salt, commitment, submitted_at IS NOT NULL AS submitted
      FROM runs WHERE id = ${id} AND player_id = ANY(${owners})`;
    if (!run) throw new ApiError(404, "That run was not found.");
    if (run.submitted) return { saved: true };

    const body = await readJson(req, 300_000);
    let session = createSession({
      id,
      mode: run.kind,
      rules: sanitizeRules(run.rules),
      shoe: run.shoe,
      salt: run.salt,
      commit: run.commitment,
      bankroll: START_BANKROLL,
      quiz: run.rules.quiz,
    });
    for (const op of parseOps(body.ops)) {
      const next = applyOp(session, op);
      if (!next) throw new ApiError(422, "This run does not match its shoe, so it was not ranked.", "mismatch");
      session = next;
    }
    if (!isOver(session)) throw new ApiError(422, "Finish the shoe before submitting it.");
    const r = summarize(session);
    await sql`
      UPDATE runs SET submitted_at = now(), hands = ${r.hands}, net = ${r.net}, ev_accuracy = ${evAccuracy(r) ?? 0},
        decisions = ${r.decisions}, correct = ${r.correct}, avg_ms = ${r.avgMs}, checks = ${r.checks}, checks_correct = ${r.checksCorrect}
      WHERE id = ${id} AND submitted_at IS NULL`;
    return { saved: true };
  });
}

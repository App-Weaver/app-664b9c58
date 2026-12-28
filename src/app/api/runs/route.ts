import { randomUUID } from "node:crypto";
import { ApiError, getPlayer, readJson, requireDb, respond, saveName } from "@/lib/api";
import { newSalt, shoeCommitment, shuffledShoe } from "@/lib/bj/cards";
import { DAILY_RULES, START_BANKROLL, sanitizeRules } from "@/lib/bj/rules";
import { isCurrentDateKey } from "@/lib/dates";

/** Shuffle and store a shoe before the player sees a card. */
export async function POST(req: Request) {
  return respond(async () => {
    const player = await getPlayer(req);
    const sql = await requireDb();
    const body = await readJson(req, 5000);
    if (body.name) await saveName(sql, player.id, body.name);

    if (body.kind === "daily") {
      const date = body.date;
      if (!isCurrentDateKey(date)) throw new ApiError(400, "That daily shoe is not open. Check your device's date.");
      const order = shuffledShoe(DAILY_RULES.decks);
      const salt = newSalt();
      await sql`
        INSERT INTO daily_shoes (date_key, shoe, salt, commitment)
        VALUES (${date}, ${JSON.stringify(order)}::jsonb, ${salt}, ${await shoeCommitment(order, salt)})
        ON CONFLICT DO NOTHING`;
      await sql`
        INSERT INTO runs (id, kind, date_key, player_id, rules, shoe, salt, commitment)
        SELECT ${randomUUID()}, 'daily', ${date}, ${player.id}, ${JSON.stringify(DAILY_RULES)}::jsonb, shoe, salt, commitment
        FROM daily_shoes WHERE date_key = ${date}
        ON CONFLICT DO NOTHING`;
      const [run] = await sql`
        SELECT id, rules, shoe, salt, commitment, submitted_at IS NOT NULL AS submitted
        FROM runs WHERE kind = 'daily' AND date_key = ${date} AND player_id = ${player.id}`;
      if (run.submitted) throw new ApiError(409, "You have already played today's shoe. It counts once a day.", "already_played");
      return { id: run.id, rules: run.rules, shoe: run.shoe, salt: run.salt, commit: run.commitment, bankroll: START_BANKROLL };
    }

    if (body.kind !== "ranked") throw new ApiError(400, "Unknown run type.");
    const rules = sanitizeRules(body.rules);
    const quiz = body.quiz !== false;
    const id = randomUUID();
    const shoe = shuffledShoe(rules.decks);
    const salt = newSalt();
    const commit = await shoeCommitment(shoe, salt);
    await sql`DELETE FROM runs WHERE submitted_at IS NULL AND created_at < now() - interval '14 days'`;
    await sql`
      INSERT INTO runs (id, kind, player_id, rules, shoe, salt, commitment)
      VALUES (${id}, 'ranked', ${player.id}, ${JSON.stringify({ ...rules, quiz })}::jsonb, ${JSON.stringify(shoe)}::jsonb, ${salt}, ${commit})`;
    return { id, rules, quiz, shoe, salt, commit, bankroll: START_BANKROLL };
  });
}

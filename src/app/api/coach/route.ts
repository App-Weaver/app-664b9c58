import { readJson, respond, ApiError } from "@/lib/api";
import { runAppAi } from "@/lib/app-ai";
import { evAccuracy, pct } from "@/lib/bj/session";
import { ACTION_NAMES } from "@/lib/bj/strategy";
import { parseResult } from "@/lib/results";

const show = (n: number | null) => (n === null ? "none" : `${n.toFixed(1)}%`);

export async function POST(req: Request) {
  return respond(async () => {
    const body = await readJson(req, 60_000);
    const r = parseResult(body.result);
    if (!r) throw new ApiError(400, "That shoe could not be read.");
    const misses = Object.entries(r.spots)
      .filter(([, [seen, right]]) => right < seen)
      .sort((a, b) => b[1][0] - b[1][1] - (a[1][0] - a[1][1]))
      .slice(0, 12)
      .map(([spot, [seen, right]]) => `${spot}: ${seen - right} wrong of ${seen}`);
    const input = [
      `Blackjack shoe, ${r.decks} deck(s), ${r.hands} hands, net ${r.net} units.`,
      `Decisions correct: ${show(pct(r.correct, r.decisions))}. EV accuracy: ${show(evAccuracy(r))}.`,
      `Index plays correct: ${r.deviationsCorrect} of ${r.deviations}. Count checks correct: ${r.checksCorrect} of ${r.checks}.`,
      `Average decision time: ${(r.avgMs / 1000).toFixed(1)}s.`,
      r.worst
        ? `Costliest mistake: ${r.worst.spot} at true count ${r.worst.tc}, played ${ACTION_NAMES[r.worst.played]} instead of ${ACTION_NAMES[r.worst.best]}, cost ${r.worst.lost.toFixed(2)} units per unit bet.`
        : "No mistakes.",
      misses.length ? `Missed spots: ${misses.join("; ")}.` : "",
    ].join("\n");
    const result = await runAppAi({
      operation: "summarize",
      input,
      instructions:
        "Write 2 or 3 short plain sentences to the player as 'you'. Say what to practice next, using only the numbers given. Do not invent strategy advice or mention gambling for money.",
      maxOutputTokens: 160,
      idempotencyKey: `coach:${r.id}`.slice(0, 256),
    });
    return result.ok ? { ok: true, output: result.output } : { ok: false, code: result.code, message: result.message };
  });
}

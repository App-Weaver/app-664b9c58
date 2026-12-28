import type { ShoeResult } from "@/lib/bj/session";
import { INDEX_PLAYS } from "@/lib/bj/strategy";
import type { Felt } from "@/lib/prefs";

export const MASTERY = 3;

export function indexCounts(history: ShoeResult[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of history) for (const [id, n] of Object.entries(r.indexHits)) out[id] = (out[id] ?? 0) + n;
  return out;
}

export const masteredCount = (history: ShoeResult[]) => {
  const counts = indexCounts(history);
  return INDEX_PLAYS.filter((p) => (counts[p.id] ?? 0) >= MASTERY).length;
};

export const FELT_INFO: Record<Felt, { name: string; color: string; need?: { kind: "shoes" | "index"; target: number } }> = {
  pine: { name: "Pine", color: "#14553f" },
  harbor: { name: "Harbor", color: "#1c4d70" },
  claret: { name: "Claret", color: "#6d2136", need: { kind: "index", target: 3 } },
  slate: { name: "Slate", color: "#3b4349", need: { kind: "shoes", target: 5 } },
};

type Goal = { label: string; have: number; target: number };

export function feltUnlocked(felt: Felt, history: ShoeResult[]): boolean {
  const need = FELT_INFO[felt].need;
  if (!need) return true;
  return (need.kind === "shoes" ? history.length : masteredCount(history)) >= need.target;
}

/** The unfinished goal the player is proportionally nearest to. */
export function nextGoal(history: ShoeResult[]): Goal | null {
  const shoes = history.length;
  const mastered = masteredCount(history);
  const next = (steps: number[], have: number) => steps.find((n) => n > have);
  const goals: Goal[] = [];
  if (shoes < 5) goals.push({ label: "Slate felt: finish 5 shoes", have: shoes, target: 5 });
  else {
    const t = next([10, 25, 50, 100, 250, 500], shoes);
    if (t) goals.push({ label: `Finish ${t} shoes`, have: shoes, target: t });
  }
  if (mastered < 3) goals.push({ label: "Claret felt: master 3 index plays", have: mastered, target: 3 });
  else {
    const t = next([6, 12, 18, INDEX_PLAYS.length], mastered);
    if (t) goals.push({ label: `Master ${t} index plays`, have: mastered, target: t });
  }
  const counts = indexCounts(history);
  const close = INDEX_PLAYS.map((p) => ({ p, n: counts[p.id] ?? 0 }))
    .filter((x) => x.n > 0 && x.n < MASTERY)
    .sort((a, b) => b.n - a.n)[0];
  if (close) goals.push({ label: `Master ${close.p.spot}: get it right ${MASTERY} times`, have: close.n, target: MASTERY });
  return goals.sort((a, b) => b.have / b.target - a.have / a.target)[0] ?? null;
}

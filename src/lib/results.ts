import { ACTION_NAMES } from "@/lib/bj/strategy";
import type { Mode, Play, ShoeResult } from "@/lib/bj/session";

const MODES: Mode[] = ["practice", "drill", "ranked", "daily", "room"];
const SPOT = /^(Insurance|((Soft )?\d{1,2}|Pair of (aces|\d{1,2}s)) vs (A|\d{1,2}))$/;
const isPlay = (p: unknown): p is Play => typeof p === "string" && Object.hasOwn(ACTION_NAMES, p);

/** Rebuild a client-supplied result from known fields only, or null if it is not one. */
export function parseResult(input: unknown): ShoeResult | null {
  if (!input || typeof input !== "object") return null;
  const r = input as Record<string, unknown>;
  if (typeof r.id !== "string" || !/^[A-Za-z0-9:-]{8,80}$/.test(r.id) || !MODES.includes(r.mode as Mode)) return null;
  const num = (v: unknown, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : 0;
  };
  const count = (v: unknown) => Math.floor(num(v, 0, 2000));
  const spots: ShoeResult["spots"] = {};
  for (const [key, v] of Object.entries((r.spots ?? {}) as object).slice(0, 400)) {
    if (SPOT.test(key) && Array.isArray(v)) spots[key] = [count(v[0]), Math.min(count(v[0]), count(v[1]))];
  }
  const indexHits: ShoeResult["indexHits"] = {};
  for (const [key, v] of Object.entries((r.indexHits ?? {}) as object).slice(0, 40)) {
    if (/^[A-Za-z0-9]{3,8}$/.test(key)) indexHits[key] = count(v);
  }
  const w = r.worst as Record<string, unknown> | null | undefined;
  return {
    id: r.id,
    mode: r.mode as Mode,
    at: num(r.at, 1.6e12, Date.now() + 86_400_000),
    decks: r.decks === 1 || r.decks === 8 ? r.decks : 6,
    hands: count(r.hands),
    net: num(r.net, -1e6, 1e6),
    decisions: count(r.decisions),
    correct: count(r.correct),
    deviations: count(r.deviations),
    deviationsCorrect: count(r.deviationsCorrect),
    checks: count(r.checks),
    checksCorrect: count(r.checksCorrect),
    evLost: num(r.evLost, 0, 1e4),
    evRange: num(r.evRange, 0, 1e4),
    avgMs: num(r.avgMs, 0, 60_000),
    spots,
    indexHits,
    worst:
      w && typeof w.spot === "string" && SPOT.test(w.spot) && isPlay(w.played) && isPlay(w.best)
        ? { spot: w.spot, tc: num(w.tc, -60, 60), played: w.played, best: w.best, lost: num(w.lost, 0, 4) }
        : null,
  };
}

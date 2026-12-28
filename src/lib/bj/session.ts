import { cardValue, handTotal } from "./cards";
import {
  act,
  activeHand,
  deal,
  exactTrueCount,
  insure,
  legalActions,
  newSeat,
  newTable,
  openBetting,
  runningCount,
  trueCount,
  upcard,
  type Action,
  type Table,
} from "./engine";
import { actionEvs, insuranceEv, type EvMap } from "./ev";
import { MAX_BET, type Rules } from "./rules";
import { INDEX_PLAYS, advise, indexMet, indexTc, type IndexPlay } from "./strategy";

export type Mode = "practice" | "drill" | "ranked" | "daily" | "room";
export type Play = Action | "Y" | "N";

export type Decision = {
  round: number;
  cards: number[];
  up: number;
  tc: number;
  rc: number;
  played: Play;
  best: Play;
  base: Play;
  /** Index play covering this spot. */
  index?: string;
  /** The count changed the right answer. */
  deviation: boolean;
  evs: EvMap;
  /** Units lost per unit bet against the recommended play. */
  lost: number;
  /** Spread between the best and worst available play. */
  range: number;
  correct: boolean;
  ms: number;
  spot: string;
  why: string;
};

export type Quiz =
  | { kind: "rc" }
  | { kind: "tc" }
  | { kind: "index"; id: string; tc: number; cards: number[]; up: number; options: Play[] };

export type Check = { kind: Quiz["kind"]; answer: number | string; truth: number | string; correct: boolean; ms: number; index?: string };

export type Op =
  | { t: "b"; v: number }
  | { t: "a"; v: Action; ms: number }
  | { t: "i"; v: boolean; ms: number }
  | { t: "q"; v: number | string; ms: number };

export type Session = {
  id: string;
  mode: Exclude<Mode, "room">;
  table: Table;
  ops: Op[];
  log: Decision[];
  checks: Check[];
  pending: Quiz | null;
  start: number;
  /** Bankroll after each round, for the sparkline. */
  curve: number[];
  commit: string;
  salt: string;
  /** Server-side run this session will be submitted to. */
  runId?: string;
  dateKey?: string;
  /** Periodic count checks in scored modes. */
  quiz: boolean;
};

export type ShoeResult = {
  id: string;
  mode: Mode;
  at: number;
  decks: number;
  hands: number;
  net: number;
  decisions: number;
  correct: number;
  deviations: number;
  deviationsCorrect: number;
  checks: number;
  checksCorrect: number;
  evLost: number;
  evRange: number;
  avgMs: number;
  /** spot -> [seen, correct] */
  spots: Record<string, [number, number]>;
  /** index play id -> correct count */
  indexHits: Record<string, number>;
  worst: { spot: string; tc: number; played: Play; best: Play; lost: number } | null;
};

export const pct = (a: number, b: number) => (b ? (a / b) * 100 : null);
export const evAccuracy = (r: Pick<ShoeResult, "evLost" | "evRange">) =>
  r.evRange > 0 ? Math.max(0, (1 - r.evLost / r.evRange) * 100) : null;

export function spotName(cards: number[], up: number): string {
  const u = cardValue(up) === 1 ? "A" : String(cardValue(up));
  const a = cardValue(cards[0]);
  if (cards.length === 2 && a === cardValue(cards[1])) return `Pair of ${a === 1 ? "aces" : `${a}s`} vs ${u}`;
  const { total, soft } = handTotal(cards);
  return `${soft ? "Soft " : ""}${total} vs ${u}`;
}

const clampMs = (ms: number) => (Number.isFinite(ms) ? Math.min(60_000, Math.max(0, Math.round(ms))) : 0);

/** Grade a play against the table as it stands, before the play is applied. */
export function gradeAction(t: Table, played: Action, ms: number): Decision | null {
  const hand = activeHand(t);
  if (!hand) return null;
  const legal = legalActions(t);
  const rc = runningCount(t);
  const tc = trueCount(t);
  const up = upcard(t);
  const adv = advise(hand.cards, up, legal, t.rules, tc, rc);
  const evs = actionEvs(hand.cards, up, legal, t.rules, tc);
  const values = Object.values(evs);
  const correct = played === adv.action;
  const lost = correct ? 0 : Math.max(0, (evs[adv.action] ?? 0) - (evs[played] ?? 0));
  return {
    round: t.round,
    cards: [...hand.cards],
    up,
    tc,
    rc,
    played,
    best: adv.action,
    base: adv.base,
    index: adv.index?.id,
    deviation: adv.action !== adv.base,
    evs,
    lost,
    range: Math.max(lost, Math.max(...values) - Math.min(...values)),
    correct,
    ms: clampMs(ms),
    spot: spotName(hand.cards, up),
    why: adv.why,
  };
}

export function gradeInsurance(t: Table, seatIdx: number, take: boolean, ms: number): Decision {
  const tc = trueCount(t);
  const ev = insuranceEv(tc);
  const best: Play = tc >= 3 ? "Y" : "N";
  const played: Play = take ? "Y" : "N";
  const correct = best === played;
  return {
    round: t.round,
    cards: [...t.seats[seatIdx]!.hands[0].cards],
    up: upcard(t),
    tc,
    rc: runningCount(t),
    played,
    best,
    base: "N",
    index: "ins",
    deviation: best === "Y",
    evs: { Y: ev, N: 0 },
    lost: correct ? 0 : Math.abs(ev),
    range: Math.abs(ev),
    correct,
    ms: clampMs(ms),
    spot: "Insurance",
    why:
      best === "Y"
        ? "At true count +3 or higher more than a third of the unseen cards are tens, so the 2:1 side bet is profitable."
        : "Below true count +3 fewer than a third of the unseen cards are tens, so the 2:1 side bet loses money.",
  };
}

export function createSession(init: {
  id: string;
  mode: Session["mode"];
  rules: Rules;
  shoe: number[];
  salt: string;
  commit: string;
  bankroll: number;
  name?: string;
  runId?: string;
  dateKey?: string;
  quiz?: boolean;
}): Session {
  return {
    id: init.id,
    mode: init.mode,
    table: newTable(init.rules, init.shoe, [newSeat("me", init.name ?? "You", init.bankroll)]),
    ops: [],
    log: [],
    checks: [],
    pending: null,
    start: init.bankroll,
    curve: [init.bankroll],
    commit: init.commit,
    salt: init.salt,
    runId: init.runId,
    dateKey: init.dateKey,
    quiz: init.quiz !== false,
  };
}

export const isRanked = (m: Mode) => m === "ranked" || m === "daily";
export const isBroke = (s: Session) => s.table.phase === "settled" && s.table.seats[0]!.bankroll < 1;
export const isOver = (s: Session) => s.table.phase === "settled" && !s.pending && (s.table.last || isBroke(s));

const CARDS_FOR: Record<number, [number, number]> = { 16: [9, 5], 15: [9, 4], 14: [9, 3], 13: [9, 2], 12: [9, 1], 11: [5, 4], 10: [5, 3], 9: [5, 2] };

/** Build an index question whose count sits near the number that matters. */
export function indexQuiz(play: IndexPlay, rules: Rules, random: () => number): Quiz {
  const offset = [-2, -1, 0, 1][Math.floor(random() * 4)];
  let tc = indexTc(play, rules) + offset;
  if (play.id === "16v10" && tc === 0) tc = 1;
  const [a, b] = play.kind === "insurance" ? [9, 6] : play.kind === "pair" ? [9, 12] : CARDS_FOR[play.total];
  const options: Play[] =
    play.kind === "insurance"
      ? ["Y", "N"]
      : play.kind === "surrender"
        ? ["H", "S", "R"]
        : play.kind === "pair"
          ? ["H", "S", "D", "P"]
          : play.total >= 12
            ? ["H", "S"]
            : ["H", "S", "D"];
  return { kind: "index", id: play.id, tc, cards: [a, b + 13], up: play.up - 1 + 26, options };
}

export function quizTruth(s: Session, q: Quiz): number | string {
  if (q.kind === "rc") return runningCount(s.table);
  if (q.kind === "tc") return trueCount(s.table);
  const play = INDEX_PLAYS.find((p) => p.id === q.id)!;
  const above = indexMet(play, s.table.rules, q.tc, q.tc);
  if (above) return play.above;
  if (play.kind === "insurance") return "N";
  const legal = q.options as Action[];
  return advise(q.cards, q.up, legal, s.table.rules, q.tc, q.tc).action;
}

function nextQuiz(s: Session, random: () => number): Quiz | null {
  const { round, last } = s.table;
  if (s.mode === "drill") {
    if (round % 3 === 1) return { kind: "rc" };
    if (round % 3 === 2) return { kind: "tc" };
    return indexQuiz(INDEX_PLAYS[Math.floor(random() * INDEX_PLAYS.length)], s.table.rules, random);
  }
  if (isRanked(s.mode) && s.quiz && !last && round % 8 === 4) return { kind: round % 16 === 4 ? "rc" : "tc" };
  return null;
}

/** Apply one player input. Returns a new session, or null when the input is not legal here. */
export function applyOp(prev: Session, op: Op, random: () => number = Math.random): Session | null {
  // Shoe order never changes in place during a round except when recycled, so share it between copies.
  const { shoe, ...rest } = prev.table;
  const s: Session = {
    ...prev,
    table: { ...structuredClone(rest), shoe: rest.size - rest.pos < 24 ? [...shoe] : shoe },
    ops: [...prev.ops, op],
  };
  const t = s.table;
  const me = t.seats[0]!;

  if (op.t === "q") {
    if (!s.pending) return null;
    const truth = quizTruth(s, s.pending);
    const correct =
      s.pending.kind === "tc" ? Math.abs(Number(op.v) - exactTrueCount(t)) < 1 : String(op.v) === String(truth);
    s.checks = [
      ...s.checks,
      {
        kind: s.pending.kind,
        answer: op.v,
        truth,
        correct,
        ms: clampMs(op.ms),
        index: s.pending.kind === "index" ? s.pending.id : undefined,
      },
    ];
    s.pending = null;
    return s;
  }
  if (s.pending) return null;

  if (op.t === "b") {
    if (t.phase === "settled") {
      if (t.last) return null;
      openBetting(t);
    }
    if (t.phase !== "betting") return null;
    if (!Number.isInteger(op.v) || op.v < 1 || op.v > MAX_BET || op.v > me.bankroll) return null;
    me.bet = op.v;
    if (!deal(t)) return null;
  } else if (op.t === "a") {
    const d = gradeAction(t, op.v, op.ms);
    if (!d || !act(t, op.v)) return null;
    s.log = [...s.log, d];
  } else {
    if (t.phase !== "insurance") return null;
    const d = gradeInsurance(t, 0, op.v, op.ms);
    if (!insure(t, 0, op.v)) return null;
    s.log = [...s.log, d];
  }

  if (t.phase === "settled") {
    s.curve = [...s.curve, me.bankroll];
    s.pending = nextQuiz(s, random);
  }
  return s;
}

export function tally(log: Decision[], checks: Check[]) {
  const spots: Record<string, [number, number]> = {};
  const indexHits: Record<string, number> = {};
  let worst: ShoeResult["worst"] = null;
  let correct = 0;
  let deviations = 0;
  let deviationsCorrect = 0;
  let evLost = 0;
  let evRange = 0;
  let ms = 0;
  for (const d of log) {
    const spot = (spots[d.spot] ??= [0, 0]);
    spot[0]++;
    ms += d.ms;
    evLost += d.lost;
    evRange += d.range;
    if (d.deviation) deviations++;
    if (d.correct) {
      correct++;
      spot[1]++;
      if (d.deviation) deviationsCorrect++;
      if (d.index) indexHits[d.index] = (indexHits[d.index] ?? 0) + 1;
    } else if (!worst || d.lost > worst.lost) {
      worst = { spot: d.spot, tc: d.tc, played: d.played, best: d.best, lost: d.lost };
    }
  }
  for (const c of checks) if (c.index && c.correct) indexHits[c.index] = (indexHits[c.index] ?? 0) + 1;
  return {
    decisions: log.length,
    correct,
    deviations,
    deviationsCorrect,
    checks: checks.length,
    checksCorrect: checks.filter((c) => c.correct).length,
    evLost: Math.round(evLost * 1e4) / 1e4,
    evRange: Math.round(evRange * 1e4) / 1e4,
    avgMs: log.length ? Math.round(ms / log.length) : 0,
    spots,
    indexHits,
    worst,
  };
}

export function summarize(s: Session, at = Date.now()): ShoeResult {
  const me = s.table.seats[0]!;
  return {
    id: s.id,
    mode: s.mode,
    at,
    decks: s.table.rules.decks,
    hands: s.table.round,
    net: Math.round((me.bankroll - s.start) * 100) / 100,
    ...tally(s.log, s.checks),
  };
}

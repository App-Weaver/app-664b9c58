import { cardValue, handTotal } from "./cards";
import type { Action } from "./engine";
import type { Rules } from "./rules";

export type IndexPlay = {
  id: string;
  spot: string;
  kind: "insurance" | "hard" | "pair" | "surrender";
  total: number;
  up: number;
  /** Play used at or above the index. */
  above: Action | "Y";
  /** Play used below it. */
  below: Action | "N";
  tc: number;
  tcH17?: number;
  set: "I18" | "Fab 4";
};

/** Hi-Lo index numbers, ordered by value to the player. */
export const INDEX_PLAYS: IndexPlay[] = [
  { id: "ins", spot: "Insurance", kind: "insurance", total: 0, up: 1, above: "Y", below: "N", tc: 3, set: "I18" },
  { id: "16v10", spot: "16 vs 10", kind: "hard", total: 16, up: 10, above: "S", below: "H", tc: 0, set: "I18" },
  { id: "15v10", spot: "15 vs 10", kind: "hard", total: 15, up: 10, above: "S", below: "H", tc: 4, set: "I18" },
  { id: "TTv5", spot: "10,10 vs 5", kind: "pair", total: 10, up: 5, above: "P", below: "S", tc: 5, set: "I18" },
  { id: "TTv6", spot: "10,10 vs 6", kind: "pair", total: 10, up: 6, above: "P", below: "S", tc: 4, set: "I18" },
  { id: "10v10", spot: "10 vs 10", kind: "hard", total: 10, up: 10, above: "D", below: "H", tc: 4, set: "I18" },
  { id: "12v3", spot: "12 vs 3", kind: "hard", total: 12, up: 3, above: "S", below: "H", tc: 2, set: "I18" },
  { id: "12v2", spot: "12 vs 2", kind: "hard", total: 12, up: 2, above: "S", below: "H", tc: 3, set: "I18" },
  { id: "11vA", spot: "11 vs A", kind: "hard", total: 11, up: 1, above: "D", below: "H", tc: 1, set: "I18" },
  { id: "9v2", spot: "9 vs 2", kind: "hard", total: 9, up: 2, above: "D", below: "H", tc: 1, set: "I18" },
  { id: "10vA", spot: "10 vs A", kind: "hard", total: 10, up: 1, above: "D", below: "H", tc: 4, tcH17: 3, set: "I18" },
  { id: "9v7", spot: "9 vs 7", kind: "hard", total: 9, up: 7, above: "D", below: "H", tc: 3, set: "I18" },
  { id: "16v9", spot: "16 vs 9", kind: "hard", total: 16, up: 9, above: "S", below: "H", tc: 5, set: "I18" },
  { id: "13v2", spot: "13 vs 2", kind: "hard", total: 13, up: 2, above: "S", below: "H", tc: -1, set: "I18" },
  { id: "12v4", spot: "12 vs 4", kind: "hard", total: 12, up: 4, above: "S", below: "H", tc: 0, set: "I18" },
  { id: "12v5", spot: "12 vs 5", kind: "hard", total: 12, up: 5, above: "S", below: "H", tc: -2, set: "I18" },
  { id: "12v6", spot: "12 vs 6", kind: "hard", total: 12, up: 6, above: "S", below: "H", tc: -1, tcH17: -3, set: "I18" },
  { id: "13v3", spot: "13 vs 3", kind: "hard", total: 13, up: 3, above: "S", below: "H", tc: -2, set: "I18" },
  { id: "s14v10", spot: "Surrender 14 vs 10", kind: "surrender", total: 14, up: 10, above: "R", below: "H", tc: 3, set: "Fab 4" },
  { id: "s15v10", spot: "Surrender 15 vs 10", kind: "surrender", total: 15, up: 10, above: "R", below: "H", tc: 0, set: "Fab 4" },
  { id: "s15v9", spot: "Surrender 15 vs 9", kind: "surrender", total: 15, up: 9, above: "R", below: "H", tc: 2, set: "Fab 4" },
  { id: "s15vA", spot: "Surrender 15 vs A", kind: "surrender", total: 15, up: 1, above: "R", below: "H", tc: 1, tcH17: -1, set: "Fab 4" },
];

export const indexTc = (p: IndexPlay, rules: Rules) => (rules.h17 && p.tcH17 !== undefined ? p.tcH17 : p.tc);

export const ACTION_NAMES: Record<Action | "Y" | "N", string> = {
  H: "Hit",
  S: "Stand",
  D: "Double",
  P: "Split",
  R: "Surrender",
  Y: "Insure",
  N: "No insurance",
};

const within = (up: number, lo: number, hi: number) => up >= lo && up <= hi;
/** Upcard with the ace ranked above ten. */
const rank = (up: number) => (up === 1 ? 11 : up);

function shouldSurrender(total: number, soft: boolean, pair: number, u: number, r: Rules): boolean {
  if (soft) return false;
  const single = r.decks === 1;
  if (pair === 8) return r.h17 && u === 11 && !single;
  if (single && pair === 7) return u === 10 || (r.h17 && u === 11);
  if (total === 16) return u === 10 || u === 11 || (u === 9 && !single);
  if (total === 15) return u === 10 || (u === 11 && r.h17);
  return total === 17 && u === 11 && r.h17;
}

function shouldSplit(v: number, u: number, r: Rules): boolean {
  const single = r.decks === 1;
  switch (v) {
    case 1:
    case 8:
      return true;
    case 9:
      return within(u, 2, 6) || u === 8 || u === 9;
    case 7:
      return within(u, 2, single && r.das ? 8 : 7);
    case 6:
      if (r.das) return within(u, 2, single ? 7 : 6);
      return within(u, single ? 2 : 3, 6);
    case 4:
      return r.das && within(u, single ? 4 : 5, 6);
    case 3:
      return r.das ? within(u, 2, single ? 8 : 7) : within(u, 4, 7);
    case 2:
      return within(u, r.das ? 2 : single ? 3 : 4, 7);
    default:
      return false;
  }
}

function totalsPlay(total: number, soft: boolean, u: number, r: Rules, canDouble: boolean): Action {
  const single = r.decks === 1;
  const dbl = (yes: boolean, otherwise: Action): Action => (yes && canDouble ? "D" : otherwise);
  if (soft) {
    if (total >= 20) return "S";
    if (total === 19) return dbl(u === 6 && (r.h17 || single), "S");
    if (total === 18) {
      if (within(u, r.h17 && !single ? 2 : 3, 6)) return dbl(true, "S");
      if (u === 2 || u === 7 || u === 8) return "S";
      return u === 11 && single && !r.h17 ? "S" : "H";
    }
    if (total === 17) return dbl(within(u, single ? 2 : 3, 6), "H");
    if (total >= 15) return dbl(within(u, 4, 6), "H");
    return dbl(within(u, single ? 4 : 5, 6) && total >= 13, "H");
  }
  if (total >= 17) return "S";
  if (total >= 13) return u <= 6 ? "S" : "H";
  if (total === 12) return within(u, 4, 6) ? "S" : "H";
  if (total === 11) return dbl(u <= 10 || r.h17 || single, "H");
  if (total === 10) return dbl(u <= 9, "H");
  if (total === 9) return dbl(within(u, single ? 2 : 3, 6), "H");
  if (total === 8) return dbl(single && within(u, 5, 6), "H");
  return "H";
}

export type Advice = {
  action: Action;
  /** Play before the count is considered. */
  base: Action;
  /** The index play covering this spot, whether or not the count triggers it. */
  index?: IndexPlay;
  why: string;
};

export function basicPlay(cards: number[], up: number, legal: Action[], rules: Rules): Action {
  const u = rank(cardValue(up));
  const { total, soft } = handTotal(cards);
  const pair = cards.length === 2 && cardValue(cards[0]) === cardValue(cards[1]) ? cardValue(cards[0]) : 0;
  if (legal.includes("R") && shouldSurrender(total, soft, pair, u, rules)) return "R";
  if (legal.includes("P") && pair && shouldSplit(pair, u, rules)) return "P";
  if (!legal.includes("H")) return "S";
  return totalsPlay(total, soft, u, rules, legal.includes("D"));
}

/** The 16 vs 10 play flips as soon as the running count is positive, so it needs the unfloored count. */
export const indexMet = (p: IndexPlay, rules: Rules, tc: number, rc: number) =>
  p.id === "16v10" ? rc > 0 : tc >= indexTc(p, rules);

export function advise(cards: number[], up: number, legal: Action[], rules: Rules, tc: number, rc: number): Advice {
  const base = basicPlay(cards, up, legal, rules);
  const upV = cardValue(up);
  const { total, soft } = handTotal(cards);
  const pair = cards.length === 2 && cardValue(cards[0]) === cardValue(cards[1]) ? cardValue(cards[0]) : 0;
  const find = (kind: IndexPlay["kind"], t: number) =>
    INDEX_PLAYS.find((p) => p.kind === kind && p.total === t && p.up === upV);

  if (!soft && legal.includes("R") && pair !== 8) {
    const p = find("surrender", total);
    if (p) {
      if (indexMet(p, rules, tc, rc)) return finish("R", p);
      const rest = legal.filter((a) => a !== "R");
      const play = basicPlay(cards, up, rest, rules);
      return finish(play, p);
    }
    if (base === "R") return finish("R");
  }
  if (base === "R") return finish("R");
  if (pair === 10 && legal.includes("P")) {
    const p = find("pair", 10);
    if (p) return finish(indexMet(p, rules, tc, rc) ? "P" : "S", p);
  }
  if (base === "P") return finish("P");
  if (!soft && legal.includes("H")) {
    const p = find("hard", total);
    if (p) {
      if (indexMet(p, rules, tc, rc)) {
        if (p.above === "D" && !legal.includes("D")) return finish(base);
        return finish(p.above as Action, p);
      }
      // Below the index, only plays that basic strategy already leans on can flip back.
      if (p.above === "S" && base === "S") return finish("H", p);
      return finish(base, p);
    }
  }
  return finish(base);

  function finish(action: Action, index?: IndexPlay): Advice {
    return { action, base, index, why: rationale(action, base, total, soft, pair, upV, rules, index) };
  }
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`).replace("-", "−");

function rationale(
  a: Action,
  base: Action,
  total: number,
  soft: boolean,
  pair: number,
  up: number,
  rules: Rules,
  index?: IndexPlay,
): string {
  const upName = up === 1 ? "an ace" : up === 10 ? "a ten" : `a ${up}`;
  if (index && a !== base) {
    const n = signed(indexTc(index, rules));
    const at = index.id === "16v10" ? "Once the running count is positive," : `At true count ${n} or higher`;
    if (a === "H") return `The usual stand flips to a hit below true count ${n}. The shoe is short on tens, so you bust less and the dealer busts less.`;
    if (a === "S") return `${at} you stand. Extra tens make your hit more likely to bust and leave the dealer weaker.`;
    if (a === "D") return `${at} the extra tens and aces make one card on ${total} worth twice the bet.`;
    if (a === "P") return `${at}, two hands starting from ten against ${upName} earn more than a standing 20.`;
    if (a === "R") return `${at} the dealer's ${upName.replace(/^an? /, "")} is strong enough that half the bet is worth saving.`;
  }
  if (index && index.kind === "surrender" && a !== "R") {
    return `Surrender starts at true count ${signed(indexTc(index, rules))}. Below that, playing on loses less than half a bet.`;
  }
  switch (a) {
    case "R":
      return `${total} against ${upName} loses more than half a bet on average however you play it.`;
    case "P":
      if (pair === 1) return "Each ace starts a hand at 11, far better than a soft 12.";
      if (pair === 8) return "16 is the worst total in the game. Two hands from 8 lose less.";
      return `Two hands starting from ${pair} do better than playing ${total} against ${upName}.`;
    case "D":
      return `One card on ${soft ? "soft " : ""}${total} is a favorite against ${upName}, so put the second bet out.`;
    case "S":
      if (total >= 17 && !soft) return `Hitting ${total} busts too often to help.`;
      if (soft) return `Soft ${total} already beats what the dealer usually makes with ${upName}.`;
      return `The dealer busts often with ${upName}. Let them take the risk.`;
    default:
      if (soft) return `You cannot bust on the next card, and soft ${total} is behind against ${upName}.`;
      if (total <= 11) return `No card can bust you, and doubling is not worth it here.`;
      return `Standing on ${total} against ${upName} loses more often than drawing does.`;
  }
}

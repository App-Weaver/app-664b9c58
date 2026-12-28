import { HIDDEN, cardValue, handTotal, hiLo } from "./cards";
import type { Rules } from "./rules";

export type Action = "H" | "S" | "D" | "P" | "R";
export type Outcome = "win" | "lose" | "push" | "blackjack" | "bust" | "surrender";

export type Hand = {
  cards: number[];
  bet: number;
  fromSplit?: boolean;
  splitAces?: boolean;
  doubled?: boolean;
  surrendered?: boolean;
  done?: boolean;
  outcome?: Outcome;
  net?: number;
};

export type Seat = {
  pid: string;
  name: string;
  bankroll: number;
  /** Stake for the coming round. null = undecided, 0 = sitting out. */
  bet: number | null;
  lastBet: number;
  hands: Hand[];
  /** null while an insurance offer is open. */
  insured: boolean | null;
  insuranceNet?: number;
  roundNet?: number;
};

export type Phase = "betting" | "insurance" | "playing" | "settled";

export type Table = {
  rules: Rules;
  /** Full order on the authoritative side; dealt cards only when redacted for clients. */
  shoe: number[];
  size: number;
  pos: number;
  cutAt: number;
  roundStart: number;
  holeAt: number | null;
  phase: Phase;
  round: number;
  seats: (Seat | null)[];
  dealer: number[];
  turnSeat: number;
  turnHand: number;
  /** Set once the cut card is out: the current round is the last of the shoe. */
  last: boolean;
};

const cents = (n: number) => Math.round(n * 100) / 100;

export function newTable(rules: Rules, shoe: number[], seats: (Seat | null)[]): Table {
  return {
    rules,
    shoe,
    size: shoe.length,
    pos: 0,
    cutAt: Math.round((shoe.length * rules.penetration) / 100),
    roundStart: 0,
    holeAt: null,
    phase: "betting",
    round: 0,
    seats,
    dealer: [],
    turnSeat: -1,
    turnHand: 0,
    last: false,
  };
}

export function newSeat(pid: string, name: string, bankroll: number): Seat {
  return { pid, name, bankroll, bet: null, lastBet: 0, hands: [], insured: false };
}

export function runningCount(t: Table): number {
  let rc = 0;
  for (let i = 0; i < t.pos; i++) if (i !== t.holeAt) rc += hiLo(t.shoe[i]);
  return rc;
}

/** Undealt decks, rounded to the nearest half as a player would read the tray. */
export const decksLeft = (t: Table) => Math.max(0.5, Math.round((t.size - t.pos) / 26) / 2);
export const exactTrueCount = (t: Table) => runningCount(t) / decksLeft(t);
/** Floored, the convention the published index numbers assume. */
export const trueCount = (t: Table) => Math.floor(exactTrueCount(t));

/** If the shoe physically runs dry mid-hand, prior discards are mixed in a repeatable order and dealt on. */
function recycleDiscards(t: Table) {
  const discards = t.shoe.slice(0, t.roundStart);
  let seed = discards.reduce((a, c, i) => (Math.imul(a, 31) + c * (i + 1)) >>> 0, 7);
  for (let i = discards.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((seed / 0x100000000) * (i + 1));
    [discards[i], discards[j]] = [discards[j], discards[i]];
  }
  t.shoe.push(...discards);
}

function draw(t: Table): number {
  if (t.pos >= t.shoe.length) recycleDiscards(t);
  return t.shoe[t.pos++];
}

const isNatural = (h: Hand) => h.cards.length === 2 && !h.fromSplit && handTotal(h.cards).total === 21;

export const upcard = (t: Table) => t.dealer[0];
export const activeHand = (t: Table): Hand | null =>
  t.phase === "playing" ? (t.seats[t.turnSeat]?.hands[t.turnHand] ?? null) : null;

export function legalActions(t: Table): Action[] {
  const hand = activeHand(t);
  const seat = t.seats[t.turnSeat];
  if (!hand || !seat) return [];
  const out: Action[] = [];
  const two = hand.cards.length === 2;
  const funds = seat.bankroll >= hand.bet;
  const pair = two && cardValue(hand.cards[0]) === cardValue(hand.cards[1]);
  const aces = pair && cardValue(hand.cards[0]) === 1;
  if (!hand.splitAces) out.push("H");
  out.push("S");
  if (two && funds && !hand.splitAces && (!hand.fromSplit || t.rules.das)) out.push("D");
  if (pair && funds && seat.hands.length < 4 && (!aces || !hand.fromSplit || t.rules.resplitAces)) out.push("P");
  if (two && t.rules.surrender && !hand.fromSplit) out.push("R");
  return out;
}

/** Whether enough cards remain to start a round for this many players. */
const canStart = (t: Table, players: number) => players <= 1 || t.size - t.pos >= players * 3 + 3;

export function deal(t: Table): boolean {
  if (t.phase !== "betting") return false;
  const playing = t.seats.filter((s): s is Seat => Boolean(s && s.bet && s.bet > 0));
  if (!playing.length || t.last) return false;
  t.round++;
  t.roundStart = t.pos;
  t.dealer = [];
  t.holeAt = null;
  for (const s of t.seats) {
    if (!s) continue;
    s.hands = [];
    s.insured = false;
    s.insuranceNet = undefined;
    s.roundNet = undefined;
  }
  for (const s of playing) {
    const bet = s.bet!;
    s.bankroll = cents(s.bankroll - bet);
    s.lastBet = bet;
    s.hands = [{ cards: [], bet }];
  }
  for (const s of playing) s.hands[0].cards.push(draw(t));
  t.dealer.push(draw(t));
  for (const s of playing) s.hands[0].cards.push(draw(t));
  t.holeAt = t.pos;
  t.dealer.push(draw(t));

  if (cardValue(t.dealer[0]) === 1) {
    t.phase = "insurance";
    for (const s of playing) s.insured = s.bankroll >= s.hands[0].bet / 2 ? null : false;
    resolveInsurance(t);
  } else {
    peek(t);
  }
  return true;
}

export function insure(t: Table, seatIdx: number, take: boolean): boolean {
  const s = t.seats[seatIdx];
  if (t.phase !== "insurance" || !s || s.insured !== null) return false;
  s.insured = take;
  if (take) s.bankroll = cents(s.bankroll - s.hands[0].bet / 2);
  resolveInsurance(t);
  return true;
}

function resolveInsurance(t: Table) {
  if (t.seats.some((s) => s && s.hands.length && s.insured === null)) return;
  peek(t);
}

function peek(t: Table) {
  if (handTotal(t.dealer).total === 21) return settle(t);
  t.phase = "playing";
  t.turnSeat = 0;
  t.turnHand = 0;
  advance(t);
}

/** Move to the next hand that needs a decision, or finish the round. */
function advance(t: Table) {
  for (; t.turnSeat < t.seats.length; t.turnSeat++, t.turnHand = 0) {
    const s = t.seats[t.turnSeat];
    if (!s) continue;
    for (; t.turnHand < s.hands.length; t.turnHand++) {
      const h = s.hands[t.turnHand];
      if (h.done) continue;
      if (h.cards.length === 1) h.cards.push(draw(t));
      const stuckAces = h.splitAces && !legalActions(t).includes("P");
      if (handTotal(h.cards).total >= 21 || stuckAces) h.done = true;
      else return;
    }
  }
  playDealer(t);
}

export function act(t: Table, a: Action): boolean {
  const hand = activeHand(t);
  if (!hand || !legalActions(t).includes(a)) return false;
  const seat = t.seats[t.turnSeat]!;
  if (a === "H") {
    hand.cards.push(draw(t));
  } else if (a === "S") {
    hand.done = true;
  } else if (a === "D") {
    seat.bankroll = cents(seat.bankroll - hand.bet);
    hand.bet *= 2;
    hand.doubled = true;
    hand.cards.push(draw(t));
    hand.done = true;
  } else if (a === "R") {
    hand.surrendered = true;
    hand.done = true;
  } else {
    seat.bankroll = cents(seat.bankroll - hand.bet);
    const [first, second] = hand.cards;
    const splitAces = cardValue(first) === 1;
    const made: Hand[] = [first, second].map((c) => ({ cards: [c], bet: hand.bet, fromSplit: true, splitAces }));
    seat.hands.splice(t.turnHand, 1, ...made);
  }
  advance(t);
  return true;
}

function playDealer(t: Table) {
  const contested = t.seats.some((s) =>
    s?.hands.some((h) => !h.surrendered && handTotal(h.cards).total <= 21 && !isNatural(h)),
  );
  if (contested) {
    for (;;) {
      const { total, soft } = handTotal(t.dealer);
      if (total > 17 || (total === 17 && !(soft && t.rules.h17))) break;
      t.dealer.push(draw(t));
    }
  }
  settle(t);
}

function settle(t: Table) {
  t.holeAt = null;
  const dealer = handTotal(t.dealer).total;
  const dealerNatural = t.dealer.length === 2 && dealer === 21;
  const bjPays = t.rules.payout === "3:2" ? 1.5 : 1.2;
  for (const s of t.seats) {
    if (!s || !s.hands.length) continue;
    let net = 0;
    for (const h of s.hands) {
      const total = handTotal(h.cards).total;
      const natural = isNatural(h);
      if (h.surrendered) h.outcome = "surrender";
      else if (total > 21) h.outcome = "bust";
      else if (natural && !dealerNatural) h.outcome = "blackjack";
      else if (dealerNatural && !natural) h.outcome = "lose";
      else if (dealer > 21 || total > dealer) h.outcome = "win";
      else h.outcome = total === dealer ? "push" : "lose";
      const factor = { win: 1, lose: -1, push: 0, blackjack: bjPays, bust: -1, surrender: -0.5 }[h.outcome];
      h.net = cents(h.bet * factor);
      h.done = true;
      s.bankroll = cents(s.bankroll + h.bet + h.net);
      net += h.net;
    }
    if (s.insured) {
      const stake = s.hands[0].bet / 2;
      s.insuranceNet = dealerNatural ? stake * 2 : -stake;
      s.bankroll = cents(s.bankroll + stake + s.insuranceNet);
      net += s.insuranceNet;
    }
    s.roundNet = cents(net);
  }
  t.phase = "settled";
  t.turnSeat = -1;
  if (t.pos >= t.cutAt || !canStart(t, t.seats.filter((s) => s?.hands.length).length)) t.last = true;
}

/** Return to betting, keeping the finished cards on the felt until the next deal. */
export function openBetting(t: Table) {
  t.phase = "betting";
  for (const s of t.seats) if (s) s.bet = null;
}

/** What a client may see: dealt cards only, hole card masked. */
export function redact(t: Table): Table {
  const shoe = t.shoe.slice(0, t.pos);
  if (t.holeAt !== null) shoe[t.holeAt] = HIDDEN;
  return { ...t, shoe, dealer: t.holeAt !== null ? [t.dealer[0], HIDDEN] : t.dealer };
}

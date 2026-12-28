import { cleanName, cleanText } from "./names";
import {
  act,
  deal,
  insure,
  newSeat,
  newTable,
  openBetting,
  redact,
  type Action,
  type Table,
} from "./engine";
import { DEFAULT_RULES, MAX_BET, sanitizeRules, type Rules } from "./rules";
import { gradeAction, gradeInsurance, tally, type Decision, type ShoeResult } from "./session";

export const SEATS = 5;
const SETTLE_MS = 4500;
const BET_MS = 20_000;
const HOST_GRACE_MS = 60_000;

export type HintPolicy = "off" | "choice" | "on";
export type RoomSettings = { rules: Rules; timer: number; hints: HintPolicy; bankroll: number };
export type Member = { pid: string; name: string; seat: number | null; ready: boolean; online: boolean; seenAt: number };
export type ChatLine = { id: number; pid: string; name: string; text: string; at: number; quick?: boolean };
export type Standing = {
  pid: string;
  name: string;
  net: number;
  hands: number;
  evLost: number;
  evRange: number;
  decisions: number;
  correct: number;
};

export type Room = {
  code: string;
  host: string;
  locked: boolean;
  status: "lobby" | "live" | "over";
  settings: RoomSettings;
  members: Member[];
  banned: string[];
  table: Table | null;
  /** When the current phase resolves itself, epoch ms. */
  deadline: number | null;
  chat: ChatLine[];
  chatId: number;
  logs: Record<string, Decision[]>;
  standings: Standing[];
  shoeNo: number;
  commit: string;
  salt: string;
  turnAt: number;
};

/** What one player receives. The undealt shoe and other players' logs never leave the server. */
export type RoomView = Omit<Room, "logs" | "banned" | "salt"> & {
  you: string;
  log: Decision[];
  result: ShoeResult | null;
  reveal: { salt: string; shoe: number[] } | null;
  now: number;
  version: number;
};

export type NewShoe = { shoe: number[]; salt: string; commit: string };

export type RoomAction =
  | { type: "join"; name: string; spectate?: boolean }
  | { type: "leave" }
  | { type: "rename"; name: string }
  | { type: "seat"; seat: number | null }
  | { type: "ready"; ready: boolean }
  | { type: "settings"; settings: Partial<RoomSettings> }
  | { type: "start" }
  | { type: "bet"; bet: number }
  | { type: "act"; action: Action; hand: number; cards: number; ms: number }
  | { type: "insure"; take: boolean; ms: number }
  | { type: "chat"; text: string; quick?: boolean }
  | { type: "kick"; pid: string }
  | { type: "host"; pid: string }
  | { type: "lock"; locked: boolean }
  | { type: "rebuy" };

export class RoomError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export const DEFAULT_ROOM: RoomSettings = { rules: DEFAULT_RULES, timer: 20, hints: "choice", bankroll: 500 };

export function sanitizeSettings(input: Partial<RoomSettings> | undefined, base: RoomSettings = DEFAULT_ROOM): RoomSettings {
  const s = { ...base, ...(input ?? {}) };
  const timer = Math.round(Number(s.timer));
  const bankroll = Math.round(Number(s.bankroll));
  return {
    rules: sanitizeRules(s.rules),
    timer: timer === 0 ? 0 : Number.isFinite(timer) ? Math.min(45, Math.max(10, timer)) : 20,
    hints: s.hints === "off" || s.hints === "on" ? s.hints : "choice",
    bankroll: Number.isFinite(bankroll) ? Math.min(10_000, Math.max(50, bankroll)) : 500,
  };
}

export function createRoom(code: string, host: string, name: string, settings: RoomSettings, now: number): Room {
  return {
    code,
    host,
    locked: false,
    status: "lobby",
    settings,
    members: [{ pid: host, name, seat: 0, ready: true, online: true, seenAt: now }],
    banned: [],
    table: null,
    deadline: null,
    chat: [],
    chatId: 0,
    logs: {},
    standings: [],
    shoeNo: 0,
    commit: "",
    salt: "",
    turnAt: now,
  };
}

const member = (r: Room, pid: string) => r.members.find((m) => m.pid === pid);
const freeSeat = (r: Room) => {
  for (let i = 0; i < SEATS; i++) {
    if (!r.members.some((m) => m.seat === i) && !r.table?.seats[i]) return i;
  }
  return null;
};

function standing(r: Room, pid: string, name: string): Standing {
  let s = r.standings.find((x) => x.pid === pid);
  if (!s) {
    s = { pid, name, net: 0, hands: 0, evLost: 0, evRange: 0, decisions: 0, correct: 0 };
    r.standings.push(s);
  }
  s.name = name;
  return s;
}

/** Between rounds the felt matches the roster: late joiners sit in, leavers clear out. */
function syncSeats(r: Room) {
  const t = r.table;
  if (!t || (t.phase !== "betting" && t.phase !== "settled")) return;
  const next = Array.from({ length: SEATS }, (_, i) => {
    const m = r.members.find((x) => x.seat === i);
    if (!m) return null;
    const existing = t.seats.find((s) => s?.pid === m.pid);
    if (existing) return { ...existing, name: m.name };
    return { ...newSeat(m.pid, m.name, r.settings.bankroll), bet: null };
  });
  t.seats = next;
}

function beginBetting(r: Room, now: number) {
  openBetting(r.table!);
  syncSeats(r);
  r.deadline = r.settings.timer ? now + BET_MS : null;
}

function startShoe(r: Room, fresh: NewShoe, now: number) {
  const banks = new Map(r.table?.seats.flatMap((s) => (s ? [[s.pid, s.bankroll] as const] : [])));
  const seats = Array.from({ length: SEATS }, (_, i) => {
    const m = r.members.find((x) => x.seat === i);
    if (!m) return null;
    const bank = banks.get(m.pid);
    return newSeat(m.pid, m.name, bank !== undefined && bank >= 1 ? bank : r.settings.bankroll);
  });
  r.table = newTable(r.settings.rules, fresh.shoe, seats);
  r.salt = fresh.salt;
  r.commit = fresh.commit;
  r.shoeNo++;
  r.status = "live";
  r.logs = {};
  r.standings = [];
  beginBetting(r, now);
}

/** Record results and set the next deadline after anything that may have moved the table on. */
function afterMove(r: Room, before: { phase: string; turn: string; round: number }, now: number) {
  const t = r.table!;
  const turn = `${t.turnSeat}:${t.turnHand}`;
  if (t.phase === "settled" && (before.phase !== "settled" || before.round !== t.round)) {
    for (const s of t.seats) {
      if (!s?.hands.length) continue;
      const st = standing(r, s.pid, s.name);
      st.net = Math.round((st.net + (s.roundNet ?? 0)) * 100) / 100;
      st.hands++;
    }
    r.deadline = now + SETTLE_MS;
  } else if (t.phase !== before.phase || turn !== before.turn) {
    r.deadline = r.settings.timer ? now + r.settings.timer * 1000 : null;
    r.turnAt = now;
  }
}

function move(r: Room, now: number, fn: (t: Table) => boolean): boolean {
  const t = r.table!;
  const before = { phase: t.phase, turn: `${t.turnSeat}:${t.turnHand}`, round: t.round };
  if (!fn(t)) return false;
  afterMove(r, before, now);
  return true;
}

const isPresent = (r: Room, pid: string) => member(r, pid)?.online === true;

/** Advance everything that no longer needs a person. Returns true when the room changed. */
export function tick(r: Room, now: number): boolean {
  let changed = false;
  const host = member(r, r.host);
  if (!host || (!host.online && now - host.seenAt > HOST_GRACE_MS)) {
    const heir = r.members.find((m) => m.online && m.seat !== null) ?? r.members.find((m) => m.online);
    if (heir && heir.pid !== r.host) {
      r.host = heir.pid;
      changed = true;
    }
  }
  if (r.status !== "live" || !r.table) return changed;

  for (let guard = 0; guard < 64; guard++) {
    const t = r.table;
    const expired = r.deadline !== null && now >= r.deadline;
    if (t.phase === "betting") {
      const waiting = t.seats.filter((s) => s && s.bet === null && s.bankroll >= 1 && isPresent(r, s.pid));
      const staked = t.seats.some((s) => s && s.bet);
      if (!staked) {
        if (expired) {
          // Nobody is betting. Pause the clock until someone does.
          r.deadline = null;
          changed = true;
        }
        return changed;
      }
      if (waiting.length && !expired) {
        if (r.deadline === null && r.settings.timer) {
          r.deadline = now + BET_MS;
          changed = true;
        }
        return changed;
      }
      if (!move(r, now, deal)) {
        // Too few cards left for this many players.
        r.status = "over";
        r.deadline = null;
        return true;
      }
      changed = true;
    } else if (t.phase === "insurance") {
      const i = t.seats.findIndex((s) => s?.hands.length && s.insured === null && (expired || !isPresent(r, s.pid)));
      if (i < 0) return changed;
      move(r, now, (x) => insure(x, i, false));
      changed = true;
    } else if (t.phase === "playing") {
      const s = t.seats[t.turnSeat]!;
      if (!expired && isPresent(r, s.pid)) return changed;
      move(r, now, (x) => act(x, "S"));
      changed = true;
    } else {
      if (!expired) return changed;
      changed = true;
      r.deadline = null;
      if (t.last) {
        r.status = "over";
        return true;
      }
      beginBetting(r, now);
    }
  }
  return changed;
}

const noShoe = () => {
  throw new RoomError("A new shoe is needed.", 500);
};

export function applyRoomAction(r: Room, pid: string, a: RoomAction, now: number, fresh: () => NewShoe = noShoe): void {
  tick(r, now);
  if (a.type === "join") return join(r, pid, a, now);
  const me = member(r, pid);
  if (!me) throw new RoomError("You are not in this room.", 403);
  me.online = true;
  me.seenAt = now;
  const t = r.table;
  const live = r.status === "live" && t;
  const mySeat = t ? t.seats.findIndex((s) => s?.pid === pid) : -1;
  const inHand = Boolean(live && (t.phase === "playing" || t.phase === "insurance") && mySeat >= 0 && t.seats[mySeat]!.hands.length);
  const hostOnly = () => {
    if (r.host !== pid) throw new RoomError("Only the host can do that.", 403);
  };

  switch (a.type) {
    case "leave":
      remove(r, pid, now);
      break;
    case "rename": {
      const name = cleanName(a.name);
      if (!name) throw new RoomError("Enter a display name.");
      me.name = name;
      for (const s of t?.seats ?? []) if (s?.pid === pid) s.name = name;
      for (const s of r.standings) if (s.pid === pid) s.name = name;
      break;
    }
    case "seat": {
      if (inHand) throw new RoomError("Finish this hand first.");
      const seat = a.seat;
      if (seat !== null) {
        if (!Number.isInteger(seat) || seat < 0 || seat >= SEATS) throw new RoomError("That seat does not exist.");
        const taken = r.members.some((m) => m.seat === seat && m.pid !== pid) || (t?.seats[seat] && t.seats[seat]!.pid !== pid);
        if (taken) throw new RoomError("That seat is taken.");
      }
      me.seat = seat;
      me.ready = pid === r.host;
      if (t?.phase === "betting") syncSeats(r);
      break;
    }
    case "ready":
      me.ready = a.ready === true;
      break;
    case "settings":
      hostOnly();
      if (r.status === "live") throw new RoomError("Rules are locked while a shoe is live.");
      r.settings = sanitizeSettings(a.settings, r.settings);
      break;
    case "start":
      hostOnly();
      if (live && t.phase !== "betting" && t.phase !== "settled") throw new RoomError("Wait for the round to finish.");
      if (live && t.seats.some((s) => s?.bet)) throw new RoomError("Bets are already down. Start a fresh shoe after this round.");
      if (!r.members.some((m) => m.seat !== null)) throw new RoomError("Someone needs to take a seat first.");
      startShoe(r, fresh(), now);
      break;
    case "bet": {
      if (!live || t.phase !== "betting" || mySeat < 0) throw new RoomError("Betting is closed.");
      const seat = t.seats[mySeat]!;
      if (!Number.isInteger(a.bet) || a.bet < 0 || a.bet > MAX_BET || a.bet > seat.bankroll) {
        throw new RoomError("That bet is more than you can place.");
      }
      seat.bet = a.bet;
      break;
    }
    case "act": {
      if (!live || t.phase !== "playing" || t.turnSeat !== mySeat) throw new RoomError("It is not your turn.");
      const hand = t.seats[mySeat]!.hands[t.turnHand];
      // Guards against a double tap or retry landing on the next decision.
      if (a.hand !== t.turnHand || a.cards !== hand.cards.length) return;
      const d = gradeAction(t, a.action, a.ms);
      if (!d || !move(r, now, (x) => act(x, a.action))) throw new RoomError("That play is not available.");
      record(r, pid, me.name, d);
      break;
    }
    case "insure": {
      if (!live || t.phase !== "insurance" || mySeat < 0 || t.seats[mySeat]!.insured !== null) {
        throw new RoomError("Insurance is closed.");
      }
      const d = gradeInsurance(t, mySeat, a.take === true, a.ms);
      move(r, now, (x) => insure(x, mySeat, a.take === true));
      record(r, pid, me.name, d);
      break;
    }
    case "chat": {
      const text = cleanText(a.text, 140);
      if (!text) throw new RoomError("Type a message first.");
      const mine = r.chat.filter((c) => c.pid === pid && now - c.at < 5000);
      if (mine.length >= 4) throw new RoomError("Slow down a moment.", 429);
      r.chat = [...r.chat, { id: ++r.chatId, pid, name: me.name, text, at: now, quick: a.quick === true }].slice(-40);
      break;
    }
    case "kick":
      hostOnly();
      if (a.pid === pid) throw new RoomError("Hand the room to someone else before leaving.");
      if (!member(r, a.pid)) return;
      r.banned = [...r.banned, a.pid].slice(-50);
      remove(r, a.pid, now);
      break;
    case "host":
      hostOnly();
      if (!member(r, a.pid)) throw new RoomError("That player has left.");
      r.host = a.pid;
      break;
    case "lock":
      hostOnly();
      r.locked = a.locked === true;
      break;
    case "rebuy": {
      const seat = mySeat >= 0 ? t!.seats[mySeat]! : null;
      if (!seat || inHand || seat.bankroll >= 1) throw new RoomError("You still have chips.");
      seat.bankroll = r.settings.bankroll;
      break;
    }
    default:
      throw new RoomError("Unknown action.");
  }
  tick(r, now);
}

function record(r: Room, pid: string, name: string, d: Decision) {
  const st = standing(r, pid, name);
  st.decisions++;
  if (d.correct) st.correct++;
  st.evLost += d.lost;
  st.evRange += d.range;
  (r.logs[pid] ??= []).push(d);
}

function join(r: Room, pid: string, a: { name: string; spectate?: boolean }, now: number) {
  if (r.banned.includes(pid)) throw new RoomError("The host removed you from this room.", 403);
  const existing = member(r, pid);
  if (existing) {
    existing.online = true;
    existing.seenAt = now;
    return;
  }
  if (r.locked) throw new RoomError("This room is locked. Ask the host to unlock it.", 403);
  if (r.members.length >= 20) throw new RoomError("This room is full.", 409);
  const name = cleanName(a.name);
  if (!name) throw new RoomError("Enter a display name.");
  r.members.push({ pid, name, seat: a.spectate ? null : freeSeat(r), ready: false, online: true, seenAt: now });
  syncSeatsIfOpen(r);
}

function syncSeatsIfOpen(r: Room) {
  if (r.status === "live" && r.table?.phase === "betting") syncSeats(r);
}

function remove(r: Room, pid: string, now: number) {
  r.members = r.members.filter((m) => m.pid !== pid);
  if (r.host === pid) {
    const heir = r.members.find((m) => m.online && m.seat !== null) ?? r.members[0];
    if (heir) r.host = heir.pid;
  }
  syncSeatsIfOpen(r);
  tick(r, now);
}

/** Next moment the room needs a tick without anyone acting. */
export const nextWake = (r: Room) => r.deadline;

export function viewRoom(r: Room, pid: string, now: number, version: number): RoomView {
  const { logs, banned, salt, table, ...rest } = r;
  void banned;
  const log = logs[pid] ?? [];
  const st = r.standings.find((s) => s.pid === pid);
  const over = r.status === "over" && table;
  return {
    ...rest,
    table: table ? redact(table) : null,
    you: pid,
    log: log.slice(-60),
    result:
      over && st
        ? {
            id: `${r.code}-${r.commit.slice(0, 16)}-${pid.slice(0, 8)}`,
            mode: "room",
            at: now,
            decks: table.rules.decks,
            hands: st.hands,
            net: st.net,
            ...tally(log, []),
          }
        : null,
    reveal: over ? { salt, shoe: table.shoe.slice(0, table.size) } : null,
    now,
    version,
  };
}

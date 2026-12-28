import assert from "node:assert/strict";
import { test } from "node:test";
import { shuffledShoe } from "./cards";
import { DEFAULT_RULES } from "./rules";
import { applyRoomAction, createRoom, DEFAULT_ROOM, sanitizeSettings, tick, viewRoom, type NewShoe, type Room } from "./room";

const fresh = (decks = 6) => (): NewShoe => ({ shoe: shuffledShoe(decks), salt: "salt", commit: "commit-commit-commit" });

function table(players: number, settings = DEFAULT_ROOM, now = 0): Room {
  const r = createRoom("ABCDEF", "p0", "P0", settings, now);
  for (let i = 1; i < players; i++) applyRoomAction(r, `p${i}`, { type: "join", name: `P${i}` }, now);
  return r;
}

test("five seats, then spectators; locks and kicks hold", () => {
  const r = table(6);
  assert.deepEqual(r.members.map((m) => m.seat), [0, 1, 2, 3, 4, null]);
  applyRoomAction(r, "p0", { type: "lock", locked: true }, 1);
  assert.throws(() => applyRoomAction(r, "p9", { type: "join", name: "X" }, 1), /locked/);
  applyRoomAction(r, "p0", { type: "lock", locked: false }, 1);
  applyRoomAction(r, "p0", { type: "kick", pid: "p2" }, 1);
  assert.throws(() => applyRoomAction(r, "p2", { type: "join", name: "P2" }, 1), /removed/);
  assert.throws(() => applyRoomAction(r, "p1", { type: "kick", pid: "p0" }, 1), /host/);
});

test("rounds advance by timers alone once someone has bet", () => {
  const r = table(3);
  let now = 0;
  applyRoomAction(r, "p0", { type: "start" }, now, fresh());
  applyRoomAction(r, "p0", { type: "bet", bet: 10 }, now);
  assert.equal(r.table!.phase, "betting");
  now += 20_001;
  tick(r, now);
  assert.notEqual(r.table!.phase, "betting");
  assert.equal(r.table!.seats[1]!.hands.length, 0, "late bettors sit out");
  for (let i = 0; i < 6 && r.table!.phase !== "betting"; i++) tick(r, (now += 20_001));
  assert.equal(r.table!.phase, "betting");
  assert.equal(r.standings.find((s) => s.pid === "p0")!.hands, 1);
  const before = JSON.stringify(r);
  tick(r, (now += 20_001));
  tick(r, (now += 60_000));
  assert.equal(r.deadline, null, "idle table pauses");
  assert.equal(before === JSON.stringify(r), false);
});

test("views hide the hole card and undealt shoe until the shoe is over", () => {
  const r = table(2);
  applyRoomAction(r, "p0", { type: "start" }, 0, fresh());
  applyRoomAction(r, "p0", { type: "bet", bet: 10 }, 0);
  applyRoomAction(r, "p1", { type: "bet", bet: 5 }, 0);
  const v = viewRoom(r, "p1", 0, 1);
  assert.equal(v.table!.shoe.length, r.table!.pos);
  assert.equal(v.reveal, null);
  assert.ok(!JSON.stringify(v).includes('"salt"'));
  if (r.table!.holeAt !== null) assert.equal(v.table!.dealer[1], -1);
});

test("disconnected and removed players never stall the table", () => {
  for (let i = 0; i < 40; i++) {
    const r = table(3, sanitizeSettings({ timer: 0 }));
    applyRoomAction(r, "p0", { type: "start" }, 0, fresh());
    for (const p of ["p0", "p1", "p2"]) applyRoomAction(r, p, { type: "bet", bet: 10 }, 0);
    r.members.find((m) => m.pid === "p0")!.online = false;
    tick(r, 1);
    if (r.members.find((m) => m.pid === "p1")) applyRoomAction(r, "p1", { type: "leave" }, 2);
    r.members.find((m) => m.pid === "p2")!.online = false;
    tick(r, 3);
    assert.equal(r.table!.phase, "settled");
  }
});

test("full tables finish shoes of every size with balanced standings", () => {
  for (const decks of [1, 6, 8] as const) {
    const settings = sanitizeSettings({ rules: { ...DEFAULT_RULES, decks, penetration: 85, resplitAces: true }, bankroll: 10_000 });
    const r = table(5, settings);
    let now = 0;
    applyRoomAction(r, "p0", { type: "start" }, now, fresh(decks));
    for (let i = 0; i < 6000 && r.status === "live"; i++) {
      now += 10;
      const t = r.table!;
      if (t.phase === "betting") {
        for (const s of t.seats) if (r.table!.phase === "betting" && s) applyRoomAction(r, s.pid, { type: "bet", bet: 10 }, now);
      } else if (t.phase === "insurance") {
        for (const s of t.seats) if (r.table!.phase === "insurance" && s?.insured === null) applyRoomAction(r, s.pid, { type: "insure", take: i % 2 === 0, ms: 5 }, now);
      } else if (t.phase === "playing") {
        const s = t.seats[t.turnSeat]!;
        const h = s.hands[t.turnHand];
        const options = ["P", "H", "S"] as const;
        const action = h.cards.length === 2 && h.cards[0] % 13 === h.cards[1] % 13 && s.hands.length < 4 && !h.splitAces ? options[0] : h.splitAces ? "S" : options[1 + (i % 2)];
        applyRoomAction(r, s.pid, { type: "act", action, hand: t.turnHand, cards: h.cards.length, ms: 5 }, now);
      } else {
        now += 5000;
        tick(r, now);
      }
    }
    assert.equal(r.status, "over");
    for (const s of r.table!.seats) assert.equal(s!.bankroll - 10_000, r.standings.find((x) => x.pid === s!.pid)!.net);
    assert.equal(viewRoom(r, "p0", now, 1).reveal!.shoe.length, decks * 52);
  }
});

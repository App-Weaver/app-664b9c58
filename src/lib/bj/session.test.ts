import assert from "node:assert/strict";
import { test } from "node:test";
import { shoeCommitment, shuffledShoe } from "./cards";
import { act, deal, legalActions, newSeat, newTable, redact, runningCount, trueCount, type Table } from "./engine";
import { DEFAULT_RULES, sanitizeRules, type Rules } from "./rules";
import { applyOp, createSession, gradeAction, isOver, quizTruth, summarize, type Op, type Session } from "./session";
import { advise, indexTc, INDEX_PLAYS } from "./strategy";

/** Ranks as printed; suits cycle. Padded with sevens. */
function stacked(cards: string, rules: Partial<Rules> = {}): Table {
  const names = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K"];
  const shoe = cards.split(" ").map((c, i) => names.indexOf(c) + 13 * (i % 4));
  while (shoe.length < 312) shoe.push(6);
  const t = newTable({ ...DEFAULT_RULES, ...rules }, shoe, [newSeat("a", "A", 500)]);
  t.seats[0]!.bet = 10;
  return t;
}

test("natural pays 3:2 and 6:5", () => {
  for (const [payout, net] of [["3:2", 15], ["6:5", 12]] as const) {
    const t = stacked("A 9 K 9", { payout });
    deal(t);
    assert.equal(t.phase, "settled");
    assert.equal(t.seats[0]!.roundNet, net);
    assert.equal(t.seats[0]!.bankroll, 500 + net);
    assert.equal(t.dealer.length, 2, "dealer does not draw against a lone natural");
  }
});

test("dealer soft 17 follows the rule", () => {
  // Player T T, dealer 6 A then a 5.
  const s17 = stacked("T 6 T A 5");
  deal(s17);
  act(s17, "S");
  assert.equal(s17.dealer.length, 2);
  const h17 = stacked("T 6 T A 5", { h17: true });
  deal(h17);
  act(h17, "S");
  assert.ok(h17.dealer.length > 2);
});

test("splits to four hands, DAS and split-ace limits", () => {
  const t = stacked("8 6 8 T 8 8 3 T T T T");
  deal(t);
  act(t, "P");
  act(t, "P");
  act(t, "P");
  assert.equal(t.seats[0]!.hands.length, 4);
  assert.ok(!legalActions(t).includes("P"));
  assert.ok(legalActions(t).includes("D"));

  const nodas = stacked("8 6 8 T 3 T", { das: false });
  deal(nodas);
  act(nodas, "P");
  assert.ok(!legalActions(nodas).includes("D"));

  const aces = stacked("A 6 A T A 5 9");
  deal(aces);
  act(aces, "P");
  assert.equal(aces.phase, "settled", "one card per split ace without RSA");
  const rsa = stacked("A 6 A T A 5 9 9", { resplitAces: true });
  deal(rsa);
  act(rsa, "P");
  assert.deepEqual(legalActions(rsa), ["S", "P"]);
});

test("surrender returns half; insurance pays 2:1", () => {
  const t = stacked("T T 6 7");
  deal(t);
  act(t, "R");
  assert.equal(t.seats[0]!.bankroll, 495);

  const s = session(stacked("T A 9 K").shoe);
  const dealt = applyOp(s, { t: "b", v: 10 })!;
  assert.equal(dealt.table.phase, "insurance");
  const done = applyOp(dealt, { t: "i", v: true, ms: 100 })!;
  assert.equal(done.table.seats[0]!.roundNet, 0);
  assert.equal(done.log[0].best, "N");
});

test("hole card stays out of the count and out of the redacted table", () => {
  const t = stacked("5 6 4 K");
  deal(t);
  assert.equal(runningCount(t), 3);
  const r = redact(t);
  assert.deepEqual(r.dealer.slice(1), [-1]);
  assert.equal(r.shoe.length, 4);
  assert.equal(r.shoe[3], -1);
  assert.equal(trueCount(r), trueCount(t));
  assert.deepEqual(gradeAction(r, "D", 0), gradeAction(t, "D", 0));
});

test("every index play flips at its number", () => {
  const rules = DEFAULT_RULES;
  const two: Record<number, [number, number]> = { 16: [9, 5], 15: [9, 4], 14: [9, 3], 13: [9, 2], 12: [9, 1], 11: [5, 4], 10: [5, 3], 9: [5, 2] };
  for (const p of INDEX_PLAYS) {
    if (p.kind === "insurance") continue;
    const cards = p.kind === "pair" ? [9, 10] : two[p.total];
    const legal = p.kind === "surrender" ? (["H", "S", "D", "R"] as const) : (["H", "S", "D", "P"] as const);
    const n = p.id === "16v10" ? 1 : indexTc(p, rules);
    const usable = legal.filter((a) => a !== "P" || p.kind === "pair");
    assert.equal(advise(cards, p.up - 1, usable, rules, n, n).action, p.above, p.id);
    assert.notEqual(advise(cards, p.up - 1, usable, rules, n - 1, n - 1).action, p.above, p.id);
  }
});

function session(shoe: number[], mode: Session["mode"] = "practice", rules = DEFAULT_RULES): Session {
  return createSession({ id: "x", mode, rules, shoe, salt: "s", commit: "c", bankroll: 500 });
}

function play(s: Session, perfect: boolean): Session {
  while (!isOver(s)) {
    const t = s.table;
    let op: Op;
    if (s.pending) op = { t: "q", v: quizTruth(s, s.pending), ms: 1 };
    else if (t.phase === "insurance") op = { t: "i", v: trueCount(t) >= 3, ms: 1 };
    else if (t.phase === "playing") {
      const legal = legalActions(t);
      op = { t: "a", v: perfect ? gradeAction(t, "S", 0)!.best as "S" : legal[Math.floor(Math.random() * legal.length)], ms: 1 };
    } else op = { t: "b", v: Math.min(5, Math.floor(t.seats[0]!.bankroll)) };
    const next = applyOp(s, op);
    assert.ok(next, `op ${JSON.stringify(op)} in ${t.phase}`);
    s = next;
  }
  return s;
}

test("full shoes balance, replay identically and score 100% for perfect play", () => {
  for (let i = 0; i < 60; i++) {
    const rules = sanitizeRules({ decks: [1, 6, 8][i % 3], penetration: 65 + (i % 21), h17: i % 2 === 0, das: i % 4 < 2, resplitAces: i % 5 === 0 });
    const shoe = shuffledShoe(rules.decks);
    const perfect = i % 2 === 0;
    const done = play(session(shoe, "ranked", rules), perfect);
    const r = summarize(done, 0);
    if (perfect) {
      assert.equal(r.correct, r.decisions);
      assert.equal(r.checksCorrect, r.checks);
      assert.equal(r.evLost, 0);
    }
    let again: Session | null = session(shoe, "ranked", rules);
    for (const op of done.ops) again = applyOp(again!, op);
    assert.deepEqual(summarize(again!, 0), r);
    assert.ok(done.table.pos >= done.table.cutAt || done.table.seats[0]!.bankroll < 1);
  }
});

test("a complete shoe counts back to zero and its fingerprint is reproducible", async () => {
  const shoe = shuffledShoe(6);
  const t = newTable(DEFAULT_RULES, shoe, []);
  t.pos = 312;
  assert.equal(runningCount(t), 0);
  assert.equal(new Set(shoe).size, 52);
  assert.equal(await shoeCommitment(shoe, "ab"), await shoeCommitment([...shoe], "ab"));
});

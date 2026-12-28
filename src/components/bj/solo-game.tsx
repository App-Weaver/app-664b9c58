"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { activeHand, exactTrueCount, legalActions, runningCount, trueCount, upcard } from "@/lib/bj/engine";
import { applyOp, isBroke, isOver, isRanked, summarize, type Decision, type Op, type Session } from "@/lib/bj/session";
import { advise } from "@/lib/bj/strategy";
import { errorText } from "@/lib/client-api";
import { feel } from "@/lib/feel";
import { finishSession, flushOutbox, saveSession, startSolo } from "@/lib/solo";
import { outboxStore, prefsStore, sessionsStore, type SoloMode } from "@/lib/stores";
import { HandView } from "./cards";
import { ActionBar, BetBar, InsuranceBar, QuizPad } from "./controls";
import { CountToggles, RulesForm, SettingsForm } from "./forms";
import { BreakdownSheet, FeedbackBadge, HandLog } from "./review";
import { CountStrip, FeltPrint, RuleBadges, ShoeBar, Tray } from "./shoe";
import { Summary, Verify } from "./summary";
import { DealerHand, STEP_MS, TableShell, announce, handSize, useReveal } from "./table-shell";
import { Button, Sheet, signed, units } from "./ui";

const TITLES: Record<SoloMode, string> = { practice: "Practice", drill: "Drill", ranked: "Ranked", daily: "Daily shoe" };

export function SoloGame({ mode, onExit, onBoards, onRanked }: { mode: SoloMode; onExit: () => void; onBoards: () => void; onRanked: () => void }) {
  const session = sessionsStore.use()[mode];
  const [error, setError] = useState("");
  const [run, setRun] = useState(0);
  const begin = useCallback(async () => {
    try {
      await startSolo(mode);
      setError("");
      setRun((n) => n + 1);
    } catch (e) {
      setError(errorText(e));
    }
  }, [mode]);
  const missing = !session;
  useEffect(() => {
    if (missing) queueMicrotask(() => void begin());
  }, [missing, begin]);

  if (error || !session) {
    return (
      <div className="felt flex h-dvh w-full flex-none flex-col items-center justify-center gap-5 p-6 text-center">
        <p role="status" className="max-w-sm text-lg">
          {error || "Shuffling…"}
        </p>
        {error && (
          <div className="flex gap-2">
            <Button onClick={onExit}>Back</Button>
            {mode === "daily" ? (
              <Button tone="cut" onClick={onRanked}>
                Play ranked
              </Button>
            ) : (
              <Button tone="cut" onClick={() => void begin()}>
                Try again
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }
  return <Game key={`${session.id}-${run}`} session={session} onExit={onExit} onBoards={onBoards} onRanked={onRanked} onNew={() => void begin()} />;
}

function streakOf(log: Decision[]) {
  let n = 0;
  for (let i = log.length - 1; i >= 0 && log[i].correct; i--) n++;
  return n;
}

function Game({ session: s, onExit, onBoards, onRanked, onNew }: { session: Session; onExit: () => void; onBoards: () => void; onRanked: () => void; onNew: () => void }) {
  const prefs = prefsStore.use();
  const waiting = outboxStore.use().some((o) => o.runId === s.runId);
  const [menu, setMenu] = useState(false);
  const [detail, setDetail] = useState<Decision | null>(null);
  const [summary, setSummary] = useState(false);
  const readyAt = useRef(0);
  const heardRound = useRef(s.table.phase === "settled" ? s.table.round : -1);

  const t = s.table;
  const me = t.seats[0]!;
  const step = STEP_MS[prefs.speed];
  const ranked = isRanked(s.mode);
  const practice = s.mode === "practice";
  const over = isOver(s);
  const { shown, finished, skip } = useReveal(`${s.id}:${t.round}`, t.dealer.length, t.holeAt !== null, step);
  const unseen = t.holeAt === null ? t.dealer.slice(shown) : [];

  useEffect(() => {
    readyAt.current = performance.now();
  }, [s, finished]);

  useEffect(() => {
    if (!finished || t.phase !== "settled" || heardRound.current === t.round) return;
    heardRound.current = t.round;
    const net = me.roundNet ?? 0;
    if (net > 0) feel.win(net >= 25 || me.hands.some((h) => h.outcome === "blackjack"));
    else if (me.hands.some((h) => h.outcome === "bust")) feel.bust();
    else if (net < 0) feel.lose();
  }, [finished, t.phase, t.round, me]);

  function dispatch(op: Op) {
    const next = applyOp(s, op);
    if (!next) return;
    if (op.t === "b") feel.card(4, step / 1000);
    else if (op.t === "a" && op.v !== "S" && op.v !== "R") feel.card();
    if (!ranked) {
      if (op.t === "a" || op.t === "i") {
        if (next.log.at(-1)!.correct) feel.right(streakOf(next.log));
        else feel.wrong();
      }
      if (op.t === "q") {
        if (next.checks.at(-1)!.correct) feel.right(next.checks.length % 7);
        else feel.wrong();
      }
    }
    saveSession(next);
    if (isOver(next)) {
      finishSession(next);
      void flushOutbox();
    }
  }
  const elapsed = () => Math.round(performance.now() - readyAt.current);

  if (over && summary) {
    return (
      <>
        <Summary
          result={summarize(s, 0)}
          curve={s.curve}
          commit={s.commit}
          reveal={{ salt: s.salt, shoe: s.table.shoe.slice(0, s.table.size) }}
          dateKey={s.dateKey}
          broke={isBroke(s)}
          status={
            ranked && (
              <p className="mt-2 text-chalk/85">
                {!s.runId
                  ? "Played offline, so this shoe is not on the board."
                  : waiting
                    ? "Waiting for a connection to post your score."
                    : s.mode === "ranked" && t.round < 25
                      ? "Ranked boards need 25 hands or more, so this one counts toward your stats only."
                      : "Your score is on the board."}
              </p>
            )
          }
          extra={
            <details className="group">
              <summary className="min-h-11 cursor-pointer py-2 font-semibold">Every decision ({s.log.length})</summary>
              <HandLog log={s.log} hideCount={false} onOpen={setDetail} empty="No decisions this shoe." />
            </details>
          }
        >
          <Button tone="cut" className="h-[3.75rem] w-full font-display text-2xl" onClick={s.mode === "daily" ? onRanked : onNew}>
            {s.mode === "daily" ? "Play a ranked shoe" : "Play again"}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={onExit}>Home</Button>
            <Button onClick={onBoards}>Leaderboard</Button>
          </div>
        </Summary>
        <BreakdownSheet d={detail} onClose={() => setDetail(null)} />
      </>
    );
  }

  const hand = activeHand(t);
  const legal = legalActions(t);
  const hint =
    practice && prefs.showHint
      ? t.phase === "insurance"
        ? trueCount(t) >= 3
          ? "Y"
          : "N"
        : hand
          ? advise(hand.cards, upcard(t), legal, t.rules, trueCount(t), runningCount(t)).action
          : null
      : null;

  const roundLog = s.log.filter((d) => d.round === t.round);
  const worst = [...roundLog].filter((d) => !d.correct).sort((a, b) => b.lost - a.lost)[0];
  const feedback = ranked ? null : t.phase === "settled" ? (worst ?? roundLog.at(-1)) : roundLog.at(-1);
  const check = !ranked && s.ops.at(-1)?.t === "q" ? s.checks.at(-1) : null;
  const showDecks = practice && prefs.showDecks;

  let controls;
  if (t.phase === "playing") controls = <ActionBar legal={legal} hint={hint} onAct={(v) => dispatch({ t: "a", v, ms: elapsed() })} />;
  else if (t.phase === "insurance")
    controls = <InsuranceBar stake={me.hands[0].bet / 2} hint={hint} onAnswer={(v) => dispatch({ t: "i", v, ms: elapsed() })} />;
  else if (t.phase === "settled" && !finished)
    controls = (
      <Button className="h-15" onClick={skip}>
        Skip
      </Button>
    );
  else if (s.pending) controls = <QuizPad key={s.checks.length} quiz={s.pending} onAnswer={(v) => dispatch({ t: "q", v, ms: elapsed() })} />;
  else if (over)
    controls = (
      <div className="anim-rise space-y-2">
        <p className="text-center font-medium">{isBroke(s) ? "You are out of chips." : "The cut card is out. That was the last hand."}</p>
        <Button tone="cut" className="h-[3.75rem] w-full font-display text-2xl" onClick={() => setSummary(true)}>
          See shoe results
        </Button>
        {s.mode !== "daily" && (
          <Button className="w-full" onClick={onNew}>
            Play again
          </Button>
        )}
      </div>
    );
  else controls = <BetBar key={t.round} bankroll={me.bankroll} last={me.lastBet} verb="Deal" onBet={(v) => dispatch({ t: "b", v })} />;

  const log = ranked ? (
    <p className="text-chalk/85">Your hand log, count and feedback stay sealed until the shoe ends.</p>
  ) : (
    <HandLog log={s.log} hideCount={s.mode === "drill" && Boolean(s.pending)} onOpen={setDetail} empty="Your decisions will be listed here with their cost." />
  );

  return (
    <>
      <TableShell
        live={announce(t, me.hands, finished)}
        top={
          <>
            <Button tone="quiet" className="px-3" onClick={() => setMenu(true)}>
              Menu
            </Button>
            <ShoeBar table={t} />
            <p className="px-2 text-right leading-none">
              <span className="block text-xs text-chalk/80">Units</span>
              <span className="font-display text-xl font-semibold">{units(me.bankroll)}</span>
            </p>
          </>
        }
        left={
          <>
            <h1 className="font-display text-2xl font-semibold">{TITLES[s.mode]}</h1>
            <Tray table={t} showDecks={showDecks} />
            <RuleBadges rules={t.rules} />
            {practice ? <CountToggles prefs={prefs} /> : <p className="text-chalk/85">{ranked ? "Count overlays and hints are locked in this mode." : "Overlays are off. You will be asked for the count after each hand."}</p>}
          </>
        }
        right={
          <>
            <h2 className="mb-2 font-display text-2xl font-semibold">Hand log</h2>
            {log}
          </>
        }
        controls={controls}
      >
        {practice && (
          <CountStrip className="flex-none" table={t} unseen={unseen} show={{ count: prefs.showCount, trueCount: prefs.showTrue, decks: prefs.showDecks }} />
        )}
        <div
          className="scroll-slim flex min-h-0 flex-1 flex-col items-center justify-evenly gap-1 overflow-y-auto px-2 py-1"
          onClick={() => {
            if (t.phase === "settled" && !finished) skip();
          }}
        >
          <div className="text-[15px] lg:text-[21px]">
            <DealerHand table={t} shown={shown} step={step} />
          </div>
          <FeltPrint rules={t.rules} />
          <div className={`flex min-h-[7.6em] flex-wrap items-start justify-center gap-x-2 gap-y-1 ${handSize(me.hands.length)}`}>
            {me.hands.map((h, i) => (
              <HandView
                key={`${t.round}-${i}`}
                hand={h}
                round={t.round}
                step={step}
                label={me.hands.length > 1 ? `Hand ${i + 1}` : "Your hand"}
                active={t.phase === "playing" && t.turnHand === i && me.hands.length > 1}
                dim={t.phase === "playing" && me.hands.length > 1 && t.turnHand !== i}
                showOutcome={finished}
              />
            ))}
          </div>
          <div className="flex min-h-11 items-center">
            {check ? (
              <p className={`anim-pop rounded-full px-4 py-2 text-sm font-semibold ${check.correct ? "bg-good/15 text-good" : "bg-bad text-ink"}`}>
                {checkText(check, exactTrueCount(t))}
              </p>
            ) : feedback ? (
              <FeedbackBadge key={s.log.length} d={feedback} hideCount={s.mode === "drill"} onOpen={() => setDetail(feedback)} />
            ) : t.phase === "settled" && finished && me.insuranceNet ? (
              <p className="text-sm font-medium">Insurance {signed(me.insuranceNet)}</p>
            ) : null}
          </div>
        </div>
      </TableShell>

      <Sheet open={menu} onClose={() => setMenu(false)} title={TITLES[s.mode]}>
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2">
            <Button tone="chalk" onClick={onExit}>
              Save and leave
            </Button>
            {s.mode !== "daily" && (
              <Button
                onClick={() => {
                  setMenu(false);
                  onNew();
                }}
              >
                Start new shoe
              </Button>
            )}
          </div>
          <RuleBadges rules={t.rules} />
          {practice && <CountToggles prefs={prefs} />}
          <details>
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">Hand log</summary>
            {log}
          </details>
          <details>
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">Settings</summary>
            <SettingsForm />
          </details>
          {s.mode !== "daily" && (
            <details>
              <summary className="min-h-11 cursor-pointer py-2 font-semibold">Rules for the next shoe</summary>
              <RulesForm rules={prefs.rules} onChange={(rules) => prefsStore.set((p) => ({ ...p, rules }))} />
            </details>
          )}
          <Verify commit={s.commit} reveal={null} />
        </div>
      </Sheet>
      <BreakdownSheet d={detail} onClose={() => setDetail(null)} />
    </>
  );
}

function checkText(c: Session["checks"][number], exact: number) {
  const names: Record<string, string> = { H: "hit", S: "stand", D: "double", P: "split", R: "surrender", Y: "insure", N: "decline" };
  const time = `${(c.ms / 1000).toFixed(1)} s`;
  if (c.kind === "index") return c.correct ? `Right, ${names[c.truth]}. ${time}` : `The play was ${names[c.truth]}.`;
  const truth = c.kind === "tc" ? signed(exact, 1) : signed(Number(c.truth));
  return c.correct ? `Right, ${truth}. ${time}` : `It was ${truth}. You said ${signed(Number(c.answer))}.`;
}

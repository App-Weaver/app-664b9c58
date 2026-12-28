"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { DEFAULT_RULES, ruleBadges } from "@/lib/bj/rules";
import { indexQuiz, isOver, type Play, type Quiz } from "@/lib/bj/session";
import { ACTION_NAMES, INDEX_PLAYS, advise, indexMet } from "@/lib/bj/strategy";
import type { Action } from "@/lib/bj/engine";
import { feel } from "@/lib/feel";
import { useProfile } from "@/lib/profile";
import { nextGoal } from "@/lib/progress";
import { dailyDoneStore, historyStore, prefsStore, roomStore, sessionsStore, useToday, type SoloMode } from "@/lib/stores";
import { PlayingCard, totalLabel } from "./cards";
import { RulesForm, SettingsForm } from "./forms";
import { Button, Meter, Sheet, cx, signed } from "./ui";

type IndexQuiz = Extract<Quiz, { kind: "index" }>;
const FIRST: IndexQuiz = { kind: "index", id: "16v10", tc: 1, cards: [9, 18], up: 38, options: ["H", "S"] };

/** One index play at a time, answerable the moment the page opens. */
function WarmUp() {
  const [quiz, setQuiz] = useState<IndexQuiz>(FIRST);
  const [answer, setAnswer] = useState<Play | null>(null);
  const [streak, setStreak] = useState(0);
  const [n, setN] = useState(0);
  const play = INDEX_PLAYS.find((p) => p.id === quiz.id)!;
  const adv = play.kind === "insurance" ? null : advise(quiz.cards, quiz.up, quiz.options as Action[], DEFAULT_RULES, quiz.tc, quiz.tc);
  const best: Play = adv ? adv.action : indexMet(play, DEFAULT_RULES, quiz.tc, quiz.tc) ? "Y" : "N";
  const why = adv?.why ?? (best === "Y" ? "From +3 up, more than a third of the shoe is tens." : "Below +3 the shoe holds too few tens for a 2:1 bet.");
  const right = answer === best;

  function choose(p: Play) {
    setAnswer(p);
    if (p === best) {
      feel.right(streak + 1);
      setStreak(streak + 1);
    } else {
      feel.wrong();
      setStreak(0);
    }
  }
  function next() {
    const others = INDEX_PLAYS.filter((p) => p.id !== quiz.id);
    setQuiz(indexQuiz(others[Math.floor(Math.random() * others.length)], DEFAULT_RULES, Math.random) as IndexQuiz);
    setAnswer(null);
    setN(n + 1);
    feel.card();
  }

  return (
    <section aria-label="Warm-up hand" className="flex flex-col items-center gap-4 text-center">
      <div key={n} className="flex items-end justify-center gap-8 text-[17px] sm:text-[24px]">
        <div>
          <div className="flex justify-center">
            {quiz.id === "ins" ? (
              <PlayingCard card={-1} />
            ) : (
              quiz.cards.map((c, i) => <PlayingCard key={c} card={c} delay={i * 90} className={i ? "-ml-[2.1em]" : ""} />)
            )}
          </div>
          <p className="mt-1.5 text-base font-medium">{quiz.id === "ins" ? "Insurance?" : `You have ${totalLabel(quiz.cards)}`}</p>
        </div>
        <div>
          <div className="flex justify-center">
            <PlayingCard card={quiz.up} delay={180} />
          </div>
          <p className="mt-1.5 text-base font-medium">Dealer shows</p>
        </div>
      </div>
      <p className="font-display text-3xl font-semibold">
        True count <span className="text-cut">{signed(quiz.tc)}</span>. Your play?
      </p>
      <div className="flex min-h-[6.5rem] w-full max-w-sm flex-col items-center justify-start gap-3">
        {answer === null ? (
          <div className="grid w-full grid-flow-col auto-cols-fr gap-2">
            {quiz.options.map((o) => (
              <Button key={o} tone="chalk" className="h-14 px-1" onClick={() => choose(o)}>
                {ACTION_NAMES[o]}
              </Button>
            ))}
          </div>
        ) : (
          <div className="anim-rise w-full" role="status">
            <p className="leading-snug">
              <strong className={right ? "text-good" : "text-bad"}>
                {right ? (streak > 1 ? `Right, ${streak} in a row.` : "Right.") : `${ACTION_NAMES[best]} is better.`}
              </strong>{" "}
              {why}
            </p>
            <Button className="mt-2 w-full" onClick={next}>
              Next hand
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}

function ModeRow({ name, note, status, primary, onClick, disabled }: { name: string; note: string; status?: ReactNode; primary?: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        feel.press();
        onClick();
      }}
      className={cx(
        "flex min-h-14 w-full items-center justify-between gap-4 rounded-2xl px-4 py-2 text-left transition duration-150 ease-out active:scale-[0.98] disabled:opacity-60",
        primary ? "bg-cut text-ink hover:brightness-105" : "bg-white/10 hover:bg-white/16",
      )}
    >
      <span>
        <span className="block font-display text-2xl leading-tight font-semibold">{name}</span>
        <span className={cx("block text-sm leading-snug", primary ? "text-ink/85" : "text-chalk/80")}>{note}</span>
      </span>
      {status && <span className="flex-none text-sm font-semibold">{status}</span>}
    </button>
  );
}

export function Home({ go }: { go: (view: string) => void }) {
  const sessions = sessionsStore.use();
  const prefs = prefsStore.use();
  const today = useToday();
  const dailyDone = dailyDoneStore.use() === today && today !== "";
  const room = roomStore.use();
  const goal = nextGoal(historyStore.use());
  const profile = useProfile();
  const [sheet, setSheet] = useState<"rules" | "settings" | null>(null);

  const live = (m: SoloMode) => {
    const s = sessions[m];
    return s && !isOver(s) && (m !== "daily" || s.dateKey === today) ? s : null;
  };
  const status = (m: SoloMode) => {
    const s = live(m);
    return s ? `Resume, ${Math.round((s.table.pos / s.table.size) * 100)}% dealt` : undefined;
  };
  const open = (m: SoloMode) => {
    if (!live(m)) sessionsStore.set((all) => ({ ...all, [m]: undefined }));
    go(`play-${m}`);
  };

  return (
    <div className="felt flex min-h-dvh w-full flex-none flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <h1 className="font-display text-3xl font-semibold">Blackjack</h1>
        <nav aria-label="Main" className="-mr-3 flex">
          <Button tone="quiet" className="px-3" onClick={() => go("stats")}>
            Stats
          </Button>
          <Button tone="quiet" className="px-3" onClick={() => go("boards")}>
            Ranks
          </Button>
          <Button tone="quiet" className="px-3" onClick={() => setSheet("settings")}>
            Settings
          </Button>
        </nav>
      </header>
      <main className="mx-auto grid w-full max-w-6xl flex-1 content-between gap-6 px-4 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] lg:grid-cols-[1.15fr_1fr] lg:content-center lg:items-center lg:gap-16">
        <WarmUp />
        <div className="space-y-2">
          <ModeRow primary name="Practice" note="Real shoe, with count overlays and instant feedback" status={status("practice")} onClick={() => open("practice")} />
          <ModeRow name="Drill" note="Call the count and index plays between hands" status={status("drill")} onClick={() => open("drill")} />
          <ModeRow name="Ranked" note="No aids. One full shoe, scored on EV accuracy" status={status("ranked")} onClick={() => open("ranked")} />
          <ModeRow
            name="Daily shoe"
            note={dailyDone ? "Played today. See how it ranked" : "The same six decks for everyone today"}
            status={dailyDone ? "Done" : status("daily")}
            onClick={() => (dailyDone ? go("boards") : open("daily"))}
          />
          <ModeRow name="Play with friends" note="Private table, up to five seats" status={room ? `Rejoin ${room}` : undefined} onClick={() => go(room ? `room-${room}` : "rooms")} />
          <div className="flex flex-wrap items-center justify-between gap-x-4 pt-1">
            <p className="text-sm text-chalk/85">
              {ruleBadges(prefs.rules)
                .slice(0, 5)
                .map((b) => b.label)
                .join(", ")}
            </p>
            <Button tone="quiet" className="-mr-3 px-3 text-sm" onClick={() => setSheet("rules")}>
              Change rules
            </Button>
          </div>
          {goal && <Meter {...goal} />}
          <p className="pt-2 text-sm text-chalk/80">
            Play money only.{" "}
            {profile?.signedIn ? (
              <Link href="/account" className="font-semibold text-chalk underline underline-offset-4">
                {profile.name ?? "Your account"}
              </Link>
            ) : (
              <>
                <Link href="/auth" className="font-semibold text-chalk underline underline-offset-4">
                  Sign in
                </Link>{" "}
                to keep your stats on every device.
              </>
            )}
          </p>
        </div>
      </main>
      <Sheet open={sheet === "rules"} onClose={() => setSheet(null)} title="Table rules">
        <p className="mb-2 text-chalk/85">Used for your next Practice, Drill or Ranked shoe.</p>
        <RulesForm rules={prefs.rules} onChange={(rules) => prefsStore.set((p) => ({ ...p, rules }))} />
      </Sheet>
      <Sheet open={sheet === "settings"} onClose={() => setSheet(null)} title="Settings">
        <SettingsForm />
      </Sheet>
    </div>
  );
}

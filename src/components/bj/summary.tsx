"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { shoeCommitment } from "@/lib/bj/cards";
import { evAccuracy, pct, type ShoeResult } from "@/lib/bj/session";
import { ACTION_NAMES } from "@/lib/bj/strategy";
import { api, errorText } from "@/lib/client-api";
import { feel } from "@/lib/feel";
import { nextGoal } from "@/lib/progress";
import { historyStore } from "@/lib/stores";
import { lostText } from "./review";
import { Button, Meter, cx, percent, signed } from "./ui";

export function Curve({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const x = (i: number) => (i / (values.length - 1)) * 300;
  const y = (v: number) => 62 - ((v - lo) / span) * 56;
  return (
    <figure className={className}>
      <svg viewBox="0 0 300 68" preserveAspectRatio="none" className="h-20 w-full" role="img" aria-label={`From ${values[0]} to ${values.at(-1)}, low ${lo}, high ${hi}`}>
        <line x1="0" x2="300" y1={y(values[0])} y2={y(values[0])} stroke="white" strokeOpacity="0.3" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke="var(--color-cut)" strokeWidth="2.500" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </figure>
  );
}

export function Verify({ commit, reveal }: { commit: string; reveal: { salt: string; shoe: number[] } | null }) {
  const [ok, setOk] = useState<boolean | null>(null);
  return (
    <div className="text-sm">
      <p className="text-chalk/80">
        Shoe fingerprint, fixed before the first card: <span className="font-medium break-all text-chalk">{commit.slice(0, 24)}</span>
      </p>
      {reveal ? (
        <div className="mt-1 flex flex-wrap items-center gap-x-3">
          <Button
            className="min-h-11 px-3 text-sm"
            onClick={() => void shoeCommitment(reveal.shoe, reveal.salt).then((h) => setOk(h === commit))}
          >
            Verify the shoe
          </Button>
          {ok !== null && (
            <span role="status" className={cx("anim-rise font-medium", ok ? "text-good" : "text-bad")}>
              {ok ? "Matches. The order never changed." : "Does not match."}
            </span>
          )}
        </div>
      ) : (
        <p className="mt-1 text-chalk/80">You can check it against the full card order when the shoe ends.</p>
      )}
    </div>
  );
}

function Coach({ result }: { result: ShoeResult }) {
  const [state, setState] = useState<{ busy?: boolean; text?: string; error?: string; code?: string }>({});
  async function ask() {
    setState({ busy: true });
    try {
      const r = await api<{ ok: boolean; output?: string; message?: string; code?: string }>("/api/coach", { body: { result } });
      setState(r.ok ? { text: r.output } : { error: r.message, code: r.code });
    } catch (e) {
      setState({ error: errorText(e) });
    }
  }
  if (state.text) return <p className="anim-rise max-w-prose whitespace-pre-line">{state.text}</p>;
  return (
    <div>
      <Button onClick={() => void ask()} disabled={state.busy || Boolean(state.error && state.code !== "unavailable")}>
        {state.busy ? "Reading your shoe…" : "Get an AI review"}
      </Button>
      {state.error && (
        <p role="status" className="anim-rise mt-2 text-chalk/85">
          {state.error}{" "}
          {state.code === "unauthenticated" && (
            <Link href="/auth" className="font-semibold text-cut underline underline-offset-4">
              Sign in
            </Link>
          )}
        </p>
      )}
    </div>
  );
}

function shareText(r: ShoeResult, dateKey?: string) {
  const marks = Math.round((pct(r.correct, r.decisions) ?? 0) / 10);
  return [
    `Blackjack ${dateKey ? `daily shoe ${dateKey}` : "shoe"}`,
    `${"■".repeat(marks)}${"□".repeat(10 - marks)} ${r.correct}/${r.decisions} plays`,
    `EV accuracy ${percent(evAccuracy(r))}, ${signed(r.net)} units`,
    window.location.origin,
  ].join("\n");
}

export function Summary({
  result: r,
  curve,
  commit,
  reveal,
  dateKey,
  broke,
  status,
  children,
  extra,
}: {
  result: ShoeResult;
  curve?: number[];
  commit: string;
  reveal: { salt: string; shoe: number[] } | null;
  dateKey?: string;
  broke?: boolean;
  status?: ReactNode;
  /** Primary actions, pinned to the thumb zone. */
  children: ReactNode;
  extra?: ReactNode;
}) {
  const goal = nextGoal(historyStore.use());
  const [shared, setShared] = useState("");
  useEffect(() => {
    if (r.net > 0) feel.win(true);
  }, [r.id, r.net]);

  async function share() {
    const text = shareText(r, dateKey);
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setShared("Copied");
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setShared("Could not share");
    }
  }

  const stats: [string, string][] = [
    ["Hands", String(r.hands)],
    ["EV accuracy", percent(evAccuracy(r))],
    ["Decisions", percent(pct(r.correct, r.decisions))],
    ["Index plays", r.deviations ? `${r.deviationsCorrect} of ${r.deviations}` : "None came up"],
    ["Count checks", r.checks ? `${r.checksCorrect} of ${r.checks}` : "None"],
    ["Average decision", r.decisions ? `${(r.avgMs / 1000).toFixed(1)} s` : "–"],
  ];
  return (
    <div className="felt flex h-dvh w-full flex-none flex-col">
      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl space-y-7 px-5 pt-8 pb-6">
          <header className="anim-rise">
            <p className="font-medium text-chalk/85">{broke ? "Out of chips. The shoe ends here." : "Cut card reached. Shoe complete."}</p>
            <h1 className={cx("font-display text-7xl leading-none font-semibold", r.net > 0 && "text-cut", r.net < 0 && "text-bad")}>
              {signed(r.net)} <span className="text-3xl text-chalk">units</span>
            </h1>
            {status}
          </header>
          {curve && <Curve values={curve} />}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
            {stats.map(([k, v]) => (
              <div key={k}>
                <dt className="text-sm text-chalk/80">{k}</dt>
                <dd className="font-display text-2xl leading-tight font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <section className="rounded-2xl bg-black/25 p-4">
            <h2 className="mb-1 font-semibold">{r.worst ? "Your costliest play" : "No mistakes"}</h2>
            {r.worst ? (
              <p>
                {r.worst.spot} at true count {signed(r.worst.tc)}: you chose {ACTION_NAMES[r.worst.played].toLowerCase()}, the better play was{" "}
                <strong className="text-cut">{ACTION_NAMES[r.worst.best].toLowerCase()}</strong>. It gave up {lostText(r.worst.lost)} units per unit bet.
              </p>
            ) : (
              <p>Every decision matched the best play{r.net < 0 ? ". The loss was variance, not you." : "."}</p>
            )}
          </section>
          {goal && <Meter {...goal} />}
          {extra}
          <Coach result={r} />
          <Verify commit={commit} reveal={reveal} />
        </div>
      </div>
      <div className="mx-auto w-full max-w-md flex-none space-y-2 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {children}
        <Button className="w-full" onClick={() => void share()}>
          {shared || "Share result"}
        </Button>
      </div>
    </div>
  );
}

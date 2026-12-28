"use client";

import { useState } from "react";
import { evAccuracy, pct, type Mode, type ShoeResult } from "@/lib/bj/session";
import { ACTION_NAMES, INDEX_PLAYS } from "@/lib/bj/strategy";
import { MASTERY, indexCounts, masteredCount, nextGoal } from "@/lib/progress";
import { historyStore } from "@/lib/stores";
import { Button, Choice, Meter, cx, percent, signed } from "./ui";

export function Page({ title, onBack, children }: { title: string; onBack: () => void; children: React.ReactNode }) {
  return (
    <div className="felt min-h-dvh w-full flex-none">
      <div className="mx-auto max-w-4xl px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-10">
        <header className="mb-4 flex items-center justify-between">
          <h1 className="font-display text-4xl font-semibold">{title}</h1>
          <Button tone="quiet" className="-mr-3 px-3" onClick={onBack}>
            Home
          </Button>
        </header>
        {children}
      </div>
    </div>
  );
}

const LABELS: Record<Mode | "all", string> = { all: "All", practice: "Practice", drill: "Drill", ranked: "Ranked", daily: "Daily", room: "Friends" };

function Trend({ values }: { values: number[] }) {
  const lo = Math.min(90, ...values);
  const y = (v: number) => 96 - ((v - lo) / (100 - lo || 1)) * 90;
  const x = (i: number) => (values.length === 1 ? 150 : 6 + (i / (values.length - 1)) * 288);
  return (
    <figure>
      <figcaption className="mb-2 font-semibold">EV accuracy, last {values.length === 1 ? "shoe" : `${values.length} shoes`}</figcaption>
      <div className="flex gap-2">
        <div className="flex flex-col justify-between text-xs text-chalk/75">
          <span>100%</span>
          <span>{Math.floor(lo)}%</span>
        </div>
        <svg viewBox="0 0 300 100" preserveAspectRatio="none" className="h-28 flex-1 rounded-lg bg-black/20" role="img" aria-label={values.map((v) => percent(v)).join(", ")}>
          <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke="var(--color-cut)" strokeWidth="2.500" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {values.map((v, i) => (
            <line key={i} x1={x(i)} x2={x(i)} y1={y(v)} y2={y(v)} stroke="var(--color-cut)" strokeWidth="7" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      </div>
    </figure>
  );
}

function Spots({ title, rows, empty }: { title: string; rows: [string, [number, number]][]; empty: string }) {
  return (
    <section>
      <h2 className="mb-1 font-semibold">{title}</h2>
      {rows.length ? (
        <ul>
          {rows.map(([spot, [seen, right]]) => (
            <li key={spot} className="flex justify-between border-b border-white/12 py-2">
              <span>{spot}</span>
              <span className="text-chalk/85">
                {right} of {seen}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-chalk/80">{empty}</p>
      )}
    </section>
  );
}

export function Stats({ onBack, onPractice }: { onBack: () => void; onPractice: () => void }) {
  const history = historyStore.use();
  const [mode, setMode] = useState<Mode | "all">("all");
  const list = mode === "all" ? history : history.filter((r) => r.mode === mode);
  const sum = (k: keyof ShoeResult) => list.reduce((a, r) => a + Number(r[k]), 0);
  const spots = new Map<string, [number, number]>();
  for (const r of list) {
    for (const [k, [seen, right]] of Object.entries(r.spots)) {
      const s = spots.get(k) ?? [0, 0];
      spots.set(k, [s[0] + seen, s[1] + right]);
    }
  }
  const ranked = [...spots].filter(([, v]) => v[0] >= 2);
  const worst = ranked.filter(([, [n, ok]]) => ok < n).sort((a, b) => a[1][1] / a[1][0] - b[1][1] / b[1][0] || b[1][0] - a[1][0]).slice(0, 5);
  const best = ranked.filter(([, [n, ok]]) => ok === n).sort((a, b) => b[1][0] - a[1][0]).slice(0, 5);
  const counts = indexCounts(history);
  const goal = nextGoal(history);
  const values = list.map(evAccuracy).filter((v) => v !== null).slice(-20);

  const tiles: [string, string][] = [
    ["Shoes", String(list.length)],
    ["Hands", String(sum("hands"))],
    ["Net units", signed(sum("net"))],
    ["Decisions", percent(pct(sum("correct"), sum("decisions")))],
    ["Index plays", percent(pct(sum("deviationsCorrect"), sum("deviations")))],
    ["Count checks", percent(pct(sum("checksCorrect"), sum("checks")))],
  ];

  return (
    <Page title="Stats" onBack={onBack}>
      <div className="space-y-8">
        {goal && <Meter {...goal} />}
        <Choice label="Mode" value={mode} options={(Object.keys(LABELS) as (Mode | "all")[]).map((value) => ({ value, label: LABELS[value] }))} onChange={setMode} />
        {list.length ? (
          <>
            <dl className="grid grid-cols-3 gap-x-4 gap-y-5 sm:grid-cols-6">
              {tiles.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-sm text-chalk/80">{k}</dt>
                  <dd className="font-display text-3xl leading-tight font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            {values.length > 0 && <Trend values={values} />}
            <div className="grid gap-8 sm:grid-cols-2">
              <Spots title="Spots to work on" rows={worst} empty="No repeated mistakes." />
              <Spots title="Solid spots" rows={best} empty="Play more hands to fill this in." />
            </div>
          </>
        ) : (
          <div className="rounded-2xl bg-black/25 p-5">
            <p className="mb-3">Finish a shoe{mode === "all" ? "" : ` in ${LABELS[mode]}`} and your accuracy, trends and weak spots show up here.</p>
            <Button tone="cut" onClick={onPractice}>
              Practice a shoe
            </Button>
          </div>
        )}
        <section>
          <h2 className="font-semibold">
            Index plays, {masteredCount(history)} of {INDEX_PLAYS.length} mastered
          </h2>
          <p className="mb-3 text-sm text-chalk/80">Get each one right {MASTERY} times, in any mode. Numbers are the true count where the play changes.</p>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {INDEX_PLAYS.map((p) => {
              const n = Math.min(MASTERY, counts[p.id] ?? 0);
              return (
                <li key={p.id} className={cx("rounded-xl p-3", n === MASTERY ? "bg-cut text-ink" : "bg-white/10")}>
                  <p className="leading-tight font-semibold">{p.spot}</p>
                  <p className="text-sm">
                    {p.id === "16v10" ? "above 0" : `${signed(p.tc)}`} {ACTION_NAMES[p.above].toLowerCase()}
                  </p>
                  <div className="mt-2 flex gap-1" role="img" aria-label={`${n} of ${MASTERY}`}>
                    {Array.from({ length: MASTERY }, (_, i) => (
                      <span key={i} className={cx("h-1.5 flex-1 rounded-full", i < n ? (n === MASTERY ? "bg-ink" : "bg-cut") : "bg-black/30")} />
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </Page>
  );
}

"use client";

import { rankLabel, suitLabel } from "@/lib/bj/cards";
import type { Decision, Play } from "@/lib/bj/session";
import { ACTION_NAMES } from "@/lib/bj/strategy";
import { PlayingCard, totalLabel } from "./cards";
import { Sheet, cx, signed } from "./ui";

export const lostText = (lost: number) => (lost < 0.005 ? "under 0.01" : `about ${lost.toFixed(2)}`);

export function FeedbackBadge({ d, hideCount, onOpen }: { d: Decision; hideCount: boolean; onOpen: () => void }) {
  const against = d.spot.split(" vs ")[1];
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cx(
        "anim-pop min-h-11 rounded-full px-4 py-1.5 text-sm font-semibold transition active:scale-95",
        d.correct ? "bg-good/15 text-good hover:bg-good/25" : "bg-bad text-ink hover:brightness-105",
      )}
    >
      {d.correct
        ? d.deviation
          ? `Optimal index play: ${ACTION_NAMES[d.played]}`
          : "Optimal"
        : `Suboptimal: ${ACTION_NAMES[d.played]}${against ? ` vs ${against}` : ""}${hideCount ? "" : ` (TC ${signed(d.tc)})`}, lost ${lostText(d.lost)} EV`}
    </button>
  );
}

function EvBars({ d }: { d: Decision }) {
  const rows = (Object.entries(d.evs) as [Play, number][]).sort((a, b) => b[1] - a[1]);
  const lo = Math.min(...rows.map((r) => r[1]), -0.5);
  const hi = Math.max(...rows.map((r) => r[1]), 0.1);
  return (
    <ul className="space-y-1.5">
      {rows.map(([p, ev]) => (
        <li key={p} className="grid grid-cols-[6.5rem_1fr_3.5rem] items-center gap-2 text-sm">
          <span className={cx("font-medium", p === d.best && "text-cut")}>{ACTION_NAMES[p]}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-black/30">
            <span
              className={cx("block h-full rounded-full", p === d.best ? "bg-cut" : p === d.played ? "bg-bad" : "bg-white/45")}
              style={{ width: `${Math.max(3, ((ev - lo) / (hi - lo)) * 100)}%` }}
            />
          </span>
          <span className="text-right">{signed(ev, 2)}</span>
        </li>
      ))}
    </ul>
  );
}

export function BreakdownSheet({ d, onClose }: { d: Decision | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(d)} onClose={onClose} title={d?.spot ?? "Hand"}>
      {d && (
        <div className="space-y-5">
          <div className="flex items-end justify-between gap-4 text-[13px]">
            <div>
              <p className="mb-1.5 text-sm text-chalk/80">Your hand, {totalLabel(d.cards)}</p>
              <div className="flex">
                {d.cards.map((c, i) => (
                  <PlayingCard key={i} card={c} anim="none" className={i ? "-ml-[2.2em]" : ""} />
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-sm text-chalk/80">Dealer shows</p>
              <PlayingCard card={d.up} anim="none" />
            </div>
            <div className="text-right">
              <p className="text-sm text-chalk/80">True count</p>
              <p className="font-display text-4xl font-semibold">{signed(d.tc)}</p>
              <p className="text-sm text-chalk/80">Running {signed(d.rc)}</p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-3">
            <div className={cx("rounded-xl px-4 py-3", d.correct ? "bg-good/15" : "bg-bad/15")}>
              <dt className="text-sm text-chalk/80">You played</dt>
              <dd className="font-display text-2xl font-semibold">{ACTION_NAMES[d.played]}</dd>
            </div>
            <div className="rounded-xl bg-white/10 px-4 py-3">
              <dt className="text-sm text-chalk/80">Best play</dt>
              <dd className="font-display text-2xl font-semibold text-cut">{ACTION_NAMES[d.best]}</dd>
            </div>
          </dl>
          <p className="max-w-prose">
            {d.why}
            {d.deviation && ` Without the count you would ${ACTION_NAMES[d.base].toLowerCase().replace("no insurance", "decline")}.`}
          </p>
          <div>
            <p className="mb-2 text-sm text-chalk/80">Expected result per unit bet at this count</p>
            <EvBars d={d} />
            {!d.correct && <p className="mt-3 font-medium text-bad">This play gave up {lostText(d.lost)} units per unit bet.</p>}
          </div>
        </div>
      )}
    </Sheet>
  );
}

const compact = (cards: number[]) => cards.map((c) => rankLabel(c)).join(" ");

export function HandLog({ log, hideCount, onOpen, empty }: { log: Decision[]; hideCount: boolean; onOpen: (d: Decision) => void; empty: string }) {
  if (!log.length) return <p className="py-4 text-chalk/80">{empty}</p>;
  return (
    <table className="w-full border-collapse text-sm">
      <thead className="text-left text-chalk/75">
        <tr>
          {["Hand", "Play", "TC", "Best", "EV lost"].map((h, i) => (
            <th key={h} scope="col" className={cx("py-2 pr-2 font-medium", i === 4 && "pr-0 text-right")}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {[...log].reverse().map((d, i) => (
          <tr
            key={log.length - i}
            tabIndex={0}
            aria-label={`${d.spot}, played ${ACTION_NAMES[d.played]}, open breakdown`}
            onClick={() => onOpen(d)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onOpen(d);
            }}
            className="group relative cursor-pointer border-t border-white/12 transition-colors hover:bg-white/8"
          >
            <td className="py-2.5 pr-2 whitespace-nowrap">
              {compact(d.cards)} <span className="text-chalk/70">v {rankLabel(d.up)}{suitLabel(d.up)}</span>
            </td>
            <td className={cx("pr-2 font-medium", !d.correct && "text-bad")}>{ACTION_NAMES[d.played].replace("No insurance", "Decline")}</td>
            <td className="pr-2">{hideCount ? "–" : signed(d.tc)}</td>
            <td className="pr-2">{ACTION_NAMES[d.best].replace("No insurance", "Decline")}</td>
            <td className="text-right">
              {d.correct ? "0" : d.lost < 0.005 ? "<0.01" : d.lost.toFixed(2)}
              <span className="pointer-events-none absolute top-full right-0 z-20 hidden rounded-lg bg-ink px-3 py-2 text-left whitespace-nowrap shadow-lg lg:group-hover:block">
                {(Object.entries(d.evs) as [Play, number][])
                  .sort((a, b) => b[1] - a[1])
                  .map(([p, ev]) => (
                    <span key={p} className="flex justify-between gap-4">
                      <span>{ACTION_NAMES[p]}</span>
                      <span>{signed(ev, 2)}</span>
                    </span>
                  ))}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

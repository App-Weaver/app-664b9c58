"use client";

import { useId } from "react";
import { decksLeft, exactTrueCount, runningCount, type Table } from "@/lib/bj/engine";
import { hiLo } from "@/lib/bj/cards";
import { ruleBadges, type Rules } from "@/lib/bj/rules";
import { cx, signed, Tip } from "./ui";

/** Horizontal shoe: dealt cards fill from the left, the cut card sits where it was placed. */
export function ShoeBar({ table }: { table: Table }) {
  const dealt = Math.min(1, table.pos / table.size);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <div
        role="img"
        aria-label={`${Math.round(dealt * 100)}% of the shoe dealt, cut card at ${table.rules.penetration}%`}
        className="relative h-4 min-w-0 flex-1 overflow-hidden rounded-[4px] bg-white/85"
      >
        <div
          className="absolute inset-0 origin-left bg-ink/75 transition-transform duration-300 ease-out"
          style={{ transform: `scaleX(${dealt})` }}
        />
        <div className="absolute inset-y-0 w-1.5 bg-cut" style={{ left: `${(table.cutAt / table.size) * 100}%` }} />
      </div>
    </div>
  );
}

function Stack({ cards, size, cut, label }: { cards: number; size: number; cut?: number; label: string }) {
  const decks = size / 52;
  return (
    <div className="flex-1">
      <div className="relative h-40 overflow-hidden rounded-md border-2 border-t-0 border-white/25 bg-black/25">
        <div
          className="absolute inset-x-1 bottom-0 origin-bottom rounded-t-[2px] bg-[repeating-linear-gradient(0deg,#fff_0_2px,#cfd6d1_2px_3px)] transition-[height] duration-300 ease-out"
          style={{ height: `${(cards / size) * 96}%` }}
        />
        {cut !== undefined && cut > 0 && (
          <div className="absolute inset-x-0 h-1 bg-cut transition-[bottom] duration-300" style={{ bottom: `${(cut / size) * 96}%` }} />
        )}
        {decks > 1 &&
          Array.from({ length: decks - 1 }, (_, i) => (
            <span key={i} aria-hidden className="absolute right-0 h-px w-2 bg-cut/80" style={{ bottom: `${((i + 1) / decks) * 96}%` }} />
          ))}
      </div>
      <p className="mt-1.5 text-center text-sm text-chalk/80">{label}</p>
    </div>
  );
}

export function Tray({ table, showDecks }: { table: Table; showDecks: boolean }) {
  const inPlay = table.phase === "betting" || table.phase === "settled" ? 0 : table.pos - table.roundStart;
  const left = Math.max(0, table.size - table.pos);
  return (
    <div>
      <div className="flex gap-4">
        <Stack cards={left} size={table.size} cut={table.size - table.cutAt} label="Shoe" />
        <Stack cards={Math.min(table.size, table.pos) - inPlay} size={table.size} label="Discards" />
      </div>
      <p className="mt-2 text-sm text-chalk/80">
        {showDecks ? `About ${decksLeft(table)} decks left. ` : "Ticks mark full decks. "}
        Cut card at {table.rules.penetration}%.
      </p>
    </div>
  );
}

export function RuleBadges({ rules }: { rules: Rules }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {ruleBadges(rules).map((b) => (
        <Tip key={b.label} text={b.help}>
          <span className="block rounded-md bg-white/10 px-2 py-1 text-sm font-medium">{b.label}</span>
        </Tip>
      ))}
    </div>
  );
}

/** Counts exclude dealer cards that have not turned over on screen yet. */
export function CountStrip({
  table,
  unseen = [],
  show,
  className,
}: {
  table: Table;
  unseen?: number[];
  show: { count: boolean; trueCount: boolean; decks: boolean };
  className?: string;
}) {
  const rc = runningCount(table) - unseen.reduce((a, c) => a + hiLo(c), 0);
  const tc = exactTrueCount(table) - unseen.reduce((a, c) => a + hiLo(c), 0) / decksLeft(table);
  const items = [
    show.count && { label: "Running", value: signed(rc), hot: rc > 0 },
    show.trueCount && { label: "True", value: signed(tc, 1), hot: tc >= 1 },
    show.decks && { label: "Decks", value: String(decksLeft(table)), hot: false },
  ].filter((x) => x !== false);
  if (!items.length) return null;
  return (
    <dl className={cx("flex justify-center gap-5", className)}>
      {items.map((i) => (
        <div key={i.label} className="flex items-baseline gap-1.5">
          <dt className="text-sm text-chalk/80">{i.label}</dt>
          <dd className={cx("font-display text-xl leading-tight font-semibold", i.hot && "text-cut")}>{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The printed line every blackjack layout carries, set from the live rules. */
export function FeltPrint({ rules }: { rules: Rules }) {
  const id = useId();
  return (
    <svg viewBox="0 0 640 126" className="pointer-events-none w-full max-w-xl text-white/45" role="img" aria-label={`Blackjack pays ${rules.payout.replace(":", " to ")}. Dealer ${rules.h17 ? "hits" : "stands on"} soft 17.`}>
      <path id={`${id}a`} d="M 20 36 Q 320 116 620 36" fill="none" />
      <path id={`${id}b`} d="M 50 72 Q 320 146 590 72" fill="none" />
      <path d="M 14 4 Q 320 88 626 4" fill="none" stroke="currentColor" strokeWidth="1.500" />
      <g fill="currentColor" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="600">
        <text fontSize="46">
          <textPath href={`#${id}a`} startOffset="50%">
            Blackjack pays {rules.payout.replace(":", " to ")}
          </textPath>
        </text>
        <text fontSize="25">
          <textPath href={`#${id}b`} startOffset="50%">
            Dealer {rules.h17 ? "hits soft 17" : "stands on all 17s"}, insurance pays 2 to 1
          </textPath>
        </text>
      </g>
    </svg>
  );
}

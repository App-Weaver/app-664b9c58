"use client";

import { useEffect, useState, type ReactNode } from "react";
import { decksLeft, type Hand, type Table } from "@/lib/bj/engine";
import { PlayingCard, totalLabel } from "./cards";
import { Button, cx } from "./ui";

export const STEP_MS = { normal: 180, fast: 110, turbo: 0 } as const;

/** Turns the dealer's cards over one at a time once the round is decided. */
export function useReveal(key: string, cards: number, hidden: boolean, stepMs: number) {
  const [state, setState] = useState({ key: "", n: 1 });
  const target = hidden || cards === 0 ? Math.min(1, cards) : cards;
  const n = stepMs === 0 ? target : Math.min(state.key === key ? state.n : 1, target);
  useEffect(() => {
    if (n >= target) return;
    const id = setTimeout(() => setState({ key, n: n + 1 }), n === 1 ? stepMs * 1.6 : stepMs * 1.8);
    return () => clearTimeout(id);
  }, [key, n, target, stepMs]);
  return { shown: n, finished: !hidden && n >= cards, skip: () => setState({ key, n: cards }) };
}

export function DealerHand({ table, shown, step }: { table: Table; shown: number; step: number }) {
  if (!table.dealer.length) return <div className="h-[6.6em]" />;
  const up = table.dealer.slice(0, shown);
  return (
    <div role="group" aria-label={`Dealer shows ${totalLabel(up)}`} className="flex flex-col items-center gap-1.5">
      <div className="flex">
        <PlayingCard key={`${table.round}-up`} card={table.dealer[0]} delay={step} />
        {shown < 2 ? (
          <PlayingCard key={`${table.round}-hole`} card={-1} delay={step * 3} className="-ml-[1em]" />
        ) : (
          table.dealer.slice(1, shown).map((c, i) => (
            <PlayingCard key={`${table.round}-d${i}`} card={c} anim={i === 0 ? "flip" : "deal"} className={shown > 5 ? "-ml-[2.6em]" : "-ml-[1em]"} />
          ))
        )}
      </div>
      <span className="rounded-md bg-ink/70 px-2 font-display text-xl leading-tight font-semibold">{totalLabel(up)}</span>
    </div>
  );
}

export const handSize = (n: number) =>
  n <= 1 ? "text-[17px] lg:text-[23px]" : n === 2 ? "text-[15px] lg:text-[20px]" : "text-[12px] lg:text-[17px]";

export function announce(table: Table, hands: Hand[], finished: boolean): string {
  if (!hands.length || !table.dealer.length) return "Place your bet.";
  const mine = hands.map((h, i) => `${hands.length > 1 ? `Hand ${i + 1}: ` : "You have "}${totalLabel(h.cards)}${finished && h.outcome ? `, ${h.outcome}` : ""}`).join(". ");
  if (!finished) return `${mine}. Dealer shows ${totalLabel([table.dealer[0]])}.`;
  return `Dealer has ${totalLabel(table.dealer)}. ${mine}. About ${decksLeft(table)} decks left.`;
}

export function TableShell({
  top,
  left,
  right,
  children,
  controls,
  live,
}: {
  top: ReactNode;
  left: ReactNode;
  right: ReactNode;
  children: ReactNode;
  controls: ReactNode;
  live: string;
}) {
  const [open, setOpen] = useState({ left: true, right: true });
  return (
    <div
      className="relative grid h-dvh w-full flex-none grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden lg:grid-cols-[var(--l)_minmax(0,1fr)_var(--r)]"
      style={{ "--l": open.left ? "17rem" : "0rem", "--r": open.right ? "22rem" : "0rem" } as React.CSSProperties}
    >
      <aside aria-label="Shoe" className={cx("scroll-slim hidden min-h-0 overflow-y-auto", open.left && "lg:block")}>
        <div className="space-y-6 p-5">{left}</div>
      </aside>
      <div className="felt relative col-start-1 flex min-h-0 min-w-0 flex-col overflow-hidden lg:col-start-2">
        <div className="flex h-14 flex-none items-center gap-2 px-2 pt-[env(safe-area-inset-top)] sm:px-4">
          <Button
            tone="quiet"
            className="hidden px-3 text-sm lg:inline-flex"
            aria-expanded={open.left}
            onClick={() => setOpen((o) => ({ ...o, left: !o.left }))}
          >
            {open.left ? "Hide shoe" : "Show shoe"}
          </Button>
          {top}
          <Button
            tone="quiet"
            className="hidden px-3 text-sm lg:inline-flex"
            aria-expanded={open.right}
            onClick={() => setOpen((o) => ({ ...o, right: !o.right }))}
          >
            {open.right ? "Hide log" : "Show log"}
          </Button>
        </div>
        {children}
        <div className="mx-auto w-full max-w-md flex-none px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex min-h-[11.6rem] flex-col justify-end">{controls}</div>
        </div>
      </div>
      <aside aria-label="Hand log" className={cx("scroll-slim hidden min-h-0 overflow-y-auto lg:col-start-3", open.right && "lg:block")}>
        <div className="p-5">{right}</div>
      </aside>
      <p role="status" aria-live="polite" className="sr-only">
        {live}
      </p>
    </div>
  );
}

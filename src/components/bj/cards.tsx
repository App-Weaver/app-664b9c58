"use client";

import { cardName, handTotal, rankLabel, suitIndex, suitLabel } from "@/lib/bj/cards";
import type { Hand, Outcome } from "@/lib/bj/engine";
import { prefsStore } from "@/lib/stores";
import { cx, signed } from "./ui";

const TWO = ["ink", "red", "ink", "red"];
const FOUR = ["ink", "red", "green", "blue"];

export function PlayingCard({ card, delay = 0, anim = "deal", className }: { card: number; delay?: number; anim?: "deal" | "flip" | "none"; className?: string }) {
  const { fourColor } = prefsStore.use();
  const motion = anim === "deal" ? "anim-deal" : anim === "flip" ? "anim-flip" : "";
  const style = delay ? { animationDelay: `${delay}ms` } : undefined;
  if (card < 0) return <div role="img" aria-label={cardName(card)} className={cx("pcard pcard-back", motion, className)} style={style} />;
  return (
    <div
      role="img"
      aria-label={cardName(card)}
      data-suit={(fourColor ? FOUR : TWO)[suitIndex(card)]}
      className={cx("pcard", motion, className)}
      style={style}
    >
      <span aria-hidden className="absolute top-[0.18em] left-[0.3em] flex flex-col items-center leading-none">
        <span className="text-[1.65em] leading-[0.95] tracking-tight">{rankLabel(card)}</span>
        <span className="text-[1.15em] leading-none">{suitLabel(card)}</span>
      </span>
      <span aria-hidden className="absolute right-[0.25em] bottom-[0.2em] text-[2.4em] leading-none">
        {suitLabel(card)}
      </span>
    </div>
  );
}

export const totalLabel = (cards: number[]) => {
  const { total, soft } = handTotal(cards);
  return soft && total < 21 ? `${total - 10}/${total}` : String(total);
};

const OUTCOMES: Record<Outcome, string> = {
  win: "Win",
  lose: "Lose",
  push: "Push",
  blackjack: "Blackjack",
  bust: "Bust",
  surrender: "Surrendered",
};

export function OutcomeTag({ hand }: { hand: Hand }) {
  if (!hand.outcome) return null;
  const net = hand.net ?? 0;
  return (
    <span
      className={cx(
        "anim-pop inline-block rounded-md px-2 py-0.5 font-display text-lg leading-tight font-semibold whitespace-nowrap",
        net > 0 ? "bg-cut text-ink" : net < 0 ? "bg-ink/80 text-bad" : "bg-chalk text-ink",
      )}
    >
      {OUTCOMES[hand.outcome]} {net !== 0 && signed(net)}
    </span>
  );
}

/** A burst of chips-coloured specks behind a win. */
export function Sparks({ count = 14 }: { count?: number }) {
  return (
    <span aria-hidden className="pointer-events-none absolute top-1/2 left-1/2">
      {Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.2;
        const reach = 60 + (i % 4) * 22;
        return (
          <span
            key={i}
            className={cx("spark absolute size-2 rounded-full", i % 3 === 0 ? "bg-white" : "bg-cut")}
            style={{ "--dx": `${Math.cos(angle) * reach}px`, "--dy": `${Math.sin(angle) * reach}px` } as React.CSSProperties}
          />
        );
      })}
    </span>
  );
}

export function HandView({
  hand,
  active,
  dim,
  showOutcome,
  round,
  step = 0,
  label,
}: {
  hand: Hand;
  active?: boolean;
  dim?: boolean;
  showOutcome: boolean;
  round: number;
  /** Milliseconds between opening cards. */
  step?: number;
  label: string;
}) {
  const busted = handTotal(hand.cards).total > 21;
  return (
    <div
      role="group"
      aria-label={`${label}, total ${totalLabel(hand.cards)}`}
      className={cx("relative flex flex-col items-center gap-1.5 transition-opacity duration-200", dim && "opacity-55")}
    >
      <div className={cx("relative flex rounded-[0.7em] p-1 transition-shadow duration-200", active && "shadow-[0_0_0_3px_var(--color-cut)]", busted && "anim-shake")}>
        {hand.cards.map((c, i) => (
          <PlayingCard
            key={`${round}-${i}-${c}`}
            card={c}
            delay={!hand.fromSplit && i < 2 ? i * 2 * step : 0}
            className={i > 0 ? (hand.cards.length > 5 ? "-ml-[2.75em]" : "-ml-[2.1em]") : ""}
          />
        ))}
        {showOutcome && hand.net !== undefined && hand.net > 0 && <Sparks count={hand.outcome === "blackjack" ? 22 : 12} />}
      </div>
      <div className="flex min-h-7 items-center gap-2">
        <span className="rounded-md bg-ink/70 px-2 font-display text-xl leading-tight font-semibold">{totalLabel(hand.cards)}</span>
        {showOutcome && hand.outcome ? (
          <OutcomeTag hand={hand} />
        ) : (
          <span className="text-sm font-medium text-chalk/85">
            {hand.bet}
            {hand.doubled ? " doubled" : ""}
          </span>
        )}
      </div>
    </div>
  );
}

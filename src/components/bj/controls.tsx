"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { Action } from "@/lib/bj/engine";
import type { Play, Quiz } from "@/lib/bj/session";
import { ACTION_NAMES } from "@/lib/bj/strategy";
import { feel } from "@/lib/feel";
import { PlayingCard, totalLabel } from "./cards";
import { Button, cx, signed } from "./ui";

export const CHIPS = [1, 2, 5, 10, 25, 50, 100];
const CHIP_COLORS: Record<number, string> = {
  1: "#eef1ec",
  2: "#f0a8b8",
  5: "#c4242b",
  10: "#2469c9",
  25: "#1d8a4c",
  50: "#e08a1e",
  100: "#15201b",
};

/** One keyboard handler per control bar. Ignores typing and open dialogs. */
export function useKeys(handler: (key: string) => boolean) {
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const el = e.target as HTMLElement | null;
    if (el?.closest("input, textarea, select") || document.querySelector("dialog[open]")) return;
    const key = e.key === " " ? "Enter" : e.key;
    if (key === "Enter" && el?.closest("button, a")) return;
    if (handler(key.length === 1 ? key.toLowerCase() : key)) e.preventDefault();
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

const KEY_FOR: Record<Action, string> = { H: "h", S: "s", D: "d", P: "p", R: "r" };

export function ActionBar({ legal, hint, onAct }: { legal: Action[]; hint?: Play | null; onAct: (a: Action) => void }) {
  useKeys((key) => {
    const a = (Object.keys(KEY_FOR) as Action[]).find((x) => KEY_FOR[x] === key);
    if (!a || !legal.includes(a)) return false;
    feel.press();
    onAct(a);
    return true;
  });
  const button = (a: Action, className: string) => (
    <button
      key={a}
      type="button"
      disabled={!legal.includes(a)}
      aria-keyshortcuts={KEY_FOR[a]}
      onClick={() => {
        feel.press();
        onAct(a);
      }}
      className={cx(
        "relative rounded-2xl font-display font-semibold transition duration-150 ease-out select-none active:scale-95 disabled:pointer-events-none disabled:opacity-30",
        hint === a && "shadow-[0_0_0_3px_var(--color-felt),0_0_0_6px_var(--color-cut)]",
        className,
      )}
    >
      {ACTION_NAMES[a]}
      <kbd aria-hidden className="absolute top-1 right-2 hidden font-sans text-xs font-medium opacity-60 lg:block">
        {a}
      </kbd>
    </button>
  );
  return (
    <div className="anim-rise">
      {hint && <p className="mb-1 text-center text-sm font-medium text-cut">Hint: {ACTION_NAMES[hint]}</p>}
      <div className="grid grid-cols-3 gap-2 pt-1.5">
        {button("D", "h-14 translate-y-0.5 bg-white/14 text-xl hover:bg-white/20")}
        {button("P", "h-14 -translate-y-1.5 bg-white/14 text-xl hover:bg-white/20")}
        {button("R", "h-14 translate-y-0.5 bg-white/14 text-xl hover:bg-white/20")}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {button("S", "h-[4.25rem] bg-chalk text-2xl text-ink hover:bg-white")}
        {button("H", "h-[4.25rem] bg-cut text-2xl text-ink hover:brightness-105")}
      </div>
    </div>
  );
}

export function InsuranceBar({ stake, hint, onAnswer }: { stake: number; hint?: Play | null; onAnswer: (take: boolean) => void }) {
  useKeys((key) => {
    if (key !== "y" && key !== "n") return false;
    feel.press();
    onAnswer(key === "y");
    return true;
  });
  return (
    <div className="anim-rise">
      <p className="mb-2 text-center font-medium">
        Dealer shows an ace. Insure for {stake}?{hint && <span className="text-cut"> Hint: {hint === "Y" ? "take it" : "decline"}</span>}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button className="h-[4.25rem] text-lg" onClick={() => onAnswer(true)} aria-keyshortcuts="y">
          Insure
        </Button>
        <Button tone="chalk" className="h-[4.25rem] text-lg" onClick={() => onAnswer(false)} aria-keyshortcuts="n">
          No insurance
        </Button>
      </div>
    </div>
  );
}

export function BetBar({
  bankroll,
  last,
  verb,
  onBet,
  onSkip,
}: {
  bankroll: number;
  last: number;
  verb: string;
  onBet: (n: number) => void;
  onSkip?: () => void;
}) {
  const max = Math.floor(Math.min(500, bankroll));
  const [choice, setChoice] = useState(last || 5);
  const bet = Math.min(Math.max(1, choice), max);
  const pick = (n: number) => {
    feel.chip();
    setChoice(Math.min(Math.max(1, n), max));
  };
  useKeys((key) => {
    const chip = CHIPS[Number(key) - 1];
    if (/^[1-5]$/.test(key) && chip) {
      pick(chip);
      return true;
    }
    if (key !== "Enter") return false;
    onBet(bet);
    return true;
  });
  return (
    <div className="anim-rise">
      <div className="grid grid-cols-7 gap-0.5" role="group" aria-label="Chip values">
        {CHIPS.map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`Bet ${n}`}
            aria-pressed={bet === n}
            disabled={n > max}
            onClick={() => pick(n)}
            className="flex h-13 items-center justify-center rounded-full transition duration-150 ease-settle active:scale-90 disabled:opacity-30"
          >
            <span
              className={cx(
                "flex size-11 items-center justify-center rounded-full border-[3px] border-dashed border-white/80 font-display text-lg font-semibold shadow-[0_2px_5px_rgb(0_0_0/0.35)] transition duration-150 ease-settle",
                bet === n && "-translate-y-1 outline-3 outline-offset-2 outline-cut",
                n <= 2 ? "border-ink/40 text-ink" : "text-white",
              )}
              style={{ background: CHIP_COLORS[n] }}
            >
              {n}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-[1fr_1fr_3rem_3rem] gap-2">
        <Button className="px-2" disabled={!last || last > max || bet === last} onClick={() => pick(last)}>
          Repeat{last ? ` ${last}` : ""}
        </Button>
        <Button className="px-2" disabled={bet * 2 > max} onClick={() => pick(bet * 2)}>
          Double bet
        </Button>
        <Button className="px-0 text-xl" aria-label="Bet one less" disabled={bet <= 1} onClick={() => pick(bet - 1)}>
          −
        </Button>
        <Button className="px-0 text-xl" aria-label="Bet one more" disabled={bet >= max} onClick={() => pick(bet + 1)}>
          +
        </Button>
      </div>
      <div className="mt-2 flex gap-2">
        {onSkip && (
          <Button className="h-[3.75rem]" onClick={onSkip}>
            Sit out
          </Button>
        )}
        <Button tone="cut" className="h-[3.75rem] flex-1 font-display text-2xl" onClick={() => onBet(bet)} aria-keyshortcuts="Enter Space">
          {verb} {bet}
        </Button>
      </div>
    </div>
  );
}

export function QuizPad({ quiz, onAnswer }: { quiz: Quiz; onAnswer: (v: number | string) => void }) {
  const [text, setText] = useState("");
  const isIndex = quiz.kind === "index";
  const push = (d: string) => setText((t) => (t.replace("-", "").length >= 2 ? t : t + d));
  const flip = () => setText((t) => (t.startsWith("-") ? t.slice(1) : `-${t}`));
  const ready = /\d/.test(text);
  useKeys((key) => {
    if (quiz.kind === "index") {
      const play = quiz.options.find((o) => o.toLowerCase() === key);
      if (play) onAnswer(play);
      return Boolean(play);
    }
    if (/^\d$/.test(key)) push(key);
    else if (key === "-") flip();
    else if (key === "Backspace") setText((t) => t.slice(0, -1));
    else if (key === "Enter" && ready) onAnswer(Number(text));
    else return false;
    return true;
  });

  if (isIndex) {
    return (
      <div className="anim-rise">
        <div className="mb-3 flex items-center justify-center gap-5 text-[11px]">
          {quiz.id !== "ins" && (
            <div className="flex">
              <PlayingCard card={quiz.cards[0]} anim="flip" />
              <PlayingCard card={quiz.cards[1]} anim="flip" className="-ml-[2em]" />
            </div>
          )}
          <div className="text-center text-base">
            <p className="font-display text-xl font-semibold">
              {quiz.id === "ins" ? "Insurance" : `${totalLabel(quiz.cards)} against`}
            </p>
            <p className="font-medium text-cut">True count {signed(quiz.tc)}</p>
          </div>
          <PlayingCard card={quiz.up} anim="flip" />
        </div>
        <div className="grid grid-flow-col auto-cols-fr gap-2">
          {quiz.options.map((o) => (
            <Button key={o} tone="chalk" className="h-15 px-1" onClick={() => onAnswer(o)}>
              {ACTION_NAMES[o]}
            </Button>
          ))}
        </div>
      </div>
    );
  }
  const key = (label: string, onClick: () => void, name = label) => (
    <Button key={label} aria-label={name} className="px-0 text-xl" onClick={onClick}>
      {label}
    </Button>
  );
  return (
    <div className="anim-rise">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="font-display text-xl font-semibold">{quiz.kind === "rc" ? "Running count?" : "True count?"}</p>
        <output aria-live="polite" className="min-w-20 rounded-xl bg-black/35 px-4 py-1.5 text-center font-display text-3xl font-semibold">
          {text ? text.replace("-", "−") : "?"}
        </output>
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((d) => key(d, () => push(d)))}
        {key("+/−", flip, "Change sign")}
        {key("Del", () => setText((t) => t.slice(0, -1)), "Delete digit")}
        <Button tone="cut" className="col-span-3" disabled={!ready} onClick={() => onAnswer(Number(text))}>
          Check
        </Button>
      </div>
    </div>
  );
}

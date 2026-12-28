"use client";

import { newSalt, shoeCommitment, shuffledShoe } from "@/lib/bj/cards";
import { START_BANKROLL, type Rules } from "@/lib/bj/rules";
import { createSession, isOver, summarize, type Session, type ShoeResult } from "@/lib/bj/session";
import { api, RequestError } from "@/lib/client-api";
import { localDateKey } from "@/lib/dates";
import {
  bankStore,
  dailyDoneStore,
  historyStore,
  nameStore,
  outboxStore,
  prefsStore,
  sessionsStore,
  type SoloMode,
} from "@/lib/stores";

type RunStart = { id: string; rules: Rules; shoe: number[]; salt: string; commit: string; bankroll: number; quiz?: boolean };

export const saveSession = (s: Session) => sessionsStore.set((all) => ({ ...all, [s.mode]: s }));

/** Open a fresh shoe for a mode, replacing whatever was in that slot. */
export async function startSolo(mode: SoloMode): Promise<void> {
  const prefs = prefsStore.get();
  if (mode === "ranked" || mode === "daily") {
    const dateKey = localDateKey();
    try {
      const run = await api<RunStart>("/api/runs", {
        body: { kind: mode, rules: prefs.rules, quiz: prefs.quiz, date: dateKey, name: nameStore.get() || undefined },
      });
      saveSession(
        createSession({ ...run, mode, runId: run.id, dateKey: mode === "daily" ? dateKey : undefined }),
      );
      return;
    } catch (error) {
      if (error instanceof RequestError && error.code === "already_played") dailyDoneStore.set(dateKey);
      const canGoLocal = mode === "ranked" && error instanceof RequestError && (error.status === 0 || error.status >= 500);
      if (!canGoLocal) throw error;
    }
  }
  const shoe = shuffledShoe(prefs.rules.decks);
  const salt = newSalt();
  const current = sessionsStore.get()[mode]?.table;
  const bank = current && (current.phase === "settled" || current.phase === "betting") ? current.seats[0]!.bankroll : bankStore.get();
  saveSession(
    createSession({
      id: crypto.randomUUID(),
      mode,
      rules: prefs.rules,
      shoe,
      salt,
      commit: await shoeCommitment(shoe, salt),
      bankroll: mode === "ranked" || bank < 25 ? START_BANKROLL : bank,
      quiz: prefs.quiz,
    }),
  );
}

export function addResult(result: ShoeResult) {
  historyStore.set((h) => (h.some((x) => x.id === result.id) ? h : [...h, result].slice(-500)));
}

export function finishSession(s: Session) {
  if (!isOver(s)) return;
  const result = summarize(s);
  addResult(result);
  if (s.mode === "practice" || s.mode === "drill") bankStore.set(s.table.seats[0]!.bankroll);
  if (s.mode === "daily" && s.dateKey) {
    dailyDoneStore.set(s.dateKey);
    window.dispatchEvent(new CustomEvent("bj:daily", { detail: { result, dateKey: s.dateKey } }));
  }
  if (s.runId) {
    const entry = { runId: s.runId, ops: s.ops };
    outboxStore.set((o) => [...o.filter((x) => x.runId !== entry.runId), entry]);
  }
}

let flushing: Promise<boolean> | null = null;

/** Send finished runs to the board. Resolves true when nothing is left waiting. */
export function flushOutbox(): Promise<boolean> {
  flushing ??= (async () => {
    for (const entry of outboxStore.get()) {
      try {
        await api(`/api/runs/${entry.runId}`, { body: { ops: entry.ops } });
      } catch (error) {
        const retry = !(error instanceof RequestError) || error.status === 0 || error.status >= 500 || error.status === 429;
        if (retry) return false;
      }
      outboxStore.set((o) => o.filter((x) => x.runId !== entry.runId));
    }
    return true;
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

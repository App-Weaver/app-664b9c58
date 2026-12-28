"use client";

import { useSyncExternalStore } from "react";
import type { Op, Session, ShoeResult } from "@/lib/bj/session";
import { START_BANKROLL } from "@/lib/bj/rules";
import { DEFAULT_PREFS, sanitizePrefs, type Prefs } from "@/lib/prefs";
import { localDateKey } from "@/lib/dates";

type Store<T> = {
  get(): T;
  set(next: T | ((prev: T) => T)): void;
  use(): T;
};

/** A value mirrored to localStorage. Reads as the fallback during server rendering. */
function createStore<T>(key: string, fallback: T, parse: (raw: unknown) => T = (raw) => raw as T): Store<T> {
  let value = fallback;
  let loaded = false;
  const listeners = new Set<() => void>();
  const get = () => {
    if (!loaded && typeof window !== "undefined") {
      loaded = true;
      try {
        const raw = window.localStorage.getItem(key);
        if (raw !== null) value = parse(JSON.parse(raw));
      } catch {
        value = fallback;
      }
    }
    return value;
  };
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  return {
    get,
    set(next) {
      value = typeof next === "function" ? (next as (prev: T) => T)(get()) : next;
      loaded = true;
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // Storage can be full or blocked; play continues in memory.
      }
      listeners.forEach((fn) => fn());
    },
    use: () => useSyncExternalStore(subscribe, get, () => fallback),
  };
}

export type SoloMode = Session["mode"];
export type Profile = { id: string; signedIn: boolean; name: string | null; online: boolean };

export const prefsStore = createStore<Prefs>("bj.prefs", DEFAULT_PREFS, sanitizePrefs);
export const sessionsStore = createStore<Partial<Record<SoloMode, Session>>>("bj.sessions", {});
export const historyStore = createStore<ShoeResult[]>("bj.history", []);
export const bankStore = createStore<number>("bj.bank", START_BANKROLL);
export const nameStore = createStore<string>("bj.name", "");
export const dailyDoneStore = createStore<string>("bj.daily", "");
export const outboxStore = createStore<{ runId: string; ops: Op[] }[]>("bj.outbox", []);
export const roomStore = createStore<string>("bj.room", "");
const tokenStore = createStore<string>("bj.token", "");

export function playerToken(): string {
  let token = tokenStore.get();
  if (!token) {
    const bytes = crypto.getRandomValues(new Uint8Array(20));
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    tokenStore.set(token);
  }
  return token;
}

const noop = () => () => {};
/** False until the browser has taken over, so saved state never mismatches server HTML. */
export const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

function subscribeToday(fn: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const arm = () => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = setTimeout(() => {
      fn();
      arm();
    }, midnight.getTime() - now.getTime() + 50);
  };
  arm();
  window.addEventListener("focus", fn);
  document.addEventListener("visibilitychange", fn);
  return () => {
    clearTimeout(timer);
    window.removeEventListener("focus", fn);
    document.removeEventListener("visibilitychange", fn);
  };
}
/** Today's local date key; updates itself at local midnight and when the tab regains focus. */
export const useToday = () => useSyncExternalStore(subscribeToday, localDateKey, () => "");

export const setPrefs = (patch: Partial<Prefs>) => prefsStore.set((p) => ({ ...p, ...patch }));

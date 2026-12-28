"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { ShoeResult } from "@/lib/bj/session";
import { api } from "@/lib/client-api";
import { sanitizePrefs, type Prefs } from "@/lib/prefs";
import { flushOutbox } from "@/lib/solo";
import { historyStore, nameStore, prefsStore, type Profile } from "@/lib/stores";

let profile: Profile | null = null;
const listeners = new Set<() => void>();
const publish = (next: Profile) => {
  profile = next;
  listeners.forEach((fn) => fn());
};

export const useProfile = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => profile,
    () => null,
  );

export async function saveDisplayName(name: string): Promise<string> {
  const saved = await api<{ name: string }>("/api/me", { method: "PUT", body: { name } });
  nameStore.set(saved.name);
  if (profile) publish({ ...profile, name: saved.name });
  return saved.name;
}

async function syncStats() {
  const { results } = await api<{ results: ShoeResult[] }>("/api/stats", { body: { results: historyStore.get().slice(-300) } });
  historyStore.set((local) => {
    const byId = new Map([...results, ...local].map((r) => [r.id, r]));
    return [...byId.values()].sort((a, b) => a.at - b.at).slice(-500);
  });
}

/** Load who is playing, bring account data in, and keep it saved. */
export function useAccountSync() {
  const prefs = prefsStore.use();
  const shoes = historyStore.use().length;
  const current = useProfile();
  const adopted = useRef<Prefs | null>(null);

  useEffect(() => {
    void api<Profile & { prefs: Prefs | null }>("/api/me")
      .then((me) => {
        if (me.name) nameStore.set(me.name);
        if (me.signedIn) {
          if (me.prefs) prefsStore.set(sanitizePrefs(me.prefs));
          adopted.current = me.prefs ? prefsStore.get() : ({} as Prefs);
        }
        publish({ id: me.id, signedIn: me.signedIn, name: me.name, online: me.online });
      })
      .catch(() => {
        // Solo play works without the server.
      });
    void flushOutbox();
    const retry = () => void flushOutbox();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);

  const signedIn = Boolean(current?.signedIn && current.online);
  useEffect(() => {
    if (signedIn) void syncStats().catch(() => {});
  }, [signedIn, shoes]);

  useEffect(() => {
    if (!signedIn || !adopted.current || adopted.current === prefs) return;
    const id = setTimeout(() => {
      adopted.current = prefs;
      void api("/api/me", { method: "PUT", body: { prefs } }).catch(() => {});
    }, 800);
    return () => clearTimeout(id);
  }, [prefs, signedIn]);
}

"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { RoomAction, RoomView } from "@/lib/bj/room";
import { api, errorText, RequestError } from "@/lib/client-api";

type State = {
  view: RoomView | null;
  /** Server clock minus this device's clock. */
  skew: number;
  offline: boolean;
  /** Set when polling has stopped for good: not a member, removed, or no such room. */
  stopped: { code: string; message: string } | null;
};

const IDLE: State = { view: null, skew: 0, offline: false, stopped: null };

export function useRoom(code: string) {
  const [state, setState] = useState<State>(IDLE);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const version = useRef(0);

  const accept = useCallback((view: RoomView) => {
    if (view.version < version.current) return;
    version.current = view.version;
    setState({ view, skew: view.now - Date.now(), offline: false, stopped: null });
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    version.current = 0;
    void (async () => {
      let failures = 0;
      while (!abort.signal.aborted) {
        try {
          const r = await api<RoomView | { unchanged: true }>(`/api/rooms/${code}?v=${version.current}`, { signal: abort.signal });
          if (abort.signal.aborted) return;
          failures = 0;
          if ("unchanged" in r) setState((s) => (s.offline ? { ...s, offline: false } : s));
          else accept(r);
        } catch (e) {
          if (abort.signal.aborted) return;
          if (e instanceof RequestError && (e.status === 403 || e.status === 404)) {
            const stopped = { code: e.code, message: e.message };
            setState((s) => ({ ...s, view: null, offline: false, stopped }));
            return;
          }
          if (e instanceof RequestError && e.code === "db_unconfigured") {
            const stopped = { code: e.code, message: e.message };
            setState((s) => ({ ...s, stopped }));
            return;
          }
          failures++;
          setState((s) => ({ ...s, offline: true }));
          await new Promise((r) => setTimeout(r, Math.min(5000, 400 * 2 ** failures)));
        }
      }
    })();
    return () => abort.abort();
  }, [code, attempt, accept]);

  const send = useCallback(
    async (action: RoomAction): Promise<boolean> => {
      setBusy(true);
      setError("");
      try {
        const r = await api<RoomView | { left: true }>(`/api/rooms/${code}`, { body: action });
        if ("left" in r) return true;
        accept(r);
        if (action.type === "join") setAttempt((n) => n + 1);
        return true;
      } catch (e) {
        setError(errorText(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [code, accept],
  );

  return { ...state, busy, error, send };
}

function subscribeClock(fn: () => void) {
  const id = setInterval(fn, 250);
  return () => clearInterval(id);
}
const clock = () => Math.floor(Date.now() / 250) * 250;
export const useClock = () => useSyncExternalStore(subscribeClock, clock, () => 0);

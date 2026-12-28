"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BlackjackApp } from "@/components/bj/app";
import { evAccuracy, type ShoeResult } from "@/lib/bj/session";
import {
  createHubBridge,
  isEmbeddedInHub,
  setHubAuthToken,
  type HubAuthSession,
} from "@/lib/hub-bridge";
import { HubNavigationProvider } from "./navigation";

export function HubApp() {
  const [pathname, setPathname] = useState("/");
  const [hubSession, setHubSession] = useState<HubAuthSession | null>(null);
  const embedded = useMemo(() => isEmbeddedInHub(), []);
  const bridgeRef = useRef<ReturnType<typeof createHubBridge> | null>(null);

  useEffect(() => {
    let active = true;
    const bridge = createHubBridge({
      onAuthChange(session) {
        if (!active) return;
        setHubAuthToken(session?.accessToken ?? null);
        setHubSession(session);
      },
    });
    bridgeRef.current = bridge;

    void bridge.getAuthSession().then((session) => {
      if (!active) return;
      setHubAuthToken(session?.accessToken ?? null);
      setHubSession(session);
    });

    const onDaily = (event: Event) => {
      const { result, dateKey } = (event as CustomEvent<{ result: ShoeResult; dateKey: string }>).detail;
      const accuracy = evAccuracy(result) ?? 0;
      void bridge.reportProgress({
        date: dateKey,
        status: "solved",
        summaryNote: `${accuracy.toFixed(1)}% EV accuracy, ${result.net} units`,
        metrics: { score: Math.round(accuracy * 10), moves: result.hands },
        updatedAt: new Date(result.at).toISOString(),
      });
    };
    window.addEventListener("bj:daily", onDaily);

    return () => {
      active = false;
      window.removeEventListener("bj:daily", onDaily);
      bridge.destroy();
      bridgeRef.current = null;
    };
  }, []);

  const navigate = useCallback((href: string) => {
    const [rawPath = "/"] = href.split("?");
    setPathname(rawPath || "/");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }, []);

  return (
    <HubNavigationProvider value={navigate}>
      {pathname === "/auth" ? (
        <main className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-sm">
            {hubSession
              ? `Signed in via Game Hub as ${hubSession.user.name || hubSession.user.email}. Manage your account from the Game Hub lobby.`
              : "Sign in from the Game Hub lobby to sync your progress across devices."}
          </p>
          <div className="flex items-center gap-2">
            {embedded && (
              <button
                type="button"
                onClick={() => bridgeRef.current?.exitToHub()}
                className="rounded-lg border px-4 py-2 text-sm font-medium"
              >
                Open Game Hub Lobby
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate("/")}
              className="rounded-lg border px-4 py-2 text-sm font-medium"
            >
              Back
            </button>
          </div>
        </main>
      ) : (
        <BlackjackApp key={hubSession?.user.id ?? "guest"} />
      )}
    </HubNavigationProvider>
  );
}

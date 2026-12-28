"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useAccountSync } from "@/lib/profile";
import { feltUnlocked } from "@/lib/progress";
import { historyStore, prefsStore, sessionsStore, useHydrated, type SoloMode } from "@/lib/stores";
import { Boards } from "./boards";
import { Home } from "./home";
import { RoomScreen, RoomsEntry } from "./room-screen";
import { SoloGame } from "./solo-game";
import { Stats } from "./stats";

function subscribeHash(fn: () => void) {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
}
const useView = () => useSyncExternalStore(subscribeHash, () => window.location.hash.slice(1), () => "");
const go = (view: string) => {
  window.location.hash = view;
  window.scrollTo(0, 0);
};

/** The whole game. Views live in the URL hash so Back works in the browser and in the bundled hub build. */
export function BlackjackApp({ roomCode }: { roomCode?: string }) {
  const ready = useHydrated();
  const view = useView();
  const prefs = prefsStore.use();
  const history = historyStore.use();
  useAccountSync();

  const felt = feltUnlocked(prefs.felt, history) ? prefs.felt : "pine";
  useEffect(() => {
    document.documentElement.dataset.felt = felt;
    document.documentElement.dataset.speed = prefs.speed;
  }, [felt, prefs.speed]);

  const home = () => go("home");
  const play = (mode: SoloMode) => {
    const s = sessionsStore.get()[mode];
    if (s?.table.phase === "settled" && s.table.last) sessionsStore.set((all) => ({ ...all, [mode]: undefined }));
    go(`play-${mode}`);
  };

  if (!ready && roomCode) return <div className="felt min-h-dvh w-full flex-none" />;
  if (view.startsWith("play-")) {
    const mode = view.slice(5);
    if (mode === "practice" || mode === "drill" || mode === "ranked" || mode === "daily") {
      return <SoloGame key={mode} mode={mode} onExit={home} onBoards={() => go("boards")} onRanked={() => play("ranked")} />;
    }
  }
  if (view === "stats") return <Stats onBack={home} onPractice={() => play("practice")} />;
  if (view === "boards") return <Boards onBack={home} onPlay={play} />;
  if (view === "rooms") return <RoomsEntry onBack={home} onOpen={(code) => go(`room-${code}`)} />;
  const code = view.startsWith("room-") ? view.slice(5).toUpperCase() : !view ? roomCode : undefined;
  if (code) return <RoomScreen key={code} code={code} onExit={home} />;
  return <Home go={go} />;
}

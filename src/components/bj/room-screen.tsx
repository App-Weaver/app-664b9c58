"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { activeHand, legalActions, runningCount, trueCount, upcard, type Seat } from "@/lib/bj/engine";
import { DEFAULT_ROOM, SEATS, type HintPolicy, type RoomSettings, type RoomView } from "@/lib/bj/room";
import { evAccuracy, pct, type Decision } from "@/lib/bj/session";
import { advise } from "@/lib/bj/strategy";
import { api, errorText } from "@/lib/client-api";
import { feel } from "@/lib/feel";
import { getHubApiBase } from "@/lib/hub-bridge";
import { addResult } from "@/lib/solo";
import { nameStore, prefsStore, roomStore } from "@/lib/stores";
import { useClock, useRoom } from "@/lib/use-room";
import { HandView, OutcomeTag, PlayingCard, totalLabel } from "./cards";
import { ActionBar, BetBar, InsuranceBar } from "./controls";
import { CountToggles, RulesForm, SettingsForm } from "./forms";
import { BreakdownSheet, FeedbackBadge, HandLog } from "./review";
import { CountStrip, FeltPrint, RuleBadges, ShoeBar, Tray } from "./shoe";
import { Page } from "./stats";
import { Verify } from "./summary";
import { DealerHand, STEP_MS, TableShell, announce, handSize, useReveal } from "./table-shell";
import { Button, Choice, NameForm, Notice, Sheet, Toggle, cx, percent, signed, units } from "./ui";

type Send = ReturnType<typeof useRoom>["send"];

export function RoomsEntry({ onBack, onOpen }: { onBack: () => void; onOpen: (code: string) => void }) {
  const name = nameStore.use();
  const prefs = prefsStore.use();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create(raw: string) {
    setBusy(true);
    setError("");
    try {
      const { code } = await api<{ code: string }>("/api/rooms", { body: { name: raw, settings: { ...DEFAULT_ROOM, rules: prefs.rules } } });
      nameStore.set(raw.trim());
      onOpen(code);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Page title="Play with friends" onBack={onBack}>
      <div className="grid gap-10 pt-2 sm:grid-cols-2">
        <section>
          <h2 className="mb-1 font-display text-2xl font-semibold">Join a table</h2>
          <p className="mb-4 text-chalk/85">Enter the 6-character code your host sent.</p>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const code = String(new FormData(e.currentTarget).get("code")).toUpperCase().replace(/[^A-Z0-9]/g, "");
              if (code.length === 6) onOpen(code);
              else setError("A room code has 6 letters or numbers.");
            }}
          >
            <label className="flex-1">
              <span className="mb-1.5 block text-sm font-medium">Room code</span>
              <input
                name="code"
                required
                maxLength={7}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                className="h-12 w-full rounded-xl bg-black/30 px-4 font-display text-2xl font-semibold uppercase"
              />
            </label>
            <Button type="submit" tone="chalk">
              Join
            </Button>
          </form>
        </section>
        <section>
          <h2 className="mb-1 font-display text-2xl font-semibold">Host a table</h2>
          <p className="mb-4 text-chalk/85">You set the rules, then share a link. Up to five play off one shoe.</p>
          <NameForm initial={name} label={busy ? "Opening…" : "Open a table"} busy={busy} onSave={(n) => void create(n)} />
        </section>
      </div>
      {error && (
        <p role="alert" className="anim-rise mt-6 font-medium text-bad">
          {error}
        </p>
      )}
    </Page>
  );
}

export function RoomScreen({ code, onExit }: { code: string; onExit: () => void }) {
  const room = useRoom(code);
  const name = nameStore.use();
  const { view, stopped } = room;
  const result = view?.result;
  const joined = Boolean(view);

  useEffect(() => {
    if (joined) roomStore.set(code);
  }, [joined, code]);
  useEffect(() => {
    if (stopped && stopped.code !== "db_unconfigured" && roomStore.get() === code) roomStore.set("");
  }, [stopped, code]);
  useEffect(() => {
    if (result && result.hands > 0) addResult(result);
  }, [result]);

  async function leave() {
    if (await room.send({ type: "leave" })) {
      roomStore.set("");
      onExit();
    }
  }

  if (!view) {
    return (
      <Page title={`Table ${code}`} onBack={onExit}>
        {stopped?.code === "not_member" ? (
          <div className="max-w-md space-y-4">
            <p className="text-chalk/85">Pick a name to sit down. You don&apos;t need an account.</p>
            <NameForm
              initial={name}
              label="Take a seat"
              busy={room.busy}
              onSave={(n) => {
                nameStore.set(n.trim());
                void room.send({ type: "join", name: n });
              }}
            />
            <Button
              disabled={room.busy || !name}
              onClick={() => void room.send({ type: "join", name, spectate: true })}
            >
              Just watch{name ? ` as ${name}` : ""}
            </Button>
            {room.error && (
              <p role="alert" className="font-medium text-bad">
                {room.error}
              </p>
            )}
          </div>
        ) : stopped ? (
          <Notice action={<Button onClick={onExit}>Home</Button>}>{stopped.message}</Notice>
        ) : (
          <p role="status">{room.offline ? "Can't reach the table. Retrying…" : "Finding the table…"}</p>
        )}
      </Page>
    );
  }

  const banner = room.offline ? "Connection lost. Reconnecting, your seat is held." : room.error;
  return (
    <>
      {banner && (
        <p role="alert" className="anim-rise fixed inset-x-3 top-16 z-40 mx-auto max-w-md rounded-xl bg-bad px-4 py-2.5 text-center font-medium text-ink shadow-lg">
          {banner}
        </p>
      )}
      {view.status === "live" && view.table ? (
        <LiveTable view={view} skew={room.skew} busy={room.busy} send={room.send} onLeave={() => void leave()} onHome={onExit} />
      ) : (
        <Lobby view={view} busy={room.busy} send={room.send} onLeave={() => void leave()} onHome={onExit} />
      )}
    </>
  );
}

function InviteButton({ code, className }: { code: string; className?: string }) {
  const [note, setNote] = useState("");
  async function share() {
    const url = `${getHubApiBase() || window.location.origin}/room/${code}`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: "Blackjack table", text: `Join my blackjack table ${code}`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setNote("Link copied");
      setTimeout(() => setNote(""), 2000);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setNote(url);
    }
  }
  return (
    <Button tone="chalk" className={className} onClick={() => void share()}>
      {note || "Share invite link"}
    </Button>
  );
}

const POLICY: Record<HintPolicy, string> = { off: "Off", choice: "Each player decides", on: "Always on" };

/** Edits apply locally at once and reach the table a moment later, so sliders stay smooth. */
function SettingsEditor({ initial, onSave }: { initial: RoomSettings; onSave: (s: RoomSettings) => void }) {
  const [settings, setSettings] = useState(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onChange = (patch: Partial<RoomSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onSave(next), 200);
  };
  return (
    <div>
      <Choice
        label="Turn timer"
        value={settings.timer}
        options={[0, 10, 20, 30, 45].map((value) => ({ value, label: value ? `${value} s` : "Off" }))}
        onChange={(timer) => onChange({ timer })}
      />
      <Choice
        label="Count overlays and hints"
        value={settings.hints}
        options={[
          { value: "off", label: "Off" },
          { value: "choice", label: "Player's choice" },
          { value: "on", label: "Always on" },
        ]}
        onChange={(hints) => onChange({ hints })}
      />
      <Choice
        label="Starting units"
        value={settings.bankroll}
        options={[200, 500, 1000, 5000].map((value) => ({ value, label: String(value) }))}
        onChange={(bankroll) => onChange({ bankroll })}
      />
      <RulesForm rules={settings.rules} onChange={(rules) => onChange({ rules })} />
    </div>
  );
}

function Roster({ view, busy, send }: { view: RoomView; busy: boolean; send: Send }) {
  const host = view.host === view.you;
  const me = view.members.find((m) => m.pid === view.you);
  const inHand = view.table && (view.table.phase === "playing" || view.table.phase === "insurance") && view.table.seats.some((s) => s?.pid === view.you && s.hands.length);
  const bank = (pid: string) => view.table?.seats.find((s) => s?.pid === pid)?.bankroll ?? view.settings.bankroll;
  const line = (m: RoomView["members"][number]) => (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3">
      <p className="min-w-0">
        <span className="font-semibold">{m.name}</span>
        <span className="text-sm text-chalk/80">
          {m.pid === view.you && " you"}
          {m.pid === view.host && " host"}
          {!m.online && " away"}
        </span>
        <span className="block text-sm text-chalk/80">
          {m.seat === null ? "Watching" : `${units(bank(m.pid))} units${view.status === "lobby" ? (m.ready ? ", ready" : ", not ready") : ""}`}
        </span>
      </p>
      {host && m.pid !== view.you && (
        <span className="flex">
          <Button tone="quiet" className="min-h-11 px-2 text-sm" disabled={busy} onClick={() => void send({ type: "host", pid: m.pid })}>
            Make host
          </Button>
          <Button tone="quiet" className="min-h-11 px-2 text-sm text-bad" disabled={busy} onClick={() => void send({ type: "kick", pid: m.pid })}>
            Remove
          </Button>
        </span>
      )}
    </div>
  );
  return (
    <div>
      <ol className="divide-y divide-white/12">
        {Array.from({ length: SEATS }, (_, i) => {
          const m = view.members.find((x) => x.seat === i);
          return (
            <li key={i} className="grid grid-cols-[1.5rem_1fr] items-center gap-2 py-1">
              <span className="font-display text-xl font-semibold text-chalk/70">{i + 1}</span>
              {m ? (
                line(m)
              ) : (
                <Button tone="quiet" className="min-h-12 justify-start px-0 text-chalk/75" disabled={busy || Boolean(inHand)} onClick={() => void send({ type: "seat", seat: i })}>
                  Open seat, sit here
                </Button>
              )}
            </li>
          );
        })}
      </ol>
      {view.members.some((m) => m.seat === null) && (
        <div className="mt-3">
          <h3 className="text-sm font-medium text-chalk/80">Watching</h3>
          {view.members
            .filter((m) => m.seat === null)
            .map((m) => (
              <div key={m.pid}>{line(m)}</div>
            ))}
        </div>
      )}
      {me?.seat !== null && (
        <Button className="mt-3 w-full" disabled={busy || Boolean(inHand)} onClick={() => void send({ type: "seat", seat: null })}>
          Stand up and watch
        </Button>
      )}
      {host && <Toggle label="Lock the table" hint="Nobody new can join" checked={view.locked} disabled={busy} onChange={(locked) => void send({ type: "lock", locked })} />}
    </div>
  );
}

const QUICK = ["Nice hand", "Great play", "Ouch", "Bad beat", "Shoe is hot"];

function Chat({ view, send }: { view: RoomView; send: Send }) {
  const list = useRef<HTMLUListElement>(null);
  const last = view.chat.at(-1)?.id;
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [last]);
  return (
    <div>
      <ul ref={list} className="scroll-slim max-h-72 min-h-20 space-y-2 overflow-y-auto" aria-live="polite">
        {view.chat.length === 0 && <li className="text-chalk/80">No messages yet.</li>}
        {view.chat.map((c) => (
          <li key={c.id} className="leading-snug break-words">
            <span className={cx("font-semibold", c.pid === view.you && "text-cut")}>{c.name}</span> {c.text}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {QUICK.map((q) => (
          <Button key={q} className="min-h-11 px-3 text-sm" onClick={() => void send({ type: "chat", text: q, quick: true })}>
            {q}
          </Button>
        ))}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const text = String(new FormData(form).get("text")).trim();
          if (text) void send({ type: "chat", text }).then((ok) => ok && form.reset());
        }}
      >
        <input name="text" aria-label="Message" maxLength={140} autoComplete="off" placeholder="Message the table" className="h-12 min-w-0 flex-1 rounded-xl bg-black/30 px-4 placeholder:text-chalk/65" />
        <Button type="submit">Send</Button>
      </form>
    </div>
  );
}

function Standings({ view }: { view: RoomView }) {
  if (!view.standings.length) return null;
  const rows = [...view.standings].sort((a, b) => b.net - a.net);
  const sharpest = [...view.standings].filter((s) => s.decisions > 0).sort((a, b) => (evAccuracy(b) ?? 0) - (evAccuracy(a) ?? 0))[0];
  return (
    <div>
      <table className="w-full border-collapse">
        <thead className="text-left text-sm text-chalk/80">
          <tr>
            <th scope="col" className="py-2 font-medium">Player</th>
            <th scope="col" className="py-2 text-right font-medium">Net</th>
            <th scope="col" className="py-2 text-right font-medium">EV</th>
            <th scope="col" className="py-2 text-right font-medium">Plays</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s, i) => (
            <tr key={s.pid} className={cx("border-t border-white/12", s.pid === view.you && "font-semibold")}>
              <td className="max-w-36 truncate py-2.5">
                {i + 1}. {s.name}
              </td>
              <td className={cx("text-right", s.net > 0 ? "text-cut" : s.net < 0 && "text-bad")}>{signed(s.net)}</td>
              <td className={cx("text-right", s === sharpest && "text-good")}>{percent(evAccuracy(s))}</td>
              <td className="text-right">{percent(pct(s.correct, s.decisions), 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {sharpest && view.standings.length > 1 && <p className="mt-2 text-sm text-good">Sharpest player: {sharpest.name}, whatever the cards did.</p>}
    </div>
  );
}

function Lobby({ view, busy, send, onLeave, onHome }: { view: RoomView; busy: boolean; send: Send; onLeave: () => void; onHome: () => void }) {
  const host = view.host === view.you;
  const me = view.members.find((m) => m.pid === view.you);
  const over = view.status === "over";
  const [detail, setDetail] = useState<Decision | null>(null);
  const seated = view.members.filter((m) => m.seat !== null);
  const waiting = seated.filter((m) => !m.ready && m.pid !== view.host);
  const hostName = view.members.find((m) => m.pid === view.host)?.name ?? "the host";
  return (
    <div className="felt flex h-dvh w-full flex-none flex-col">
      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-8">
          <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-chalk/85">{over ? "Shoe complete. Table" : "Table"}</p>
              <h1 className="font-display text-6xl leading-none font-semibold tracking-wide">{view.code}</h1>
            </div>
            <div className="flex gap-2">
              <InviteButton code={view.code} />
              <Button tone="quiet" className="px-3" onClick={onHome}>
                Home
              </Button>
            </div>
          </header>
          <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
            <div className="space-y-8">
              {over && (
                <section className="rounded-2xl bg-black/25 p-4">
                  <h2 className="font-display text-2xl font-semibold">Final standings</h2>
                  <Standings view={view} />
                  <div className="mt-4">
                    <Verify key={view.commit} commit={view.commit} reveal={view.reveal} />
                  </div>
                </section>
              )}
              <section>
                <h2 className="mb-1 font-display text-2xl font-semibold">Seats</h2>
                <Roster view={view} busy={busy} send={send} />
              </section>
              {over && view.log.length > 0 && (
                <details>
                  <summary className="min-h-11 cursor-pointer py-2 font-semibold">Your decisions this shoe</summary>
                  <HandLog log={view.log} hideCount={false} onOpen={setDetail} empty="" />
                </details>
              )}
              <details>
                <summary className="min-h-11 cursor-pointer py-2 font-semibold">Table chat ({view.chat.length})</summary>
                <Chat view={view} send={send} />
              </details>
            </div>
            <section>
              <h2 className="mb-1 font-display text-2xl font-semibold">Rules</h2>
              {host ? (
                <SettingsEditor initial={view.settings} onSave={(settings) => void send({ type: "settings", settings })} />
              ) : (
                <div className="space-y-3">
                  <RuleBadges rules={view.settings.rules} />
                  <p>Turn timer: {view.settings.timer ? `${view.settings.timer} seconds` : "off"}</p>
                  <p>Count overlays and hints: {POLICY[view.settings.hints].toLowerCase()}</p>
                  <p>Starting units: {view.settings.bankroll}</p>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
      <div className="mx-auto w-full max-w-md flex-none px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {host ? (
          <>
            {!over && waiting.length > 0 && <p className="mb-1.5 text-center text-sm text-chalk/85">Not ready yet: {waiting.map((m) => m.name).join(", ")}</p>}
            <Button tone="cut" className="h-[3.75rem] w-full font-display text-2xl" disabled={busy || !seated.length} onClick={() => void send({ type: "start" })}>
              {over ? "Start another shoe" : "Start the shoe"}
            </Button>
          </>
        ) : me?.seat != null && !over ? (
          <Button
            tone={me.ready ? "line" : "cut"}
            className="h-[3.75rem] w-full font-display text-2xl"
            disabled={busy}
            onClick={() => {
              feel.press();
              void send({ type: "ready", ready: !me.ready });
            }}
          >
            {me.ready ? "Ready. Waiting for the host" : "I'm ready"}
          </Button>
        ) : (
          <p className="py-4 text-center font-medium">Waiting for {hostName} to start the shoe.</p>
        )}
        <Button tone="quiet" className="mt-1 w-full" disabled={busy} onClick={onLeave}>
          Leave the table
        </Button>
      </div>
      <BreakdownSheet d={detail} onClose={() => setDetail(null)} />
    </div>
  );
}

function MiniSeat({ seat, active, online, finished, phase, big }: { seat: Seat; active: boolean; online: boolean; finished: boolean; phase: string; big?: boolean }) {
  const state =
    phase === "betting"
      ? seat.bet === null
        ? "betting…"
        : seat.bet === 0
          ? "sitting out"
          : `bet ${seat.bet}`
      : seat.hands.length
        ? ""
        : "sitting out";
  return (
    <div className={cx("flex min-w-0 flex-col items-center gap-1 rounded-xl px-2 py-1.5 transition", active ? "bg-black/30 shadow-[0_0_0_2px_var(--color-cut)]" : "bg-black/15", !online && "opacity-55")}>
      <div className={cx("flex items-end gap-2", big ? "min-h-[5.7em] text-[12px]" : "min-h-[5.7em] text-[7.5px]")}>
        {seat.hands.map((h, i) => (
          <div key={i} className="flex">
            {h.cards.map((c, j) => (
              <PlayingCard key={`${i}-${j}-${c}`} card={c} className={j ? "-ml-[2.4em]" : ""} />
            ))}
          </div>
        ))}
      </div>
      <p className="max-w-28 truncate text-sm leading-tight font-semibold">{seat.name}</p>
      <p className="text-xs leading-tight text-chalk/85">
        {online ? "" : "away, "}
        {seat.hands.length > 0 && phase !== "betting"
          ? finished
            ? `${seat.hands.map((h) => totalLabel(h.cards)).join(", ")}, ${signed(seat.roundNet ?? 0)}`
            : `${seat.hands.map((h) => totalLabel(h.cards)).join(", ")} for ${seat.hands.reduce((a, h) => a + h.bet, 0)}`
          : state}
      </p>
      {big && finished && seat.hands.length === 1 && phase !== "betting" && <OutcomeTag hand={seat.hands[0]} />}
    </div>
  );
}

function TurnTimer({ deadline, skew, total, label }: { deadline: number; skew: number; total: number; label: string }) {
  const left = Math.max(0, deadline - (useClock() + skew));
  return (
    <div role="timer" aria-label={`${label}, ${Math.ceil(left / 1000)} seconds left`} className="flex items-center gap-2 text-sm font-medium">
      <span className="h-2 flex-1 overflow-hidden rounded-full bg-black/30">
        <span
          className={cx("block h-full origin-left rounded-full transition-transform duration-300 ease-linear", left < 5000 ? "bg-bad" : "bg-cut")}
          style={{ transform: `scaleX(${Math.min(1, left / total)})` }}
        />
      </span>
      <span className="w-8 text-right">{Math.ceil(left / 1000)} s</span>
    </div>
  );
}

type Tab = "log" | "players" | "chat";

function LiveTable({ view, skew, busy, send, onLeave, onHome }: { view: RoomView; skew: number; busy: boolean; send: Send; onLeave: () => void; onHome: () => void }) {
  const prefs = prefsStore.use();
  const t = view.table!;
  const mine = t.seats.findIndex((s) => s?.pid === view.you);
  const me = mine >= 0 ? t.seats[mine]! : null;
  const host = view.host === view.you;
  const policy = view.settings.hints;
  const show = {
    count: policy === "on" || (policy === "choice" && prefs.showCount),
    trueCount: policy === "on" || (policy === "choice" && prefs.showTrue),
    decks: policy === "on" || (policy === "choice" && prefs.showDecks),
  };
  const hintsOn = policy === "on" || (policy === "choice" && prefs.showHint);
  const step = STEP_MS[prefs.speed];
  const { shown, finished, skip } = useReveal(`${view.shoeNo}:${t.round}`, t.dealer.length, t.holeAt !== null, step);
  const [menu, setMenu] = useState(false);
  const [tab, setTab] = useState<Tab>("log");
  const [detail, setDetail] = useState<Decision | null>(null);
  const [readChat, setReadChat] = useState(view.chatId);
  const readyAt = useRef(0);
  const heard = useRef(t.phase === "settled" || t.phase === "betting" ? t.round : -1);

  const myTurn = t.phase === "playing" && t.turnSeat === mine;
  const hand = activeHand(t);
  const insuring = t.phase === "insurance" && me?.insured === null;
  const askKey = `${t.round}:${t.phase}:${t.turnSeat}:${t.turnHand}:${hand?.cards.length ?? 0}`;
  useEffect(() => {
    readyAt.current = performance.now();
  }, [askKey]);
  useEffect(() => {
    if (myTurn || insuring) feel.turn();
  }, [myTurn, insuring]);
  useEffect(() => {
    if (t.round) feel.card(2, 0.1);
  }, [t.round]);
  const net = me?.hands.length ? (me.roundNet ?? 0) : 0;
  useEffect(() => {
    if (!finished || heard.current === t.round) return;
    heard.current = t.round;
    if (net > 0) feel.win(net >= 25);
    else if (net < 0) feel.lose();
  }, [finished, t.round, net]);
  const lastPlay = view.log.at(-1);
  const played = useRef(view.log.length);
  useEffect(() => {
    if (view.log.length > played.current && lastPlay && policy !== "off") {
      if (lastPlay.correct) feel.right(1);
      else feel.wrong();
    }
    played.current = view.log.length;
  }, [view.log.length, lastPlay, policy]);

  const ms = () => Math.round(performance.now() - readyAt.current);
  const focus = me ?? t.seats[t.turnSeat] ?? t.seats.find((s) => s?.hands.length) ?? null;
  const online = (pid: string) => view.members.find((m) => m.pid === pid)?.online ?? false;
  const settled = t.phase === "settled" || t.phase === "betting";
  const roundLog = view.log.filter((d) => d.round === t.round);
  const worst = roundLog.filter((d) => !d.correct).sort((a, b) => b.lost - a.lost)[0];
  const feedback = settled ? (worst ?? roundLog.at(-1)) : policy === "off" ? undefined : roundLog.at(-1);
  const undecided = t.seats.filter((s) => s && s.bet === null && s.bankroll >= 1 && s.pid !== view.you).map((s) => s!.name);
  const hint = hintsOn
    ? insuring
      ? trueCount(t) >= 3
        ? "Y"
        : "N"
      : myTurn && hand
        ? advise(hand.cards, upcard(t), legalActions(t), t.rules, trueCount(t), runningCount(t)).action
        : null
    : null;

  let controls: ReactNode;
  if (t.phase === "betting") {
    if (!me) controls = <Waiting>{view.members.find((m) => m.pid === view.you)?.seat == null ? "You are watching. Bets are open." : "You join from the next hand."}</Waiting>;
    else if (me.bankroll < 1)
      controls = (
        <Button tone="cut" className="h-[3.75rem] w-full" disabled={busy} onClick={() => void send({ type: "rebuy" })}>
          Buy back in for {view.settings.bankroll}
        </Button>
      );
    else if (me.bet === null) controls = <BetBar key={t.round} bankroll={me.bankroll} last={me.lastBet} verb="Bet" onBet={(bet) => void send({ type: "bet", bet })} onSkip={() => void send({ type: "bet", bet: 0 })} />;
    else controls = <Waiting>{me.bet ? `Your ${me.bet} is down.` : "Sitting this one out."} {undecided.length ? `Waiting for ${undecided.join(", ")}.` : ""}</Waiting>;
  } else if (insuring) {
    controls = <InsuranceBar stake={me!.hands[0].bet / 2} hint={hint} onAnswer={(take) => void send({ type: "insure", take, ms: ms() })} />;
  } else if (myTurn && hand) {
    controls = (
      <div className={cx("transition-opacity", busy && "opacity-70")}>
        <ActionBar legal={busy ? [] : legalActions(t)} hint={hint} onAct={(action) => void send({ type: "act", action, hand: t.turnHand, cards: hand.cards.length, ms: ms() })} />
      </div>
    );
  } else {
    controls = (
      <Waiting>
        {t.phase === "playing" ? `${t.seats[t.turnSeat]?.name} is playing.` : t.phase === "insurance" ? "Waiting on insurance." : finished ? (t.last ? "Cut card is out. Results next." : "Next hand in a moment.") : "Dealer plays."}
      </Waiting>
    );
  }

  const total = t.phase === "betting" ? 20_000 : view.settings.timer * 1000;
  const others = t.seats.filter((s): s is Seat => Boolean(s && s !== focus));
  const unread = tab === "chat" ? 0 : Math.max(0, view.chatId - readChat);
  const pickTab = (next: Tab) => {
    setTab(next);
    setReadChat(view.chatId);
  };
  const latest = view.chat.at(-1);

  const panel = (
    <div>
      <div role="tablist" aria-label="Table panel" className="mb-4 flex gap-1 rounded-xl bg-black/25 p-1">
        {(
          [
            ["log", "Log"],
            ["players", "Players"],
            ["chat", unread ? `Chat (${unread})` : "Chat"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => pickTab(id)}
            className={cx("min-h-11 flex-1 rounded-lg text-sm font-semibold transition active:scale-[0.97]", tab === id ? "bg-chalk text-ink" : "text-chalk/85 hover:bg-white/10")}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "log" && <HandLog log={view.log} hideCount={policy === "off"} onOpen={setDetail} empty="Your decisions will be listed here with their cost." />}
      {tab === "players" && (
        <div className="space-y-6">
          <Standings view={view} />
          <Roster view={view} busy={busy} send={send} />
        </div>
      )}
      {tab === "chat" && <Chat view={view} send={send} />}
    </div>
  );
  const hostTools = host && settled && !t.seats.some((s) => s?.bet) && (
    <Button className="w-full" disabled={busy} onClick={() => void send({ type: "start" })}>
      Shuffle a fresh shoe
    </Button>
  );

  return (
    <>
      <TableShell
        live={`${focus ? announce(t, focus.hands, finished) : ""} ${myTurn ? "Your turn." : t.phase === "playing" ? `${t.seats[t.turnSeat]?.name}'s turn.` : ""}`}
        top={
          <>
            <Button tone="quiet" className="px-3" onClick={() => setMenu(true)}>
              {view.code}
              {unread > 0 && <span className="rounded-full bg-cut px-1.5 text-xs text-ink lg:hidden">{unread}</span>}
            </Button>
            <ShoeBar table={t} />
            {me && (
              <p className="px-2 text-right leading-none">
                <span className="block text-xs text-chalk/80">Units</span>
                <span className="font-display text-xl font-semibold">{units(me.bankroll)}</span>
              </p>
            )}
          </>
        }
        left={
          <>
            <h1 className="font-display text-2xl font-semibold">Table {view.code}</h1>
            <InviteButton code={view.code} className="w-full" />
            <Tray table={t} showDecks={show.decks} />
            <RuleBadges rules={t.rules} />
            {policy === "choice" ? <CountToggles prefs={prefs} /> : <p className="text-chalk/85">Count overlays: {POLICY[policy].toLowerCase()}, set by the host.</p>}
            {hostTools}
          </>
        }
        right={panel}
        controls={controls}
      >
        <CountStrip className="flex-none" table={t} unseen={t.holeAt === null ? t.dealer.slice(shown) : []} show={show} />
        <div
          className="scroll-slim flex min-h-0 flex-1 flex-col items-center justify-evenly gap-1 overflow-y-auto px-2 py-1"
          onClick={() => {
            if (t.phase === "settled" && !finished) skip();
          }}
        >
          <div className="text-[13px] lg:text-[19px]">
            <DealerHand table={t} shown={shown} step={step} />
          </div>
          {others.length > 0 && (
            <div className="scroll-slim flex max-w-full gap-1.5 overflow-x-auto p-1 lg:hidden">
              {others.map((s) => (
                <MiniSeat key={s.pid} seat={s} active={t.phase === "playing" && t.seats[t.turnSeat] === s} online={online(s.pid)} finished={finished} phase={t.phase} />
              ))}
            </div>
          )}
          <div className="hidden w-full max-w-xl lg:block">
            <FeltPrint rules={t.rules} />
          </div>
          <div className="hidden w-full justify-center gap-3 lg:flex">
            {t.seats.map((s, i) =>
              s && s !== focus ? (
                <div key={s.pid} style={{ transform: `translateY(${-Math.abs(i - 2) * 14}px)` }}>
                  <MiniSeat big seat={s} active={t.phase === "playing" && t.turnSeat === i} online={online(s.pid)} finished={finished} phase={t.phase} />
                </div>
              ) : null,
            )}
          </div>
          {focus && (
            <div className={`flex min-h-[7.6em] flex-wrap items-start justify-center gap-x-2 gap-y-1 ${handSize(Math.max(2, focus.hands.length))}`}>
              {focus.hands.map((h, i) => (
                <HandView
                  key={`${t.round}-${i}`}
                  hand={h}
                  round={t.round}
                  step={step}
                  label={`${focus === me ? "Your hand" : focus.name}${focus.hands.length > 1 ? ` ${i + 1}` : ""}`}
                  active={t.phase === "playing" && t.seats[t.turnSeat] === focus && t.turnHand === i}
                  dim={t.phase === "playing" && t.seats[t.turnSeat] === focus && t.turnHand !== i}
                  showOutcome={finished}
                />
              ))}
            </div>
          )}
          {focus && focus !== me && <p className="text-sm font-semibold">{focus.name}</p>}
          <div className="flex min-h-11 items-center">
            {feedback && finished ? (
              <FeedbackBadge key={view.log.length} d={feedback} hideCount={policy === "off"} onOpen={() => setDetail(feedback)} />
            ) : feedback && !settled ? (
              <FeedbackBadge key={view.log.length} d={feedback} hideCount={false} onOpen={() => setDetail(feedback)} />
            ) : null}
          </div>
        </div>
        {latest?.quick && <QuickToast key={latest.id} name={latest.name} text={latest.text} />}
        {view.deadline && t.phase !== "settled" ? (
          <div className="mx-auto w-full max-w-md px-4">
            <TurnTimer deadline={view.deadline} skew={skew} total={total} label={myTurn ? "Your turn" : "Round timer"} />
          </div>
        ) : null}
      </TableShell>

      <Sheet open={menu} onClose={() => setMenu(false)} title={`Table ${view.code}`}>
        <div className="space-y-5">
          <InviteButton code={view.code} className="w-full" />
          <div className="lg:hidden">{panel}</div>
          <RuleBadges rules={t.rules} />
          {policy === "choice" && <CountToggles prefs={prefs} />}
          {hostTools}
          <details>
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">Settings</summary>
            <SettingsForm />
          </details>
          <Verify commit={view.commit} reveal={null} />
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={onHome}>Home, keep my seat</Button>
            <Button className="text-bad" disabled={busy} onClick={onLeave}>
              Leave the table
            </Button>
          </div>
        </div>
      </Sheet>
      <BreakdownSheet d={detail} onClose={() => setDetail(null)} />
    </>
  );
}

function QuickToast({ name, text }: { name: string; text: string }) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setGone(true), 2500);
    return () => clearTimeout(id);
  }, []);
  if (gone) return null;
  return (
    <p className="anim-pop pointer-events-none absolute top-2 left-1/2 z-20 -ml-24 w-48 truncate rounded-full bg-chalk px-4 py-1.5 text-center text-sm font-semibold text-ink shadow-lg">
      {name}: {text}
    </p>
  );
}

function Waiting({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="anim-rise flex h-24 items-center justify-center text-center text-lg font-medium">
      {children}
    </p>
  );
}

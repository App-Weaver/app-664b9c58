"use client";

import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/client-api";
import { feel } from "@/lib/feel";
import { saveDisplayName } from "@/lib/profile";
import { flushOutbox } from "@/lib/solo";
import { dailyDoneStore, nameStore, useToday } from "@/lib/stores";
import { Page } from "./stats";
import { Button, Choice, NameForm, Notice, cx, percent, signed } from "./ui";

type Row = { place: number; name: string; you: boolean; hands: number; net: number; ev_accuracy: number; decisions: number; correct: number; avg_ms: number };
type Board = { rows: Row[]; minHands: number | null };

export function Boards({ onBack, onPlay }: { onBack: () => void; onPlay: (mode: "daily" | "ranked") => void }) {
  const today = useToday();
  const name = nameStore.use();
  const done = dailyDoneStore.use() === today;
  const [board, setBoard] = useState<"daily" | "ranked">("daily");
  const [sort, setSort] = useState<"ev" | "net">("ev");
  const [version, setVersion] = useState(0);
  const key = `${board}|${sort}|${today}|${version}`;
  const [loaded, setLoaded] = useState<{ key: string; data?: Board; error?: string }>({ key: "" });
  const [saving, setSaving] = useState(false);
  const [nameNote, setNameNote] = useState("");

  useEffect(() => {
    if (!today) return;
    const abort = new AbortController();
    void (async () => {
      await flushOutbox();
      try {
        const data = await api<Board>(`/api/leaderboard?board=${board}&sort=${sort}&date=${today}`, { signal: abort.signal });
        setLoaded({ key, data });
      } catch (e) {
        if (!abort.signal.aborted) setLoaded({ key, error: errorText(e) });
      }
    })();
    return () => abort.abort();
  }, [key, board, sort, today]);

  async function rename(next: string) {
    setSaving(true);
    try {
      await saveDisplayName(next);
      feel.right(1);
      setNameNote("Saved.");
      setVersion((v) => v + 1);
    } catch (e) {
      setNameNote(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  const stale = loaded.key !== key;
  const rows = loaded.data?.rows ?? [];
  return (
    <Page title="Ranks" onBack={onBack}>
      <div className="space-y-5">
        <div className="grid gap-x-6 sm:grid-cols-2">
          <Choice
            label="Board"
            value={board}
            options={[
              { value: "daily", label: "Today's shoe" },
              { value: "ranked", label: "All-time ranked" },
            ]}
            onChange={setBoard}
          />
          <Choice
            label="Order by"
            value={sort}
            options={[
              { value: "ev", label: "EV accuracy" },
              { value: "net", label: "Net units" },
            ]}
            onChange={setSort}
          />
        </div>
        {loaded.error && !stale ? (
          <Notice action={<Button onClick={() => setVersion((v) => v + 1)}>Try again</Button>}>{loaded.error}</Notice>
        ) : !loaded.data ? (
          <p role="status" className="py-8 text-chalk/85">
            Loading the board…
          </p>
        ) : rows.length === 0 ? (
          <Notice
            action={
              <Button tone="cut" onClick={() => onPlay(board)}>
                {board === "daily" ? "Play today's shoe" : "Play ranked"}
              </Button>
            }
          >
            Nobody is on this board yet.
          </Notice>
        ) : (
          <div className={cx("overflow-x-auto transition-opacity", stale && "opacity-60")}>
            <table className="w-full border-collapse">
              <thead className="text-left text-sm text-chalk/80">
                <tr>
                  <th scope="col" className="w-10 py-2 font-medium">#</th>
                  <th scope="col" className="py-2 font-medium">Player</th>
                  <th scope="col" className="py-2 text-right font-medium">EV</th>
                  <th scope="col" className="py-2 text-right font-medium">Net</th>
                  <th scope="col" className="hidden py-2 text-right font-medium sm:table-cell">Hands</th>
                  <th scope="col" className="hidden py-2 text-right font-medium sm:table-cell">Per decision</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.place} className={cx("border-t border-white/12", r.you && "font-semibold text-cut")}>
                    <td className="py-3">{r.place}</td>
                    <td className="max-w-40 truncate py-3 pr-2">
                      {r.name}
                      {r.you && " (you)"}
                    </td>
                    <td className="py-3 text-right">{percent(r.ev_accuracy)}</td>
                    <td className="py-3 text-right">{signed(r.net)}</td>
                    <td className="hidden py-3 text-right sm:table-cell">{r.hands}</td>
                    <td className="hidden py-3 text-right sm:table-cell">{(r.avg_ms / 1000).toFixed(1)} s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="max-w-prose text-sm text-chalk/80">
          EV accuracy is the share of available expected value you kept, so a losing shoe played well still ranks high.
          {board === "ranked" ? " Best shoe per player, 25 hands or more." : " One entry per player. A new shoe opens at your local midnight."}
        </p>
        {rows.length > 0 && (board === "ranked" || !done) && (
          <Button tone="cut" onClick={() => onPlay(board)}>
            {board === "daily" ? "Play today's shoe" : "Play ranked"}
          </Button>
        )}
        <div className="max-w-md">
          <NameForm initial={name} label="Save" busy={saving} onSave={(n) => void rename(n)} />
          <p role="status" className="mt-1.5 min-h-6 text-sm text-chalk/85">
            {nameNote || "Shown on the boards and at friends' tables. No account needed."}
          </p>
        </div>
      </div>
    </Page>
  );
}

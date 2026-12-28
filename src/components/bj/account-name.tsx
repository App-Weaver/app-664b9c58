"use client";

import { useState } from "react";
import { errorText } from "@/lib/client-api";
import { saveDisplayName, useAccountSync, useProfile } from "@/lib/profile";
import { nameStore } from "@/lib/stores";
import { NameForm } from "./ui";

export function AccountName() {
  useAccountSync();
  const profile = useProfile();
  const name = nameStore.use();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function save(next: string) {
    setBusy(true);
    try {
      await saveDisplayName(next);
      setNote("Saved. The leaderboard now shows this name.");
    } catch (e) {
      setNote(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <NameForm initial={profile?.name ?? name} label="Save" busy={busy} onSave={(n) => void save(n)} />
      <p role="status" className="mt-1.5 min-h-6 text-sm text-chalk/85">
        {note || "Shown on the boards and at friends' tables."}
      </p>
    </div>
  );
}

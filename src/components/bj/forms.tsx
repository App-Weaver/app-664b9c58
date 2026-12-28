"use client";

import type { Rules } from "@/lib/bj/rules";
import { FELT_INFO, feltUnlocked } from "@/lib/progress";
import { FELTS, type Prefs } from "@/lib/prefs";
import { historyStore, prefsStore, setPrefs } from "@/lib/stores";
import { feel } from "@/lib/feel";
import { Choice, Toggle, cx } from "./ui";

export function RulesForm({ rules, onChange, disabled }: { rules: Rules; onChange: (r: Rules) => void; disabled?: boolean }) {
  const set = (patch: Partial<Rules>) => onChange({ ...rules, ...patch });
  return (
    <div>
      <Choice
        label="Shoe"
        value={rules.decks}
        disabled={disabled}
        options={[
          { value: 1, label: "1 deck" },
          { value: 6, label: "6 decks" },
          { value: 8, label: "8 decks" },
        ]}
        onChange={(decks) => set({ decks })}
      />
      <label className="block py-2">
        <span className="flex justify-between font-medium">
          Penetration <span>{rules.penetration}%</span>
        </span>
        <input
          type="range"
          min={65}
          max={85}
          step={1}
          value={rules.penetration}
          disabled={disabled}
          onChange={(e) => set({ penetration: Number(e.target.value) })}
          className="h-11 w-full accent-cut"
        />
      </label>
      <Choice
        label="Blackjack pays"
        value={rules.payout}
        disabled={disabled}
        options={[
          { value: "3:2", label: "3 to 2" },
          { value: "6:5", label: "6 to 5" },
        ]}
        onChange={(payout) => set({ payout })}
      />
      <Choice
        label="Dealer on soft 17"
        value={rules.h17 ? "h" : "s"}
        disabled={disabled}
        options={[
          { value: "s", label: "Stands" },
          { value: "h", label: "Hits" },
        ]}
        onChange={(v) => set({ h17: v === "h" })}
      />
      <Toggle label="Double after split" checked={rules.das} disabled={disabled} onChange={(das) => set({ das })} />
      <Toggle label="Late surrender" checked={rules.surrender} disabled={disabled} onChange={(surrender) => set({ surrender })} />
      <Toggle label="Re-split aces" hint="Up to 4 hands" checked={rules.resplitAces} disabled={disabled} onChange={(resplitAces) => set({ resplitAces })} />
    </div>
  );
}

export function CountToggles({ prefs }: { prefs: Prefs }) {
  return (
    <div>
      <Toggle label="Running count" checked={prefs.showCount} onChange={(showCount) => setPrefs({ showCount })} />
      <Toggle label="True count" checked={prefs.showTrue} onChange={(showTrue) => setPrefs({ showTrue })} />
      <Toggle label="Decks left" checked={prefs.showDecks} onChange={(showDecks) => setPrefs({ showDecks })} />
      <Toggle label="Play hint" checked={prefs.showHint} onChange={(showHint) => setPrefs({ showHint })} />
    </div>
  );
}

export function SettingsForm() {
  const prefs = prefsStore.use();
  const history = historyStore.use();
  return (
    <div>
      <fieldset className="py-2">
        <legend className="mb-2 font-medium">Felt</legend>
        <div className="grid grid-cols-4 items-start gap-2">
          {FELTS.map((f) => {
            const info = FELT_INFO[f];
            const open = feltUnlocked(f, history);
            return (
              <button
                key={f}
                type="button"
                disabled={!open}
                aria-pressed={prefs.felt === f}
                onClick={() => {
                  setPrefs({ felt: f });
                  feel.press();
                }}
                className="rounded-xl p-1.5 text-center text-sm transition active:scale-95 disabled:cursor-not-allowed"
              >
                <span
                  className={cx("mb-1.5 block h-12 rounded-lg transition", prefs.felt === f ? "outline-3 outline-cut" : "outline-1 outline-white/30", !open && "opacity-50")}
                  style={{ background: info.color }}
                />
                <span className="block font-medium">{info.name}</span>
                {!open && info.need && (
                  <span className="block text-xs leading-tight text-chalk/75">
                    {info.need.kind === "shoes" ? `Finish ${info.need.target} shoes` : `Master ${info.need.target} index plays`}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </fieldset>
      <Choice
        label="Deal speed"
        value={prefs.speed}
        options={[
          { value: "normal", label: "Normal" },
          { value: "fast", label: "Fast" },
          { value: "turbo", label: "Turbo, no motion" },
        ]}
        onChange={(speed) => setPrefs({ speed })}
      />
      <Toggle label="Sound" checked={prefs.sound} onChange={(sound) => setPrefs({ sound })} />
      <Toggle label="Vibration" hint="On phones that support it" checked={prefs.haptics} onChange={(haptics) => setPrefs({ haptics })} />
      <Toggle label="Four-color deck" hint="Green clubs, blue diamonds" checked={prefs.fourColor} onChange={(fourColor) => setPrefs({ fourColor })} />
      <Toggle label="Count checks in Ranked" hint="A quick question every 8 rounds" checked={prefs.quiz} onChange={(quiz) => setPrefs({ quiz })} />
    </div>
  );
}

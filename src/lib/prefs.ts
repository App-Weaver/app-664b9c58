import { DEFAULT_RULES, sanitizeRules, type Rules } from "@/lib/bj/rules";

export const FELTS = ["pine", "harbor", "claret", "slate"] as const;
export type Felt = (typeof FELTS)[number];

export type Prefs = {
  rules: Rules;
  felt: Felt;
  speed: "normal" | "fast" | "turbo";
  sound: boolean;
  haptics: boolean;
  fourColor: boolean;
  quiz: boolean;
  showCount: boolean;
  showTrue: boolean;
  showDecks: boolean;
  showHint: boolean;
};

export const DEFAULT_PREFS: Prefs = {
  rules: DEFAULT_RULES,
  felt: "pine",
  speed: "normal",
  sound: true,
  haptics: true,
  fourColor: false,
  quiz: true,
  showCount: true,
  showTrue: true,
  showDecks: true,
  showHint: false,
};

export function sanitizePrefs(input: unknown): Prefs {
  const p = (input && typeof input === "object" ? input : {}) as Partial<Prefs>;
  const bool = (key: keyof Prefs) => (typeof p[key] === "boolean" ? (p[key] as boolean) : (DEFAULT_PREFS[key] as boolean));
  return {
    rules: sanitizeRules(p.rules),
    felt: FELTS.includes(p.felt as Felt) ? (p.felt as Felt) : "pine",
    speed: p.speed === "fast" || p.speed === "turbo" ? p.speed : "normal",
    sound: bool("sound"),
    haptics: bool("haptics"),
    fourColor: bool("fourColor"),
    quiz: bool("quiz"),
    showCount: bool("showCount"),
    showTrue: bool("showTrue"),
    showDecks: bool("showDecks"),
    showHint: bool("showHint"),
  };
}

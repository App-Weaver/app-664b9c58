/** Trimmed, control characters and invisible formatting removed, at most 24 characters. */
export function cleanName(input: unknown): string {
  if (typeof input !== "string") return "";
  const safe = input.normalize("NFC").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "").replace(/\s+/g, " ").trim();
  return Array.from(safe).slice(0, 24).join("").trim();
}

export function cleanText(input: unknown, max: number): string {
  if (typeof input !== "string") return "";
  const safe = input.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim();
  return Array.from(safe).slice(0, max).join("");
}

/** Cards are integers 0-51: rank = c % 13 (0 = ace, 12 = king), suit = floor(c / 13). -1 is a face-down card. */
export const HIDDEN = -1;
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUITS = ["♠", "♥", "♣", "♦"];
const SUIT_NAMES = ["spades", "hearts", "clubs", "diamonds"];
const RANK_NAMES = ["Ace", "2", "3", "4", "5", "6", "7", "8", "9", "10", "Jack", "Queen", "King"];

export const rankLabel = (c: number) => RANKS[c % 13];
export const suitIndex = (c: number) => Math.floor(c / 13);
export const suitLabel = (c: number) => `${SUITS[suitIndex(c)]}\uFE0E`;
export const cardName = (c: number) =>
  c < 0 ? "face-down card" : `${RANK_NAMES[c % 13]} of ${SUIT_NAMES[suitIndex(c)]}`;

/** Ace = 1, faces = 10, hidden = 0. */
export const cardValue = (c: number) => (c < 0 ? 0 : Math.min((c % 13) + 1, 10));

export function hiLo(c: number): number {
  if (c < 0) return 0;
  const v = cardValue(c);
  if (v === 1 || v === 10) return -1;
  return v <= 6 ? 1 : 0;
}

export function handTotal(cards: number[]): { total: number; soft: boolean } {
  let total = 0;
  let ace = false;
  for (const c of cards) {
    const v = cardValue(c);
    total += v;
    if (v === 1) ace = true;
  }
  return ace && total <= 11 ? { total: total + 10, soft: true } : { total, soft: false };
}

function randomBelow(n: number): number {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % n;
}

/** Fisher-Yates over the platform's cryptographic random source, without modulo bias. */
export function shuffledShoe(decks: number): number[] {
  const shoe = Array.from({ length: decks * 52 }, (_, i) => i % 52);
  for (let i = shoe.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [shoe[i], shoe[j]] = [shoe[j], shoe[i]];
  }
  return shoe;
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export const newSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)));

/** Fingerprint published before the first card; anyone can recompute it once the order is revealed. */
export async function shoeCommitment(shoe: number[], salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${shoe.join(",")}`);
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", data)));
}

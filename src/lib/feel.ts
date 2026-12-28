"use client";

import { prefsStore } from "@/lib/stores";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (!prefsStore.get().sound || typeof window === "undefined") return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, at: number, length: number, gain: number, type: OscillatorType = "sine") {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const osc = a.createOscillator();
  const amp = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(gain, t + 0.005);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(amp).connect(a.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
}

function snap(at = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const length = 0.05;
  const buffer = a.createBuffer(1, Math.floor(a.sampleRate * length), a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  const src = a.createBufferSource();
  src.buffer = buffer;
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 2600;
  const amp = a.createGain();
  amp.gain.value = 0.35;
  src.connect(filter).connect(amp).connect(a.destination);
  src.start(t);
}

export function haptic(pattern: number | number[]) {
  if (prefsStore.get().haptics && typeof navigator !== "undefined") navigator.vibrate?.(pattern);
}

export const feel = {
  card: (count = 1, step = 0) => {
    for (let i = 0; i < count; i++) snap(i * step);
  },
  chip: () => {
    tone(2100, 0, 0.05, 0.05, "triangle");
    tone(2900, 0.03, 0.05, 0.035, "triangle");
    haptic(8);
  },
  /** Pitch climbs a whole tone per consecutive right answer, up to an octave. */
  right: (streak: number) => {
    tone(440 * 2 ** (Math.min(streak, 6) / 6), 0, 0.16, 0.07);
    haptic(10);
  },
  wrong: () => {
    tone(196, 0, 0.2, 0.08, "triangle");
    tone(174, 0.07, 0.24, 0.07, "triangle");
    haptic([18, 40, 18]);
  },
  press: () => haptic(10),
  win: (big: boolean) => {
    [523, 659, 784, ...(big ? [1047] : [])].forEach((f, i) => tone(f, i * 0.07, 0.22, 0.055));
    haptic(big ? [20, 30, 40] : 18);
  },
  lose: () => tone(147, 0, 0.22, 0.06),
  bust: () => {
    tone(110, 0, 0.25, 0.1, "triangle");
    haptic(35);
  },
  turn: () => {
    tone(660, 0, 0.12, 0.06);
    tone(880, 0.1, 0.16, 0.06);
    haptic([12, 50, 12]);
  },
};

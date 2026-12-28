import { cardValue, handTotal } from "./cards";
import type { Action } from "./engine";
import type { Rules } from "./rules";

/**
 * Expected value per unit bet. Card densities are shifted to match the true count
 * (each point adds half a high card and removes half a low card per deck) and
 * draws are treated as independent, which keeps every lookup well under a millisecond.
 */
type Densities = number[]; // index 1-10, 1 = ace

function densities(tc: number): Densities {
  const shift = Math.max(-20, Math.min(20, tc)) / 10;
  return Array.from({ length: 11 }, (_, v) => {
    if (v === 0) return 0;
    if (v === 1) return (4 + shift) / 52;
    if (v === 10) return (16 + 4 * shift) / 52;
    return (v <= 6 ? 4 - shift : 4) / 52;
  });
}

type Dist = number[]; // 17,18,19,20,21,bust

function add(total: number, soft: boolean, v: number): [number, boolean] {
  let t = total + v;
  let s = soft;
  if (v === 1 && t + 10 <= 21) {
    t += 10;
    s = true;
  }
  if (t > 21 && s) {
    t -= 10;
    s = false;
  }
  return [t, s];
}

class Model {
  private hitMemo = new Map<number, number>();
  readonly dist: Dist;

  constructor(
    readonly p: Densities,
    up: number,
    h17: boolean,
  ) {
    const memo = new Map<number, Dist>();
    const run = (total: number, soft: boolean): Dist => {
      if (total > 21) return [0, 0, 0, 0, 0, 1];
      if (total > 17 || (total === 17 && !(soft && h17))) return [17, 18, 19, 20, 21, 0].map((x) => (x === total ? 1 : 0));
      const key = total * 2 + (soft ? 1 : 0);
      const seen = memo.get(key);
      if (seen) return seen;
      const out: Dist = [0, 0, 0, 0, 0, 0];
      for (let v = 1; v <= 10; v++) run(...add(total, soft, v)).forEach((q, i) => (out[i] += q * p[v]));
      memo.set(key, out);
      return out;
    };
    const [t0, s0] = add(0, false, up);
    const blocked = up === 1 ? 10 : up === 10 ? 1 : 0;
    const live = 1 - (blocked ? p[blocked] : 0);
    const out: Dist = [0, 0, 0, 0, 0, 0];
    for (let v = 1; v <= 10; v++) {
      if (v === blocked) continue;
      run(...add(t0, s0, v)).forEach((q, i) => (out[i] += (q * p[v]) / live));
    }
    this.dist = out;
  }

  stand(total: number): number {
    if (total > 21) return -1;
    let ev = this.dist[5];
    for (let i = 0; i < 5; i++) ev += this.dist[i] * Math.sign(total - (17 + i));
    return ev;
  }

  hit(total: number, soft: boolean): number {
    const key = total * 2 + (soft ? 1 : 0);
    const seen = this.hitMemo.get(key);
    if (seen !== undefined) return seen;
    let ev = 0;
    for (let v = 1; v <= 10; v++) {
      const [t, s] = add(total, soft, v);
      ev += this.p[v] * (t > 21 ? -1 : Math.max(this.stand(t), t === 21 ? -1 : this.hit(t, s)));
    }
    this.hitMemo.set(key, ev);
    return ev;
  }

  double(total: number, soft: boolean): number {
    let ev = 0;
    for (let v = 1; v <= 10; v++) ev += this.p[v] * this.stand(add(total, soft, v)[0]);
    return 2 * ev;
  }

  split(v: number, das: boolean): number {
    const [t0, s0] = add(0, false, v);
    let ev = 0;
    for (let c = 1; c <= 10; c++) {
      const [t, s] = add(t0, s0, c);
      const options = [this.stand(t)];
      if (v !== 1) {
        if (t < 21) options.push(this.hit(t, s));
        if (das) options.push(this.double(t, s));
      }
      ev += this.p[c] * Math.max(...options);
    }
    return 2 * ev;
  }
}

const models = new Map<string, Model>();

function model(tc: number, up: number, h17: boolean): Model {
  const key = `${tc}|${up}|${h17}`;
  let m = models.get(key);
  if (!m) {
    if (models.size > 800) models.clear();
    m = new Model(densities(tc), up, h17);
    models.set(key, m);
  }
  return m;
}

export type EvMap = Partial<Record<Action | "Y" | "N", number>>;

export function actionEvs(cards: number[], up: number, legal: Action[], rules: Rules, tc: number): EvMap {
  const m = model(tc, cardValue(up), rules.h17);
  const { total, soft } = handTotal(cards);
  const out: EvMap = {};
  for (const a of legal) {
    if (a === "H") out.H = m.hit(total, soft);
    else if (a === "S") out.S = m.stand(total);
    else if (a === "D") out.D = m.double(total, soft);
    else if (a === "P") out.P = m.split(cardValue(cards[0]), rules.das);
    else out.R = -0.5;
  }
  return out;
}

/** Insurance costs half the main bet and pays 2:1 when the hole card is a ten. */
export const insuranceEv = (tc: number) => 0.5 * (3 * densities(tc)[10] - 1);

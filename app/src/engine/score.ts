/** The five checks and SEA-Net, computed in the browser. tests/score.test.ts compares them with Python. */
import type { CreateInfo, Pack, PointInfo } from "../data/packs";

export type Run = (model: string, data: Float32Array, dims: number[]) => Promise<Record<string, Float32Array>>;

export function median(values: ArrayLike<number>): number {
  const sorted = Float64Array.from(values).sort();
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function mean(values: ArrayLike<number>) {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

function deviation(values: ArrayLike<number>, average: number, less = 0) {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += (values[i] - average) ** 2;
  return Math.sqrt(sum / (values.length - less));
}

/** Isolation Forest: rows that are separated after few questions get a high score (0 to 1). */
export function forestScore(pack: Pack<{ forestPath: number }>, row: number[]): number {
  const feature = pack.get<Int8Array>("forest_feature");
  const threshold = pack.get<Float64Array>("forest_threshold");
  const left = pack.get<Int32Array>("forest_left");
  const right = pack.get<Int32Array>("forest_right");
  const roots = pack.get<Int32Array>("forest_roots");
  const x = row.map(Math.fround);
  let path = 0;
  for (const root of roots) {
    let node = root;
    while (feature[node] >= 0) node = x[feature[node]] <= threshold[node] ? left[node] : right[node];
    path += threshold[node]; // a leaf stores its path length
  }
  return 2 ** (-path / (roots.length * pack.info.forestPath));
}

// ---------------------------------------------------------------- one value at a time

const PAST = 127;
const AROUND = 2;

/** What we usually see at this time of day: the median of the last 7 days. */
export function sameTime(value: ArrayLike<number>, at: number, day: number): number {
  const earlier: number[] = [];
  for (let back = 1; back <= 7; back++) {
    const place = at - back * day;
    if (place < 0) break;
    const near: number[] = [];
    for (let i = Math.max(0, place - AROUND); i <= Math.min(value.length - 1, place + AROUND); i++) near.push(value[i]);
    earlier.push(median(near));
  }
  return earlier.length >= 3 ? median(earlier) : NaN;
}

/** Five simple facts about one moment, for the Isolation Forest. */
export function pointFacts(value: ArrayLike<number>, at: number, day: number): number[] {
  const now = value[at];
  const last = (n: number) => median(Array.from({ length: n }, (_, i) => value[at - 1 - i]));
  return [now, now - value[at - 1], now - last(10), now - last(60), now - sameTime(value, at, day)];
}

/** Scores of all five checks for the moments first..last-1. Returns one list per check. */
export async function scorePoints(pack: Pack<PointInfo>, name: string, value: Float32Array, first: number, last: number, run: Run) {
  const { info } = pack;
  const day = 1440 / info.minutes;
  const count = last - first;
  const far = (x: number, [center, spread]: [number, number]) => Math.abs((x - center) / spread);
  const l1 = new Float32Array(count), l2 = new Float32Array(count), l3 = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const facts = pointFacts(value, first + i, day);
    l1[i] = far(facts[0], info.usual.L1);
    l2[i] = far(facts[4], info.usual.L2);
    l3[i] = forestScore(pack, facts);
  }
  const networks = await Promise.all((["L4", "L5"] as const).map(async (check) => {
    const spread = info.spread[check];
    const input = new Float32Array(count * PAST), middles = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const past = Float32Array.from({ length: PAST }, (_, k) => value[first + i - PAST + k] / spread);
      middles[i] = median(past);
      for (let k = 0; k < PAST; k++) input[i * PAST + k] = Math.min(20, Math.max(-20, past[k] - middles[i]));
    }
    const { y } = await run(`${name}_${check}`, input, [count, PAST]);
    const expected = Float32Array.from(y, (v, i) => (v + middles[i]) * spread);
    return { expected, score: expected.map((e, i) => far(value[first + i] - e, info.usual[check])) };
  }));
  return { L1: l1, L2: l2, L3: l3, L4: networks[0].score, L5: networks[1].score, expected: { L4: networks[0].expected, L5: networks[1].expected } };
}

// ---------------------------------------------------------------- heartbeats

export const BEFORE = 162, AFTER = 126, BEAT = 288; // 0.45 s before and 0.35 s after a beat, 360 numbers per second

export interface BeatScores {
  /** score divided by limit, so more than 1 means alarm. One row per beat, one number per check */
  ratio: number[][];
  facts: { height: number; spread: number; interval: number }[];
  shapes: Float32Array[];
  closest: number[];
  redrawn: { L4: Float32Array[]; L5: Float32Array[] };
}

/** Score the beats at `places` (positions in `signal`). `before` holds the position of the beat before each one. */
export async function scoreBeats(pack: Pack<CreateInfo>, signal: Float32Array, places: number[], before: number[], run: Run): Promise<BeatScores> {
  const { info } = pack;
  const learned = pack.get("learned");
  const known = learned.length / BEAT;
  const pcaMean = pack.get<Float64Array>("pcaMean"), parts = pack.get<Float64Array>("pcaParts"), variance = pack.get<Float64Array>("pcaVariance");
  const raw: number[][] = [], facts: BeatScores["facts"] = [], shapes: Float32Array[] = [], closest: number[] = [];

  for (const [i, place] of places.entries()) {
    const cut = signal.slice(place - BEFORE, place + AFTER);
    const middle = median(cut);
    const shape = cut.map((v) => v - middle);
    const average = mean(shape), spread = deviation(shape, average);
    const fact = { height: Math.max(...shape) - Math.min(...shape), spread, interval: (place - before[i]) / 360 };
    // Check 1: size and timing. An interval counts only when it is too short.
    const one = (["height", "spread", "interval"] as const).map((name) => {
      const [center, usual, highest] = info.facts[name];
      const z = (fact[name] - center) / usual;
      return (name === "interval" ? -z : Math.abs(z)) / highest;
    });
    // Check 2: distance to the closest normal beat, on the same scale.
    let best = Infinity, row = 0;
    for (let k = 0; k < known; k++) {
      const other = scaled(learned, k);
      let sum = 0;
      for (let j = 0; j < BEAT && sum < best; j++) sum += ((shape[j] - average) / spread - other[j]) ** 2;
      if (sum < best) [best, row] = [sum, k];
    }
    // Check 3: what five basic shapes cannot explain, judged by the forest.
    let mix = 0;
    const rest = Float64Array.from(shape, (v, j) => v - pcaMean[j]);
    const amounts = Array.from(variance, (_, p) => { let a = 0; for (let j = 0; j < BEAT; j++) a += (shape[j] - pcaMean[j]) * parts[p * BEAT + j]; return a; });
    amounts.forEach((a, p) => { mix += a * a / variance[p]; for (let j = 0; j < BEAT; j++) rest[j] -= a * parts[p * BEAT + j]; });
    const three = forestScore(pack, [Math.log(mix), Math.log(mean(rest.map((v) => v * v)))]);
    raw.push([Math.max(...one), Math.sqrt(best), three]);
    facts.push(fact); shapes.push(shape); closest.push(row);
  }

  // Checks 4 and 5: two networks draw the beat again.
  const redrawn = { L4: [] as Float32Array[], L5: [] as Float32Array[] };
  for (const check of ["L4", "L5"] as const) {
    const spread = info.spread[check], input = new Float32Array(places.length * BEAT);
    shapes.forEach((shape, i) => input.set(shape.map((v) => v / spread), i * BEAT));
    const { y } = await run(`create_${check}`, input, [places.length, BEAT]);
    shapes.forEach((shape, i) => {
      const drawn = y.slice(i * BEAT, (i + 1) * BEAT).map((v) => v * spread);
      redrawn[check].push(drawn);
      raw[i].push(mean(shape.map((v, j) => (v - drawn[j]) ** 2)));
    });
  }
  const ratio = raw.map((row) => row.map((v, k) => { const c = (["L1", "L2", "L3", "L4", "L5"] as const)[k]; return v / info.scale[c] / info.limits[c]; }));
  return { ratio, facts, shapes, closest, redrawn };
}

let scaledCache: { from: Float32Array; rows: Float32Array[] } | null = null;
function scaled(learned: Float32Array, row: number): Float32Array {
  if (scaledCache?.from !== learned) {
    const rows = Array.from({ length: learned.length / BEAT }, (_, k) => {
      const shape = learned.subarray(k * BEAT, (k + 1) * BEAT), average = mean(shape), spread = deviation(shape, average);
      return Float32Array.from(shape, (v) => (v - average) / spread);
    });
    scaledCache = { from: learned, rows };
  }
  return scaledCache.rows[row];
}

/** SEA-Net on 5 seconds (1800 numbers). Returns the window score and the score of all 900 moments. */
export async function scoreWindow(signal: Float32Array, run: Run) {
  const half = Float32Array.from({ length: 900 }, (_, i) => (signal[2 * i] + signal[2 * i + 1]) / 2);
  const middle = half.slice().sort()[449]; // PyTorch takes the lower of the two middle values
  const shifted = half.map((v) => v - middle);
  const spread = Math.max(1e-3, deviation(shifted, mean(shifted), 1));
  const input = shifted.map((v) => Math.min(10, Math.max(-10, v / spread)));
  const out = await run("seanet", input, [1, 1, 900]);
  return { score: out.window[0], moments: out.moments };
}

/** The 90 highest moments. Their average is the window score. */
export function topMoments(moments: Float32Array): Uint8Array {
  const chosen = new Uint8Array(moments.length);
  Array.from(moments.keys()).sort((a, b) => moments[b] - moments[a]).slice(0, Math.ceil(moments.length / 10)).forEach((i) => (chosen[i] = 1));
  return chosen;
}

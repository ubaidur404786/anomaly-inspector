/** SEA-Net, calculated layer by layer, so that every number in it can be shown.
 *  The same steps as src/seanet.py. A test compares it with the ONNX file. */
import { mix, type Places, type Weights } from "./reader";

export const FEATURES = 64, NARROW = 16, GATE = 8, START = 7, KERNELS = [5, 11, 23] as const, GAPS = [1, 2, 4, 8] as const, LENGTH = 900, SECONDS = 5, SHARE = 0.1, CUT = 10;
export const TOP = Math.ceil(LENGTH * SHARE);
/** How many moments to each side one score can see, counted from the last block (0) back to the signal (5). */
export const REACH = GAPS.reduceRight((far, gap) => [...far, far.at(-1)! + 2 * gap * ((KERNELS[2] - 1) / 2)], [0]).concat(0);
REACH[5] = REACH[4] + (START - 1) / 2;

export const weightsOf = (all: Float32Array, places: Places): Weights => (name) => {
  const p = places[name];
  if (!p) throw new Error(`The network has no weights called "${name}"`);
  return all.subarray(p.at, p.at + p.shape.reduce((a, b) => a * b, 1));
};

export interface Scaled { middle: number; spread: number; input: Float32Array }
/** Every piece gets the middle 0 and the spread 1, because people have signals of different height. */
export function scale(piece: ArrayLike<number>): Scaled {
  const x = Float32Array.from(piece), middle = x.slice().sort()[(x.length - 1) >> 1], shifted = x.map((v) => v - middle);
  const mean = shifted.reduce((a, b) => a + b, 0) / x.length, spread = Math.max(1e-3, Math.sqrt(shifted.reduce((s, v) => s + (v - mean) ** 2, 0) / (x.length - 1)));
  return { middle, spread, input: shifted.map((v) => Math.max(-CUT, Math.min(CUT, v / spread))) };
}

/** One filter on one feature. It sees both sides of each moment. */
export function slide(row: Float32Array, w: Float32Array, bias: number, gap: number, out: Float32Array) {
  const K = w.length, T = row.length, half = (K - 1) / 2;
  for (let t = 0; t < T; t++) out[t] += bias;
  for (let k = 0; k < K; k++) { const by = (k - half) * gap, v = w[k]; for (let t = Math.max(0, -by), end = Math.min(T, T - by); t < end; t++) out[t] += v * row[t + by]; }
  return out;
}

export interface Unit { filtered: Float32Array; few: Float32Array; out: Float32Array }
function unit(x: Float32Array, T: number, b: number, u: number, w: Weights): Unit {
  const name = `blocks.${b}.units.${u}.`, d = FEATURES, filtered = new Float32Array(d * T);
  KERNELS.forEach((K, i) => {
    const f = w(`${name}branches.${i}.weight`), bias = w(`${name}branches.${i}.bias`);
    for (let c = 0; c < d; c++) slide(x.subarray(c * T, (c + 1) * T), f.subarray(c * K, (c + 1) * K), bias[c], GAPS[b], filtered.subarray(c * T, (c + 1) * T));
  });
  const few = mix(filtered, d, NARROW, T, w(`${name}reduce.weight`), w(`${name}reduce.bias`)), out = mix(few, NARROW, d, T, w(`${name}expand.weight`), w(`${name}expand.bias`));
  const [by, shift, mean, spread] = ["weight", "bias", "running_mean", "running_var"].map((k) => w(`${name}bn.${k}`));
  for (let c = 0; c < d; c++) { const k = by[c] / Math.sqrt(spread[c] + 1e-5); for (let t = 0, at = c * T; t < T; t++, at++) out[at] = Math.max(0, (out[at] - mean[c]) * k + shift[c]); }
  return { filtered, few, out };
}
/** Two rounds of filters. Then the input is added again. */
export function block(x: Float32Array, T: number, b: number, w: Weights) {
  const first = unit(x, T, b, 0, w), second = unit(first.out, T, b, 1, w);
  return { rounds: [first, second] as const, out: second.out.map((v, k) => Math.max(0, x[k] + v)) };
}

/** Waves that tell the network where in the piece each moment is. */
export function position(c: number, t: number) { const speed = Math.exp((c - (c % 2)) * (-Math.log(10000) / FEATURES)); return c % 2 ? Math.cos(t * speed) : Math.sin(t * speed); }

export interface Inside extends Scaled { /** after the start and after each block, 64 rows */ maps: Float32Array[]; gate: Float32Array; judge: Float32Array; moments: Float32Array; /** the highest tenth, highest first */ top: number[]; score: number }
export function read(piece: ArrayLike<number>, w: Weights): Inside {
  const T = piece.length, d = FEATURES, scaled = scale(piece), stem = w("stem.weight"), bias = w("stem.bias"), start = new Float32Array(d * T);
  for (let c = 0; c < d; c++) slide(scaled.input, stem.subarray(c * START, (c + 1) * START), bias[c], 1, start.subarray(c * T, (c + 1) * T));
  const maps = [start];
  GAPS.forEach((_, b) => maps.push(block(maps[b], T, b, w).out));
  const last = maps[4].map((v, k) => v + position(Math.floor(k / T), k % T));
  const gate = mix(mix(last, d, GATE, T, w("attention_head.0.weight"), w("attention_head.0.bias")).map(Math.tanh), GATE, 1, T, w("attention_head.2.weight"), w("attention_head.2.bias")).map((v) => 1 / (1 + Math.exp(-v)));
  const judge = mix(last, d, 1, T, w("instance_classifier.weight"), w("instance_classifier.bias")), moments = gate.map((g, t) => g * judge[t]), order = highest(moments), top = order.slice(0, Math.ceil(T * SHARE));
  return { ...scaled, maps, gate, judge, moments, top, score: average(moments, top) };
}
export const highest = (moments: Float32Array) => Array.from(moments.keys()).sort((a, b) => moments[b] - moments[a]);
export const average = (moments: Float32Array, some: number[]) => some.reduce((s, t) => s + moments[t], 0) / some.length;

/** Neighbours belong together: [first, last] of each group of chosen moments. */
export function places(top: number[], room = 18): [number, number][] {
  const out: [number, number][] = [];
  for (const t of [...top].sort((a, b) => a - b)) { const last = out.at(-1); if (last && t - last[1] <= room) last[1] = t; else out.push([t, t]); }
  return out;
}

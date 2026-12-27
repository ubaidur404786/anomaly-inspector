/** The network for storage systems, calculated layer by layer, so that every number in it can be shown.
 *  The same steps as class Reader in senior/grid.py. A test compares it with the ONNX file. */
export type Places = Record<string, { at: number; shape: number[] }>;
export type Weights = (name: string) => Float32Array;
export const FEATURES = 32, KERNELS = [5, 11, 23] as const, GAPS = [1, 2, 4] as const, NARROW = 8, CUT = 6, TOP = 10;
/** How many minutes back one score can look, itself included. */
export const REACH = 1 + GAPS.reduce((sum, g) => sum + g * (KERNELS[2] - 1), 0);

export const weightsOf = (all: Float32Array, places: Places, kind: "servers" | "disks"): Weights => (name) => {
  const p = places[`${kind}.${name}`];
  if (!p) throw new Error(`The network has no weights called "${name}"`);
  return all.subarray(p.at, p.at + p.shape.reduce((a, b) => a * b, 1));
};

/** Every list holds one row of minutes for each channel, one row after the other. */
export interface Inside { /** divided by the usual size and cut off */ input: Float32Array; /** after the start and after each block */ maps: Float32Array[]; gate: Float32Array; judge: Float32Array; score: Float32Array }

/** Each output is a weighted sum of all inputs of the same minute. */
export function mix(x: Float32Array, from: number, to: number, T: number, w: Float32Array, bias: Float32Array) {
  const out = new Float32Array(to * T);
  for (let o = 0; o < to; o++) {
    const row = out.subarray(o * T, (o + 1) * T).fill(bias[o]);
    for (let i = 0; i < from; i++) { const k = w[o * from + i], at = i * T; for (let t = 0; t < T; t++) row[t] += k * x[at + t]; }
  }
  return out;
}

/** One filter on one feature. It sees this minute and the ones before it. */
export function slide(row: Float32Array, w: Float32Array, bias: number, gap: number, out = new Float32Array(row.length)) {
  const K = w.length;
  for (let t = 0; t < row.length; t++) {
    let sum = bias;
    for (let k = K - 1, at = t; k >= 0 && at >= 0; k--, at -= gap) sum += w[k] * row[at];
    out[t] += sum;
  }
  return out;
}

export function block(x: Float32Array, T: number, b: number, w: Weights) {
  const d = FEATURES, name = `blocks.${b}.`, y = new Float32Array(d * T);
  KERNELS.forEach((K, i) => {
    const f = w(`${name}branches.${i}.weight`), bias = w(`${name}branches.${i}.bias`);
    for (let c = 0; c < d; c++) slide(x.subarray(c * T, (c + 1) * T), f.subarray(c * K, (c + 1) * K), bias[c], GAPS[b], y.subarray(c * T, (c + 1) * T));
  });
  const few = mix(y, d, NARROW, T, w(`${name}mix.0.weight`), w(`${name}mix.0.bias`));
  const added = mix(few, NARROW, d, T, w(`${name}mix.1.weight`), w(`${name}mix.1.bias`));
  const [scale, shift, mean, spread] = ["weight", "bias", "running_mean", "running_var"].map((k) => w(`${name}mix.2.${k}`)), out = new Float32Array(d * T);
  for (let c = 0; c < d; c++) {
    const by = scale[c] / Math.sqrt(spread[c] + 1e-5);
    for (let t = 0, at = c * T; t < T; t++, at++) { added[at] = Math.max(0, (added[at] - mean[c]) * by + shift[c]); out[at] = Math.max(0, x[at] + added[at]); }
  }
  return { filtered: y, few, added, out };
}

/** One part: its channels in, one score for every minute out. */
export function read(x: Float32Array, channels: number, T: number, w: Weights): Inside {
  const size = w("size"), input = new Float32Array(channels * T);
  for (let c = 0; c < channels; c++) for (let t = 0; t < T; t++) input[c * T + t] = Math.max(-CUT, Math.min(CUT, x[c * T + t] / size[c]));
  const maps = [mix(input, channels, FEATURES, T, w("start.weight"), w("start.bias")).map((v) => Math.max(0, v))];
  GAPS.forEach((_, b) => maps.push(block(maps[b], T, b, w).out));
  const last = maps[3];
  const gate = mix(mix(last, FEATURES, NARROW, T, w("gate.0.weight"), w("gate.0.bias")).map(Math.tanh), NARROW, 1, T, w("gate.2.weight"), w("gate.2.bias")).map((v) => 1 / (1 + Math.exp(-v)));
  const judge = mix(last, FEATURES, 1, T, w("score.weight"), w("score.bias"));
  return { input, maps, gate, judge, score: gate.map((g, t) => g * judge[t]) };
}

/** The average of the ten highest minutes so far, for every minute. This is what a live alarm knows. */
export function soFar(score: ArrayLike<number>) {
  const top: number[] = [], out = new Float32Array(score.length);
  for (let t = 0; t < score.length; t++) {
    top.push(score[t]); top.sort((a, b) => b - a); if (top.length > TOP) top.pop();
    out[t] = top.reduce((a, b) => a + b, 0) / top.length;
  }
  return out;
}
export const highestMinutes = (score: ArrayLike<number>, until: number) =>
  Array.from({ length: until + 1 }, (_, t) => t).sort((a, b) => score[b] - score[a]).slice(0, TOP);

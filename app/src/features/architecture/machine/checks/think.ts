/** The five checks on one recording: every beat, or every place in a series, with all scores and the votes. */
import { CHECK_WORDS } from "../../../../catalog/checks";
import { CHECKS, loadJson, loadPack, type Check, type HeartInfo, type Pack, type PointInfo } from "../../../../data/packs";
import { BEAT, median, pointFacts } from "../../../../engine/score";
import type { Verdict } from "../seanet/think";

export const NEEDED = 2, PAST = 127, SHOWN = 127;
export interface Tree { feature: number[]; limit: number[]; left: number[]; right: number[] }
interface Net { /** size of the mistake after each round, and on examples it does not learn from */ loss: number[]; new: number[]; kept: number; drawn: Record<string, number[][]> }
export interface Flow {
  kind: "beat" | "point"; rounds: number[]; real: Record<string, number[]>; training: Record<"L4" | "L5", Net>; count: Record<string, number>; first?: number;
  tried?: Record<Check, { calm: number[]; strange: number[] }>; basic?: number[][]; average?: number[]; known?: number[][]; facts?: number[][]; trees?: Tree[]; usualPath?: number; step?: number; lists?: Record<string, [number, number]>;
}
export interface Item { /** where the scores are read */ row: number; from: number; to: number; /** score divided by limit, for each check */ ratio: number[]; /** the moment where each check was strongest */ rows: number[]; votes: number; verdict: Verdict }
interface Shared { flow: Flow; limits: number[]; items: Item[]; /** the second highest check decides, because two must agree. One value for each beat or moment */ strip: Float32Array }
export interface Beats extends Shared { kind: "beat"; pack: Pack<HeartInfo>; drawn: Int16Array }
export interface Series extends Shared { kind: "point"; pack: Pack<PointInfo>; name: string }
export type Subject = Beats | Series;

export const loadFlow = (name: string) => loadJson<Flow>(`flow/checks-${name.replace("heart_", "")}`);
export async function meet(name: string): Promise<Subject> {
  if (!name.startsWith("heart_")) { const [pack, flow] = await Promise.all([loadPack<PointInfo>(name), loadFlow(name)]); return series(name, pack, flow); }
  const [pack, flow, bytes] = await Promise.all([loadPack<HeartInfo>(name), loadFlow(name), fetch(`${import.meta.env.BASE_URL}data/flow/checks-${name.slice(6)}.bin`).then((r) => { if (!r.ok) throw new Error(`Could not load the beats (${r.status})`); return r.arrayBuffer(); })]);
  return beats(pack, flow, new Int16Array(bytes));
}
const ratios = (pack: Pack<{ limits: Record<Check, number> }>) => CHECKS.map((c) => { const limit = pack.info.limits[c]; return Float32Array.from(pack.get(`score_${c}`), (v) => v / limit); });
const second = (r: number[]) => { const s = r.map((v) => (Number.isFinite(v) ? v : 0)).sort((a, b) => b - a); return s[NEEDED - 1]; };
const count = (r: number[]) => r.filter((v) => v > 1).length;

export function beats(pack: Pack<HeartInfo>, flow: Flow, drawn: Int16Array): Beats {
  const all = ratios(pack), strange = pack.get<Uint8Array>("abnormal");
  const items = Array.from(strange, (bad, row): Item => { const ratio = all.map((r) => r[row]), votes = count(ratio), hit = votes >= NEEDED; return { row, from: row, to: row, ratio, rows: ratio.map(() => row), votes, verdict: bad ? (hit ? "found" : "missed") : hit ? "false" : "calm" }; });
  return { kind: "beat", pack, flow, drawn, items, limits: CHECKS.map((c) => pack.info.limits[c]), strip: Float32Array.from(items, (i) => second(i.ratio)) };
}

/** Marked moments that are close together are one place, as on the page "Checks". Each labelled problem counts once. */
export function series(name: string, pack: Pack<PointInfo>, flow: Flow): Series {
  const { testStart, minutes, windows } = pack.info, all = ratios(pack), n = all[0].length, join = minutes >= 30 ? 4 : 12, groups: [number, number][] = [];
  const strip = new Float32Array(n - testStart);
  for (let i = testStart; i < n; i++) {
    const r = all.map((c) => c[i]); strip[i - testStart] = second(r);
    if (!count(r)) continue;
    const open = groups.at(-1);
    if (open && i - open[1] <= join) open[1] = i; else groups.push([i, i]);
  }
  const place = ([from, to]: [number, number], verdict?: Verdict, hit?: boolean): Item => {
    const ratio = all.map(() => 0), rows = all.map(() => from); let row = from, top = -1;
    for (let i = from; i <= to; i++) all.forEach((c, k) => { if (c[i] > ratio[k]) { ratio[k] = c[i]; rows[k] = i; } if (c[i] > top) [top, row] = [c[i], i]; });
    const votes = count(ratio);
    return { row, from, to, ratio, rows, votes, verdict: verdict ?? (votes >= NEEDED ? "false" : hit ? "missed" : "calm") };
  };
  const problems = windows.filter((w) => w[1] >= testStart), over = (a: [number, number], b: [number, number]) => a[0] <= b[1] && a[1] >= b[0], items: Item[] = [];
  for (const w of problems) {
    const near = groups.filter((g) => over(g, w)).map((g) => place(g)), best = near.sort((a, b) => b.votes - a.votes || Math.max(...b.ratio) - Math.max(...a.ratio))[0];
    if (!best) { const mid = Math.round((Math.max(testStart, w[0]) + w[1]) / 2); items.push(place([mid, mid], "missed")); } else items.push({ ...best, verdict: best.votes >= NEEDED ? "found" : "missed" });
  }
  for (const g of groups) if (!problems.some((w) => over(g, w))) items.push(place(g));
  // some quiet moments between them
  for (let i = 1; i <= 8; i++) { const at = testStart + Math.round(((n - testStart) * i) / 9); if (!groups.some((g) => over([at - 12, at + 12], g)) && !problems.some((w) => over([at, at], w)) && all.every((c) => Number.isFinite(c[at]))) items.push(place([at, at], "calm")); }
  return { kind: "point", name, pack, flow, strip, limits: CHECKS.map((c) => pack.info.limits[c]), items: items.sort((a, b) => a.row - b.row) };
}

// ---------------------------------------------------------------- what each check looked at

/** One beat of 0.8 seconds, in millivolt around its middle. */
export function shapeOf(s: Beats, row: number) { const { gain } = s.pack.info, from = s.pack.get<Int32Array>("sample")[row] - 162, cut = Float32Array.from(s.pack.get<Int16Array>("signal").subarray(Math.max(0, from), from + BEAT), (v) => v / gain), m = median(cut); return cut.map((v) => v - m); }
export function closestOf(s: Beats, row: number) { const k = s.pack.get<Int32Array>("closest")[row]; return Float32Array.from(s.pack.get<Int16Array>("closestShapes").subarray(k * BEAT, (k + 1) * BEAT), (v) => v / 1000); }
/** The beat as a network draws it again: every third number. */
export function drawnOf(s: Beats, row: number, check: "L4" | "L5") { const [at] = s.flow.lists![check], n = BEAT / s.flow.step!; return Float32Array.from(s.drawn.subarray(at + row * n, at + (row + 1) * n), (v) => v / 1000); }
/** Average 0 and spread 1, so that only the form counts. */
export function sameScale(x: Float32Array) { const mean = x.reduce((a, b) => a + b, 0) / x.length, wide = Math.sqrt(x.reduce((a, b) => a + (b - mean) ** 2, 0) / x.length) || 1; return x.map((v) => (v - mean) / wide); }

/** The way of some facts through one tree: the questions, and how long the way was. */
export interface Way { asked: { fact: number; value: number; limit: number; yes: boolean }[]; length: number }
export function way(tree: { feature: ArrayLike<number>; limit: ArrayLike<number>; left: ArrayLike<number>; right: ArrayLike<number> }, facts: number[], root = 0): Way {
  const asked: Way["asked"] = []; let node = root;
  while (tree.feature[node] >= 0) { const fact = tree.feature[node], yes = Math.fround(facts[fact]) <= tree.limit[node]; asked.push({ fact, value: facts[fact], limit: tree.limit[node], yes }); node = yes ? tree.left[node] : tree.right[node]; }
  return { asked, length: tree.limit[node] };
}
/** The facts of a moment, and its way through every tree. */
export function treesOf(s: Series, row: number) {
  const p = s.pack, facts = pointFacts(p.get("value"), row, 1440 / p.info.minutes), tree = { feature: p.get<Int8Array>("forest_feature"), limit: p.get<Float64Array>("forest_threshold"), left: p.get<Int32Array>("forest_left"), right: p.get<Int32Array>("forest_right") };
  return { facts, ways: Array.from(p.get<Int32Array>("forest_roots"), (root) => way(tree, facts, root)), usual: p.info.forestPath };
}
export const FACTS = ["the value", "the change in one step", "the gap to the last 10", "the gap to the last 60", "the gap to the same time"];
export const NAMES = CHECKS.map((c) => CHECK_WORDS[c].name);
export const modelOf = (k: number, kind: "beat" | "point") => CHECK_WORDS[CHECKS[k]].models[kind === "beat" ? "heart" : "point"];

/** The 200 trees for signals from any field. Every tree adds one small number; together they make a chance. */
import { loadJson } from "../../../../data/packs";

export interface Example { signal: number[]; features: number[]; each: number[]; chance: number; /** the questions of each tree: number, limit, 1 for "below the limit" */ ways: [number, number, number][][]; types: number[] }
export interface Flow { names: string[]; types: string[]; start: number; limit: number; examples: Record<string, Example>; used: number[]; learn: { signals: number; new: number; bad: number; loss: number[]; newLoss: number[]; some: { strange: number[][]; normal: number[][] } } }
export const loadTrees = () => loadJson<Flow>("flow/trees");
export const FIELDS: [string, string, string][] = [["social", "Social media", "attention for a post"], ["weather", "Weather sensor", "readings"], ["finance", "Exchange rate", "prices"], ["iot", "Connected device", "use of a device"], ["traffic", "Road traffic", "cars on a road"]];
export const chance = (sum: number) => 1 / (1 + Math.exp(-sum));
/** The chance after 0, 1, 2 … trees. */
export const sums = (start: number, each: number[]) => { const out = [start]; for (const v of each) out.push(out.at(-1)! + v); return out; };

const PARTS = ["first", "second", "third", "last"], WORDS: Record<string, string> = {
  varies: "the size of the ups and downs", relative_width: "the ups and downs against the level", level_1: "the strangest value", level_2: "the second strangest value", level_4: "the fourth strangest value", level_over3: "the share of strange values", level_over6: "the share of very strange values", level_place: "the place of the strangest value",
  local_1: "the biggest gap to the neighbours", local_2: "the second biggest gap to the neighbours", local_4: "the fourth biggest gap to the neighbours", local_over3: "the share of gaps to the neighbours", local_over6: "the share of very big gaps to the neighbours", local_place: "the place of the biggest gap",
  highest: "the highest value", lowest: "the lowest value", last: "the last value", first: "the first value", skew: "the tilt of the values to one side", tails: "the weight of extreme values", step_max: "the biggest step", step_middle: "the usual step", step_mean: "the average step", step_up: "the biggest step up", step_down: "the biggest step down",
  same_share: "the share of steps without a change", same_run: "the longest time without a change", different_values: "the share of different values", zeros: "the share of zeros", one_side_run: "the longest time on one side", slope: "the rise over time", line_rest: "the rest after a straight line", bend: "the bend", curve_rest: "the rest after a curve", jump: "the biggest change of level", jump_place: "the place of that change",
  repeat_1: "the likeness to the value before", repeat_2: "the likeness to two values before", repeat_best: "the strength of its repetition", repeat_best_at: "the time until it repeats", wave_top: "the strength of the main wave", wave_at: "the speed of the main wave", wave_mix: "the mix of its waves" };
export const plain = (name: string) => { const q = /^(mean|width)_q(\d)$/.exec(name); return q ? `${q[1] === "mean" ? "the level" : "the ups and downs"} in the ${PARTS[+q[2] - 1]} quarter` : WORDS[name] ?? name; };

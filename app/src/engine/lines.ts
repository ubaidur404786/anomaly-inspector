/** Cut a piece of a stored signal, ready to draw. */
import { pointTime } from "./alerts";
import type { Pack, PointInfo } from "../data/packs";
import type { Line } from "../ui/Strip";

/** Seconds as x for a stored signal. */
export function signalLine(pack: Pack<{ rate: number; gain: number }>, from: number, to: number): Line {
  const all = pack.get<Int16Array>("signal"), { rate, gain } = pack.info;
  const a = Math.max(0, Math.floor(from * rate)), b = Math.min(all.length, Math.ceil(to * rate));
  return { x: Float64Array.from({ length: b - a }, (_, i) => (a + i) / rate), y: Float32Array.from(all.subarray(a, b), (v) => v / gain) };
}

/** Dates as x for values that are measured every few minutes. */
export function pointLine(pack: Pack<PointInfo>, from = 0, to = Infinity): Line {
  const y = pack.get("value").slice(from, to);
  return { x: Float64Array.from(y, (_, i) => pointTime(pack.info, from + i)), y };
}

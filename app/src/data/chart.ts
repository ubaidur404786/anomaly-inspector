/** Finds saved readings and makes them short enough for a chart. Same result as `chart` of the server. */
import type { Readings } from "./source";

/** One reading after the other. `low` and `high` differ only where the file keeps the extremes of a small stretch. */
export interface Series { length: number; time: (i: number) => number; low: (i: number) => number; high: (i: number) => number; /** a longer pause than this (ms) breaks the line */ gap: number }

/** The first reading at or after `t`. */
export function firstFrom({ length, time }: Series, t: number) {
  let a = 0, b = length;
  while (a < b) { const m = (a + b) >> 1; if (time(m) < t) a = m + 1; else b = m; }
  return a;
}
const round = (v: number) => Math.round(v * 10000) / 10000;

/** Lowest and highest reading of each small stretch, so no short peak is lost. A pause becomes an empty point. */
export function chart(series: Series, from: number, to: number, points: number): Readings {
  const width = Math.max(to - from, points) / points, out: Readings = { time: [], low: [], high: [] };
  let bucket = -1, last = NaN, low = NaN, high = NaN, first = NaN;
  const close = () => { if (bucket >= 0) { out.time.push(Math.floor(first)); out.low.push(round(low)); out.high.push(round(high)); } };
  for (let i = firstFrom(series, from); i < series.length; i++) {
    const t = series.time(i), a = series.low(i), b = series.high(i);
    if (t > to) break;
    if (Number.isNaN(a)) continue;
    const k = Math.floor((t - from) / width);
    if (k !== bucket) {
      close();
      if (bucket >= 0 && t - last > series.gap) { out.time.push(Math.floor((t + last) / 2)); out.low.push(null); out.high.push(null); }
      bucket = k; first = t; low = a; high = b;
    } else { low = Math.min(low, a); high = Math.max(high, b); }
    last = t;
  }
  close();
  return out;
}

/** The rule for the compressor: too much work in the last hour, and for long enough. Calculated here, in the browser. */
import { loadJson, loadPack } from "../../../../data/packs";

export const HOUR = 3600000, QUIET = 24;
export interface Warning { since: number; raised: number; until: number }
export interface Try { hours: number; /** times the way from usual to the highest lasting level of February */ times: number; limit: number; false: number; /** time under false alarm, in percent */ share: number; /** hours after the reported start. null: not noticed */ late: number | null }
export interface Found { time: Float64Array; /** working time of the last hour, in percent */ value: Float32Array; motor: { start: number; step: number; low: Float32Array; high: Float32Array }; limit: number; hours: number; usual: number; warnings: Warning[]; /** how long it has been over the limit, in hours. -1: it is not */ over: Float32Array; report: { start: number; end: number }; march: number; tries: Try[]; mostShare: number }
interface Index { machines: { name: string; rule: { limit: number; lasting_hours: number; usual: number } | null }[]; readings: Record<string, Record<string, { start: number; step?: number; scale?: number }>>; reports: { machine: string; start: string; end: string }[] }

/** The first and last place of every stretch over the limit. A pause of more than an hour ends it. */
export function stretches(time: ArrayLike<number>, value: ArrayLike<number>, limit: number, from = 0, to = time.length) {
  const out: [number, number][] = [];
  for (let i = from, open = false; i < to; i++) { if (open && time[i] - time[i - 1] > HOUR) open = false; if (!(value[i] > limit)) { open = false; continue; } if (open) out.at(-1)![1] = i; else out.push([i, i]); open = true; }
  return out;
}
/** The same steps as find_warnings in Python. After a warning, a new one needs a quiet day. */
export function warn(time: ArrayLike<number>, value: ArrayLike<number>, limit: number, hours: number, from = 0, to = time.length): Warning[] {
  const out: Warning[] = [];
  for (const [a, b] of stretches(time, value, limit, from, to)) {
    if (time[b] - time[a] < hours * HOUR) continue;
    if (out.length && time[a] - out.at(-1)!.until < QUIET * HOUR) { out.at(-1)!.until = time[b]; continue; }
    let r = a; while (time[r] < time[a] + hours * HOUR) r++;
    out.push({ since: time[a], raised: time[r], until: time[b] });
  }
  return out;
}
/** Found, but only when it does not ring all the time. Then fewest false alarms, then earliest. */
export const usable = (t: Try, most: number) => t.late !== null && t.share <= most;
export const best = (tries: Try[], most: number) => tries.map((t, i) => ({ t, i })).filter(({ t }) => usable(t, most)).sort((a, b) => a.t.false - b.t.false || a.t.late! - b.t.late! || a.t.times - b.t.times)[0].i;

export async function loadRule(): Promise<Found> {
  const [pack, index, tried] = await Promise.all([loadPack<object>("cases/compressor-1"), loadJson<Index>("cases/index"), loadJson<{ tries: Try[]; mostShare: number }>("flow/rule")]);
  const name = "compressor 1", { limit, lasting_hours: hours, usual } = index.machines.find((m) => m.name === name)!.rule!, places = index.readings[name], w = places["working time"], m = places.Motor_current, report = index.reports.find((r) => r.machine === name)!;
  const time = Float64Array.from(pack.get<never>("working time time") as ArrayLike<number>, (v) => v + w.start), value = pack.get("working time"), over = new Float32Array(time.length).fill(-1), scaled = (k: string) => Float32Array.from(pack.get<never>(`Motor_current ${k}`) as ArrayLike<number>, (v) => v * m.scale!), ms = (s: string) => Date.parse(`${s}Z`);
  for (const [a, b] of stretches(time, value, limit)) for (let i = a; i <= b; i++) over[i] = (time[i] - time[a]) / HOUR;
  return { time, value, limit, hours, usual, over, warnings: warn(time, value, limit, hours), motor: { start: m.start, step: m.step!, low: scaled("min"), high: scaled("max") }, report: { start: ms(report.start), end: ms(report.end) }, march: time.findIndex((t) => t >= Date.UTC(2020, 2, 1)), tries: tried.tries, mostShare: tried.mostShare };
}
export const inReport = (f: Found, w: Warning) => w.raised <= f.report.end && w.until >= f.report.start;

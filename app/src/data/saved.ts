/** The source of the website: answers that the full system saved as files (src/export_site.py there).
 *  Only the visitor's own file is checked here, in the browser. */
import type { Layers } from "../features/architecture/figures";
import { loadJson, loadPack } from "./packs";
import { OWN_NAME, parse } from "../lib/time";
import { chart, type Series } from "./chart";
import { check, type Checked, type Rules } from "./ownFile";
import type { Answer, Architecture, Client, Forecast, Machine, Prices, Report, Savings, Side, Source, Tested, Verdict, Warning } from "./source";

interface Place { kind: "even" | "times" | "buckets" | "site"; pack: string; start: number; step?: number; scale?: number; rate?: number; gain?: number }
interface Index { machines: (Machine & { sensors: Record<string, { label: string; unit: string; longest_gap: number }> })[]; warnings: Warning[]; reports: Report[]; client: Client; texts: Record<string, string>; readings: Record<string, Record<string, Place>> }
export interface SavedForecasts {
  step: number; horizon: number; context: number; range: number; method: string; beside: string; side: Side; usual: number; limit: number; source: "rule" | "usual"; tested: Tested;
  grid: { start: number; value: (number | null)[] };
  moments: { at: number; error?: string; known: boolean; middle: number[]; low: number[]; high: number[]; simple: number[] | null; earlier: number; note: string; /** highest and lowest value of each possible path */ most?: number[]; least?: number[] }[];
}
const index = () => loadJson<Index>("cases/index");
const forecasts = (machine: string, sensor: string) => loadJson<SavedForecasts>(`cases/forecast-${machine}-${sensor}`.replaceAll(" ", "-"));
let own: Checked | null = null;

// The marks of the visitor stay in this browser. It may refuse to remember them, then they last until the page closes.
const KEY = "marks";
let marks: Record<string, Verdict> = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } })();
const markOf = (w: Warning) => `${w.machine} ${w.raised}`;
function keep(next: typeof marks) { marks = next; try { localStorage.setItem(KEY, JSON.stringify(marks)); } catch { /* not important */ } }
const forgetOwn = () => { own = null; keep(Object.fromEntries(Object.entries(marks).filter(([k]) => !k.startsWith(OWN_NAME)))); };

const EMPTY = -32768;
async function seriesOf(machine: string, sensor: string): Promise<Series> {
  if (machine === OWN_NAME && own) {
    const { time, value } = own.readings.get(sensor)!, read = (i: number) => value[i];
    return { length: time.length, time: (i) => time[i], low: read, high: read, gap: own.machine.sensors[sensor].longest_gap * 1000 };
  }
  const { readings, machines } = await index(), place = readings[machine]?.[sensor];
  if (!place) throw new Error("There are no readings with this name.");
  const pack = await loadPack<object>(place.pack), gap = machines.find((m) => m.name === machine)!.sensors[sensor].longest_gap * 1000;
  const { start } = place;
  if (place.kind === "buckets") {
    const low = pack.get<Int16Array>(`${sensor} min`), high = pack.get<Int16Array>(`${sensor} max`), step = place.step!, scale = place.scale!;
    const read = (list: Int16Array) => (i: number) => (list[i] === EMPTY ? NaN : list[i] * scale);
    return { length: low.length, time: (i) => start + i * step, low: read(low), high: read(high), gap: Math.max(gap, step) };
  }
  if (place.kind === "site") {
    const signal = pack.get<Int16Array>("signal"), read = (i: number) => signal[i] / place.gain!;
    return { length: signal.length, time: (i) => start + (i * 1000) / place.rate!, low: read, high: read, gap };
  }
  const value = pack.get(sensor), read = (i: number) => value[i], times = place.kind === "times" ? pack.get<Float64Array>(`${sensor} time`) : null;
  return { length: value.length, time: times ? (i) => start + times[i] : (i) => start + i * place.step!, low: read, high: read, gap };
}

/** The clearest saved warning that touches the stretch. Without a strength the longest one counts. */
export function touching(warnings: Warning[], from: number, to: number) {
  const size = (w: Warning) => w.strength ?? parse(w.until) - parse(w.since);
  return warnings.filter((w) => parse(w.since) <= to && parse(w.until) >= from).reduce<Warning | undefined>((a, b) => (a && size(a) >= size(b) ? a : b), undefined);
}
const NORMAL: Answer = { label: "Normal", sure: "maybe", source: "saved", type: null, where: null, facts: null, why: "", possible_causes: [], call: "", steps: [], cost: null, evidence: [] };

/** One saved forecast, compared with any limit. */
export function forecastFrom(f: SavedForecasts, asked: number | null, limit: number | null, side: Side | null): Forecast {
  const want = asked === null ? f.usual : Math.floor(asked / f.step) * f.step;
  const found = f.moments.reduce((a, b) => (Math.abs(b.at - want) < Math.abs(a.at - want) ? b : a));
  if (found.error) throw new Error(found.error);
  const { at } = found, way = side ?? f.side, line = limit ?? f.limit, first = Math.round((at - f.grid.start) / f.step);
  const slice = (from: number, n: number) => Array.from({ length: n }, (_, i) => f.grid.value[from + i] ?? null), before = slice(first - f.context, f.context), last = before[f.context - 1];
  const paths = way === "high" ? found.most : found.least, passes = (v: number) => (way === "high" ? v > line : v < line);
  return {
    at: new Date(at).toISOString(), step: f.step, time: Array.from({ length: f.horizon }, (_, i) => at + i * f.step), method: f.method, beside: f.beside, range: f.range,
    middle: found.middle, low: found.low, high: found.high, simple: found.simple, before: { time: Array.from({ length: f.context }, (_, i) => at - (f.context - i) * f.step), value: before },
    after: found.known ? slice(first, f.horizon) : null, limit: Math.round(line * 10000) / 10000, side: way, limit_source: limit !== null || way !== f.side ? "yours" : f.source,
    beyond_now: last !== null && passes(last), chance: paths ? paths.filter(passes).length / paths.length : null, earlier: found.earlier, note: found.note, tested: f.tested,
  };
}

const show = (v: number) => v.toLocaleString("en-US", Number.isInteger(v) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 }), cents = (v: number) => Math.round(v * 100) / 100;
/** The same estimate as server/money.py. Can be negative: then the false alarms cost more. */
export function savings(given: Prices, prevented: number, falseAlarms: number): Savings {
  const p = Object.fromEntries(Object.entries(given).map(([k, v]) => [k, cents(v)])) as Prices, hours = cents(p.stop_hours - p.planned_hours);
  return { avoided: cents(prevented * (hours * p.per_hour + p.emergency_repair - p.planned_repair) - falseAlarms * p.check),
    formula: `${prevented} x (${show(hours)} h x ${show(p.per_hour)} + (${show(p.emergency_repair)} - ${show(p.planned_repair)})) - ${falseAlarms} x ${show(p.check)}` };
}

const warnings = async () => [...(await index()).warnings, ...(own?.warnings ?? [])];
export const saved: Source = {
  machines: async () => [...(await index()).machines, ...(own ? [own.machine] : [])],
  // Marked ones follow at the end, as in the full system.
  warnings: async () => { const all = (await warnings()).map((w) => ({ ...w, verdict: marks[markOf(w)] ?? null })); return [...all.filter((w) => !w.verdict), ...all.filter((w) => w.verdict)]; },
  reports: async () => (await index()).reports,
  readings: async (machine, sensor, from, to, points) => chart(await seriesOf(machine, sensor), from, to, points),
  async investigate(machine, from, to) {
    const info = (await saved.machines()).find((m) => m.name === machine);
    if (!info) throw new Error("There is no recording with this name.");
    if (info.checked_from && to < parse(info.checked_from)) throw new Error("The method learned what is normal from this part, so it cannot judge it. Choose a later stretch.");
    return touching((await warnings()).filter((w) => w.machine === machine), from, to)?.answer ?? NORMAL;
  },
  forecast: async (machine, sensor, at, limit, side) => forecastFrom(await forecasts(machine, sensor), at, limit, side),
  moments: async (machine, sensor) => (await forecasts(machine, sensor)).moments.filter((m) => !m.error).map((m) => m.at).sort((a, b) => a - b),
  async write(question) {
    if (!("warning" in question)) return null;
    return (await index()).texts[question.warning] ?? null;
  },
  async mark(id, verdict) {
    const w = (await warnings()).find((one) => one.id === id);
    if (w) keep({ ...marks, [markOf(w)]: verdict });
  },
  architecture: () => loadJson<Architecture>("cases/architecture"),
  layers: () => loadJson<Layers>("cases/layers"),
  async checkOwn(name, text, calmShare) {
    const rules = await loadJson<Rules>("cases/own"), next = check(text, OWN_NAME, name.replace(/\.[^.]*$/, "").trim().slice(0, 60) || "My data", calmShare, rules);
    forgetOwn(); // with the marks: they belong to the old file
    own = next;
  },
  deleteOwn: async () => forgetOwn(),
  client: async () => (await index()).client,
  savings: async (prices, prevented, falseAlarms) => savings(prices, prevented, falseAlarms),
};

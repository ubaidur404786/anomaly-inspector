/** Words and moments for the forecast page. */
import type { Forecast, Machine, Tested, Warning } from "../../data/source";
import { parse } from "../../lib/time";

/** Counted from earlier forecasts, so it can never say 0% or 100%. */
export function chanceText(chance: number, earlier: number) {
  const least = Math.max(1, Math.ceil(100 / earlier)), percent = Math.round(chance * 100);
  return percent < least ? `less than ${least}%` : percent > 100 - least ? `more than ${100 - least}%` : `about ${percent}%`;
}

/** Average distance between a forecast and what really came. */
export function missed(forecast: number[] | null, real: (number | null)[] | null) {
  const gaps = (forecast ?? []).flatMap((v, i) => (real?.[i] == null ? [] : [Math.abs(v - real[i]!)]));
  return gaps.length ? gaps.reduce((a, b) => a + b) / gaps.length : null;
}

export const NAMES: Record<string, string> = { "ready model": "Forecast model (Chronos-2-small)", "stays as it is now": "Stays as it is now", "same as yesterday": "Same as yesterday", "same as last week": "Same as last week" };

/** Why a forecast is only a test, in plain words. */
export function doubts({ problems }: Tested) {
  const words: Record<string, string> = { beaten: "In the second half of the test another method was better.", short: "The test is too short to trust it.", range: "The range was too narrow in the test." };
  return problems.map((p) => words[p] ?? p);
}

/** Moments worth a look: the end of the recording, and just before each warning. */
export function momentsOf(machine: Machine, warnings: Warning[]) {
  const end = parse(machine.last);
  return [{ at: null as number | null, name: "Newest one we can check" }, { at: end, name: "End of the recording" },
    ...[...warnings].sort((a, b) => parse(a.since) - parse(b.since)).map((w, i) => ({ at: parse(w.since) as number | null, name: `Before warning ${i + 1}` }))];
}
/** The part of the past on the chart: three times the length of the forecast. */
export function chartOf(f: Forecast) {
  const at = parse(f.at), n = Math.min(f.before.time.length, 3 * f.time.length), value = f.before.value.slice(-n);
  return { readings: { time: f.before.time.slice(-n), low: value, high: value }, view: { from: at - n * f.step, to: at + f.time.length * f.step } };
}

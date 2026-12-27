/** The anomaly catcher for saved answers: every ball is one saved warning, or one real problem without a warning. */
import { mix, type Drop, type Rain } from "./rain";
import { CHECK_WORDS } from "../../catalog/checks";
import type { Net } from "./Nets";
import type { Forecast, Machine, Report, Warning } from "../../data/source";
import { moment, parse } from "../../lib/time";
import { number, reportOf } from "../../lib/format";
import { labelOf } from "../investigate/words";

export const FIVE = Object.values(CHECK_WORDS).map((c) => c.name);
/** The five models with their real names. The plain name stays below, because the answers use it. */
export const modelNets = (kind: "point" | "heart"): Net[] => Object.values(CHECK_WORDS).map((c) => ({ name: c.models[kind], plain: c.name }));
/** Some recordings were checked with one method. It stands in the place of the check that it is most like. */
const ALONE = {
  rule: { at: 0, name: "Working time rule", plain: "One fixed limit", say: "The compressor works more when air leaks. One fixed rule watches for that.", why: "is not used for the compressor. With so few leaks to learn from, one simple rule was as good, so we use the simple one." },
  twins: { at: 1, name: "TCN network", plain: "Compares twins", say: "Equal servers and disks are compared with each other. The one that differs gets stuck.", why: "is not used for storage systems. Here equal parts stand side by side, and comparing them works better." },
  model: { at: 2, name: "XGBoost", plain: "General model", say: "One model for all kinds of signals looks at this short example. It is not ready for this field yet.", why: "is not used here. This example has at most 128 readings, too few to learn what is normal." },
  seanet: { at: 4, name: "SEA-Net", plain: "For a new person", say: "A network that learned from other people reads pieces of 5 seconds. Pieces with a strange beat get stuck.", why: "is not used for a new person. It would first need this person's own normal heartbeats." },
};
const aloneOf = ({ method }: Machine) => (!method ? ALONE.rule : method.name.startsWith("Five checks") ? null : method.name === "SEA-Net" ? ALONE.seanet : method.name.startsWith("Compare") ? ALONE.twins : ALONE.model);

/** Always five nets, so the page looks the same for every problem. One that did not run says why. */
export function netsOf(machine: Machine): Net[] {
  const one = aloneOf(machine);
  return modelNets(machine.axis === "elapsed" ? "heart" : "point").map((net, i) => (!one ? net : i === one.at ? { name: one.name, plain: one.plain } : { name: net.name, why: `“${net.name}” ${one.why}` }));
}
export const sayOf = (machine: Machine) => aloneOf(machine)?.say ?? (machine.axis === "elapsed" ? "Every heartbeat falls through five checks. A strange one gets stuck." : "Every reading falls through five checks. A strange one gets stuck.");
/** The checks that agreed on a warning, by their place among the five. */
export function agreed(machine: Machine, w: Warning): boolean[] {
  const one = aloneOf(machine);
  return FIVE.map((name, i) => (one ? i === one.at : w.answer.evidence.some((e) => e.name === name && e.agrees)));
}

/** What went wrong, in few words. */
export const whatOf = (machine: Machine, w: Warning) => labelOf(machine, w.answer);

/** A missed problem has no warning. Its number is its place in the list of reports, below zero. */
export const missedId = (index: number) => -1 - index;

export function savedRain(machine: Machine, warnings: Warning[], reports: Report[], on: boolean[]): Rain {
  const drops: Drop[] = [];
  for (const w of warnings) {
    const real = !!reportOf(w, reports), cause = w.answer.possible_causes[0];
    drops.push({ net: agreed(machine, w).findIndex((v, i) => v && on[i]), real, tag: { id: w.id, at: parse(w.since), what: whatOf(machine, w), when: moment(parse(w.since), machine.axis),
      more: !real ? (machine.method ? "False alarm" : "No failure reported") : cause ? `Maybe: ${cause[0].toLowerCase()}${cause.slice(1)}` : "Real problem" } });
  }
  for (const { id, report: r } of missedOf(machine, warnings, reports)) drops.push({ net: -1, real: true, tag: { id, at: parse(r.start), what: "Missed", when: moment(parse(r.start), machine.axis), more: r.text } });
  const count = (real: boolean) => FIVE.map((_, k) => drops.filter((d) => d.net === k && d.real === real).length);
  return { real: count(true), wrong: count(false), missed: drops.filter((d) => d.net < 0 && d.real).length, drops: mix(drops) };
}
/** A problem in the part the method learned from was never checked, so it is not missed. */
const checked = (machine: Machine, r: Report) => !machine.checked_from || parse(r.end) >= parse(machine.checked_from);

/** The real problems without a warning. */
export const missedOf = (machine: Machine, warnings: Warning[], reports: Report[]) =>
  reports.map((report, i) => ({ id: missedId(i), report })).filter(({ report }) => checked(machine, report) && !warnings.some((w) => reportOf(w, [report])));

/** What a whole recording says about its method. */
export function tally(machine: Machine, warnings: Warning[], reports: Report[]) {
  const known = reports.filter((r) => checked(machine, r)), caught = known.filter((r) => warnings.some((w) => reportOf(w, [r]))).length;
  return { warnings: warnings.length, known: known.length, caught, wrong: warnings.filter((w) => !reportOf(w, reports)).length };
}

/** The test of a forecast as falling balls: did it see that the limit would be passed? */
export function forecastRain(f: Forecast | undefined, unit: string): Rain {
  const passed = f?.tested.passed[f.method], none = FIVE.map(() => 0);
  if (!f || !passed) return { drops: [], real: none, wrong: none, missed: 0 };
  const limit = `${f.tested.side === "low" ? "below" : "above"} ${number(f.tested.limit, unit)}`, many = (n: number, drop: Drop) => Array.from({ length: n }, () => drop);
  const missed = passed.limit_passed - passed.warned_right, last = FIVE.length - 1, at = (n: number) => none.map((_, i) => (i === last ? n : 0));
  return {
    real: at(passed.warned_right), wrong: at(passed.warned_wrong), missed,
    drops: mix([
      ...many(passed.warned_right, { net: last, real: true, tag: { id: null, what: "Seen in advance", more: `It really went ${limit}` } }),
      ...many(passed.warned_wrong, { net: last, real: false, tag: { id: null, what: "False alarm", more: `It did not go ${limit}` } }),
      ...many(missed, { net: -1, real: true, tag: { id: null, what: "Not seen coming", more: `It went ${limit}` } })]),
  };
}
export const FORECAST_NETS: Net[] = modelNets("point").map(({ name }, i) => (i === FIVE.length - 1 ? { name: "Forecast" } : { name, why: `“${name}” looks at readings that are already there. Only the forecast looks ahead.` }));
export const noForecastNets = (reason: string): Net[] => [...FORECAST_NETS.slice(0, -1), { name: "Forecast", why: reason }];

/** A short piece of the signal for the top of the nets, from 0 to 1. */
export function pulseOf(values: (number | null)[]): number[] {
  const known = values.filter((v) => v !== null), low = Math.min(...known), high = Math.max(...known);
  if (!known.length) return [0.5, 0.5];
  let last = known[0];
  return values.map((v) => { last = v ?? last; return (last - low) / (high - low || 1); });
}

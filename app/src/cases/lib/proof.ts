/** The texts of the Proof page and the test result beside each answer. {name} is a measured number from results/architecture.json. */
import type { Machine, Report, Warning } from "../data/source";
import { reportOf } from "./words";

export interface Verdict { id: string; stamp: string; look: "good" | "" | "bad"; result: string; but: string }
/** One line of truth for each field. Same ids as in domains.ts. */
export const VERDICTS: Verdict[] = [
  { id: "storage", stamp: "Good in the test", look: "good", result: "Found {storage_found} of {storage_failures} failures, with {storage_false} false alarms in {storage_normal} normal recordings.", but: "It learned from known failures of this kind of system. Decision trees do as well." },
  { id: "heart", stamp: "Good for some people", look: "", result: "For new people F1 was {seanet_low} to {seanet_high}, depending on luck while learning. 1 is perfect.", but: "For some people it fails completely. It is no medical tool." },
  { id: "server", stamp: "A little better than simple", look: "", result: "Balanced accuracy {human_model}. One simple limit reaches {human_simple}, and guessing gives 0.50.", but: "This is a test of the general model." },
  { id: "machine", stamp: "Good, but mostly not early", look: "good", result: "In the final test it noticed {final_seen} of {final_leaks} air leaks: {final_before} came {final_early} hours before the reported start, the others up to {final_late} hours after it. With {final_false} false alarms in {final_days} days, about {final_month} per month.", but: "It is one compressor with few leaks. Luck alone would do as well in {final_luck} of the cases." },
  { id: "taxi", stamp: "One example only", look: "", result: "One city and {taxi_problems} known events. The result is in the list below.", but: "It does not know the calendar, so it cannot say that a day is a holiday." },
  { id: "more", stamp: "Not ready", look: "bad", result: "Balanced accuracy {fields_low} to {fields_high}, and guessing gives 0.50.", but: "Do not use it for a decision." },
];
export const OWN: Verdict = { id: "own", stamp: "Many false alarms", look: "", result: "On website data it found {own_hours_found} of the problems, and {own_hours_right} of the warnings were right.", but: "It was not tested on other kinds of data. Check every warning yourself." };

export const RULES = [
  "Test data is never used for learning. Machine data is split by time: learn from the past, test on what came later.",
  "The last months of the compressor, with {final_leaks} other leaks, were locked. We opened them once, at the very end, and changed no rule after that.",
  "Every method runs against a simple one. If the simple one is as good, we say so.",
  "Failures stay on this page. You can open each of them above.",
];
export const OPEN = [
  "That a warning prevents a stop. For most leaks our warning came after the reported start.",
  "How the methods work in your company. Every number here comes from public data.",
  "Real time. This website plays recordings. No real failure has happened yet on a device that was connected live.",
  "The money. The prices are examples until you enter your own.",
];

/** The test result that stands beside an answer. */
export function trust(machine: Machine) {
  if (machine.method) return machine.own ? machine.method.tested : `On this recording: ${machine.method.result}`;
  return "In the final test on {final_leaks} later leaks it noticed {final_seen}: {final_before} was {final_early} hours before its reported start, the others up to {final_late} hours after it. It gave {final_false} false alarms in {final_days} days. The leak you see here helped to choose the rule.";
}

/** A recording on which the method found nothing right. */
export const failed = (machine: Machine) => /Found 0 of|missed this one/.test(machine.method?.result ?? "");

/** What the user marked, for each machine with at least one mark. */
export function marksOf(machines: Machine[], warnings: Warning[]) {
  return machines.map((machine) => {
    const own = warnings.filter((w) => w.machine === machine.name);
    return { machine, real: own.filter((w) => w.verdict === "real").length, wrong: own.filter((w) => w.verdict === "false").length, open: own.filter((w) => !w.verdict).length };
  }).filter((m) => m.real + m.wrong > 0);
}

/** What the data itself says about a warning. null: nobody marked the truth. */
export function truthOf(machine: Machine, warning: Warning, reports: Report[]) {
  if (machine.own) return null;
  const real = !!reportOf(warning, reports);
  if (!machine.method) return real ? { real, text: "The operator reported a failure at this time" } : { real, text: "No failure was reported at this time" };
  return real ? { real, text: "The data marks a real problem here too" } : { real, text: "False alarm: the data marks nothing here" };
}

/** The rows of the list. The number of a missed problem is below zero, see missedId. */
import type { Machine, Report, Warning } from "../../data/source";
import { reportOf } from "../../lib/format";
import { parse } from "../../lib/time";
import { comesFromTwins } from "./words";
import { missedOf, whatOf } from "../nets/savedNets";

export interface Row { id: number; name: string; start: string; strength?: number | null; look: "real" | "wrong" | "missed" | "open"; truth: string }

export function rowsOf(machine: Machine, warnings: Warning[], reports: Report[]): Row[] {
  const found = warnings.map((w): Row => {
    const real = !!reportOf(w, reports), base = { id: w.id, name: machine.own ? "Warning" : comesFromTwins(machine, w.answer) ? w.answer.evidence[0].name : whatOf(machine, w), start: w.since, strength: w.strength };
    // Nobody marked the truth in the visitor's own file.
    if (machine.own) return { ...base, look: "open", truth: "" };
    return real ? { ...base, look: "real", truth: machine.method ? "Real" : "Reported" } : { ...base, look: "wrong", truth: machine.method ? "False alarm" : "Not reported" };
  });
  return [...found, ...missedOf(machine, warnings, reports).map(({ id, report }): Row => ({ id, name: report.text, start: report.start, look: "missed", truth: "Missed" }))].sort((a, b) => parse(a.start) - parse(b.start));
}

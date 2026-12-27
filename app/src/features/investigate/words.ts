/** The three parts of an answer in few words: label, cause, explanation. Every number comes from the saved facts. */
import type { Answer, Machine } from "../../data/source";
import { HOUR, duration } from "../../lib/time";
import { number } from "../../lib/format";

/** What went wrong. The shape names are not reliable for a machine with its own rule. */
export const labelOf = (machine: Machine, answer: Answer) => (machine.method ? answer.type ?? "Unusual" : "Works too much");
/** Storage systems: equal parts are compared, so the method names the part itself. */
export const comesFromTwins = (machine: Machine, answer: Answer) => !machine.own && !!machine.method?.name.startsWith("Compare") && answer.evidence.length > 0;

export function causeOf(machine: Machine, answer: Answer): { title: string; main: string; note: string } {
  const guess = answer.possible_causes.map((c, i, all) => (i ? `${i === all.length - 1 ? "or " : ""}${c[0].toLowerCase()}${c.slice(1)}` : c)).join(", ");
  if (comesFromTwins(machine, answer)) return { title: "Cause", main: answer.evidence[0].name, note: guess && `Possible reason: ${guess}. A guess, not proven.` };
  return guess ? { title: "Possible cause", main: guess, note: "A guess, not proven." } : { title: "Possible cause", main: "Not known", note: "The data gives no hint." };
}

/** At most two short sentences. */
export function explain(machine: Machine, answer: Answer): string {
  const { facts, where } = answer;
  if (!facts || !where) return answer.why;
  if (comesFromTwins(machine, answer)) return answer.evidence[0].text;
  const usual = number(facts.usual, facts.unit), peak = number(facts.peak, facts.unit), lasted = facts.hours_lasting * HOUR;
  if (usual === peak) return answer.why;
  const name = machine.sensors[where.sensors[0]]?.label ?? where.sensors[0];
  return `${name} ${facts.peak > facts.usual ? "rose" : "fell"} from its usual ${usual} to ${peak}.${(machine.axis ?? "date") === "date" && lasted >= 60000 ? ` It stayed unusual for ${duration(lasted)}.` : ""}`;
}

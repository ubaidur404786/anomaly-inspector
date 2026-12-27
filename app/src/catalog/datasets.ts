/** The dataset cards of the first popup. Every measured number is read from the result files: {name} comes from
 *  cases/architecture.json, and `score` reads the tables there. Never type a result into this file. */
import type { Architecture, Machine } from "../data/source";
import { fill } from "./architecture";
import { DOMAINS } from "./domains";

export interface Series { name: string; score: string; check: string }
export interface Dataset {
  id: string; name: string; domain: string; badge: string; look: "good" | "" | "bad";
  /** the big number. null: there is no fair number to show */
  score: ((found: Architecture) => string) | null;
  /** what the number means, or why there is none */
  meaning: string;
  /** opened with "Details" */
  method: string; test: string; weak: string; source: string; licence: string;
  /** names of the recordings, as in domains.ts */
  cases: string[];
  /** only results, because we may not show the data */
  results?: (found: Architecture) => Series[];
}

const percent = (value: string) => `${Math.round(+value * 100)}%`;
/** "88 to 100%" */
function range(values: string[]) {
  const all = values.map(Number), low = percent(`${Math.min(...all)}`), high = percent(`${Math.max(...all)}`);
  return low === high ? low : `${low.slice(0, -1)}–${high}`;
}
/** The best check on each website series. */
export function websites({ tables }: Architecture): Series[] {
  const { head, rows } = tables.points;
  return head.slice(1).map((name, k) => {
    const top = Math.max(...rows.map((r) => +r[k + 1])), best = rows.filter((r) => +r[k + 1] === top).map((r) => r[0]);
    return { name, score: percent(`${top}`), check: best.length === rows.length ? "All five checks" : best.join(", ") };
  });
}

export const DATASETS: Dataset[] = [
  { id: "shad", name: "SHAD", domain: "Storage systems", badge: "Tested", look: "good", score: ({ numbers }) => numbers.storage_where.text, meaning: "right broken part first",
    method: "A small network compares three equal servers.", test: "{storage_found} of {storage_failures} failures found, {storage_false} false alarms in {storage_normal} normal recordings.", weak: "It learned from known failures of this system.",
    source: "https://github.com/scality/shad", licence: "AGPL-3.0", cases: ["storage disk", "storage cut", "storage slow", "storage program", "storage missed"] },
  { id: "heart", name: "MIT-BIH", domain: "Heartbeats", badge: "Tested", look: "good", score: ({ tables }) => range(tables.beats.rows.find((r) => r[0] === "Usual range")!.slice(1)), meaning: "F1 score, three known people",
    method: "The check “Usual range” alone. The dashboard needs two checks to agree, so it can find less.", test: "For new people we use SEA-Net: F1 {seanet_low} to {seanet_high}.", weak: "It fails for some people. Not a medical tool.",
    source: "https://physionet.org/content/mitdb/1.0.0/", licence: "ODC-BY 1.0", cases: ["heart easy", "heart medium", "heart hard", "new patient", "new patient failed"] },
  { id: "kpi", name: "AIOps KPI", domain: "Websites", badge: "Tested", look: "good", score: (found) => range(found.tables.points.rows[0].slice(1).map((_, k) => `${Math.max(...found.tables.points.rows.map((r) => +r[k + 1]))}`)), meaning: "best F1 score on three series",
    method: "Five checks. We show the best one for each series.", test: "Three of {kpi_series} series, problems marked by people.", weak: "The licence of the data is not clear, so we show results and no chart.",
    source: "https://github.com/NetManAIOps/KPI-Anomaly-Detection", licence: "not clear for the data", cases: [], results: websites },
  { id: "metro", name: "MetroPT-3", domain: "Train compressor", badge: "Small test", look: "", score: ({ numbers }) => `${numbers.final_seen.text} of ${numbers.final_leaks.text}`, meaning: "air leaks noticed, mostly late",
    method: "One rule: the compressor works more than {rule_limit} of the last hour.", test: "{final_before} leak was noticed before its reported start. About {final_month} false alarms per month.", weak: "One compressor with few leaks.",
    source: "https://archive.ics.uci.edu/dataset/791/metropt+3+dataset", licence: "CC BY 4.0", cases: ["compressor 1"] },
  { id: "nab", name: "NAB", domain: "Taxi, machine, cloud", badge: "Demo", look: "", score: null, meaning: "Too few known problems for a score",
    method: "Five checks. Two must agree.", test: "Each recording shows its own result.", weak: "Three recordings are examples, not a test.",
    source: "https://github.com/numenta/NAB", licence: "MIT", cases: ["city taxis", "machine temperature", "cloud server"] },
  { id: "rats", name: "RATs40K", domain: "Weather, traffic, finance…", badge: "Demo only", look: "bad", score: null, meaning: "Needs more training",
    method: "XGBoost on {features} numbers about each signal.", test: "Outside of servers: balanced accuracy {fields_low} to {fields_high}. Guessing gives 0.50.", weak: "Its labels were written by an AI. We need labels from people.",
    source: "https://huggingface.co/datasets/day3/RATs40K-3view", licence: "Apache 2.0, as the public copy says", cases: ["example weather", "example traffic", "example finance", "example iot", "example social"] },
];

export const datasetOf = (one: string) => DATASETS.find((d) => d.cases.includes(one))!;
export const problemsOf = (set: Dataset) => set.cases.map((id) => DOMAINS.flatMap((d) => d.cases).find((c) => c.id === id)!);
/** These two test SEA-Net on people it has never seen. */
export const EXPERIMENTS = ["new patient", "new patient failed"];

/** The details of a card as short lines: what, and the text. */
export const detailsOf = (set: Dataset, found: Architecture): [string, string][] => [["Method", set.method], ["Test", set.test], ["Weak point", set.weak], ["Licence", set.licence]].map(([a, b]) => [a, fill(b, found.numbers)]);

/** The result on one recording in a few words. */
export function shortResult(machine: Machine | undefined): { text: string; look: Dataset["look"] } {
  const result = machine?.method?.result ?? "";
  if (/missed this one/.test(result)) return { text: "Missed", look: "bad" };
  const [, found, all] = /Found ([\d,]+) of ([\d,]+)/.exec(result) ?? [], wrong = /([\d,]+) false alarms?/.exec(result)?.[1] ?? "0";
  if (!found) return { text: machine?.rule ? "One fixed rule" : "", look: "" };
  return { text: `${found} of ${all} found${wrong === "0" ? "" : `, ${wrong} false alarm${wrong === "1" ? "" : "s"}`}`, look: found === "0" ? "bad" : found === all && wrong === "0" ? "good" : "" };
}

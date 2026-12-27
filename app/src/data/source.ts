/** What the pages ask for. The answer format is the one of the full system. */
import type { Layers } from "../features/architecture/figures";
export interface Answer {
  label: "Anomaly" | "Normal"; sure: string; source: string; type: string | null;
  where: { start: string; end: string; sensors: string[] } | null;
  facts: { usual: number; now: number; peak: number; unit: string; change_percent: number | null; hours_lasting: number; hours_left: number | null } | null;
  why: string; possible_causes: string[];
  /** What to do, from guidance.yaml. A step without a source is general advice. */
  call: string; steps: { do: string; source: { title: string; url: string } | null }[];
  cost: { at_risk: number; formula: string; currency: string; example_prices: boolean } | null;
  /** What each check saw. Empty for a machine with one rule. */
  evidence: { name: string; agrees: boolean; text: string }[];
}
export interface Sensor { label: string; unit: string }
export interface Rule { sensor: string; limit: number; lasting_hours: number; usual?: number }
/** How a place in the readings is named: by date, by minutes since the start, or by counting. */
export type Axis = "date" | "elapsed" | "count";
/** How a recording was checked, and how good that was on this very recording. */
export interface Method { name: string; how: string; result: string; tested: string }
export interface Machine { name: string; title: string; about: string; first: string; last: string; sensors: Record<string, Sensor>; rule: Rule | null; axis?: Axis; truth?: string; note?: string; stops?: boolean; checked_from?: string; /** readings with a tested forecast */ forecast?: string[]; method?: Method; /** the user's own file */ own?: boolean; /** how the file was read */ notes?: string[]; calm_share?: number }
export type Verdict = "real" | "false" | null;
export interface Warning { id: number; machine: string; since: string; raised: string; until: string; verdict: Verdict; answer: Answer; /** only for saved answers: how far above the limit */ strength?: number | null }
export interface Report { machine: string; start: string; end: string; text: string }
/** Lowest and highest reading of each small stretch. null marks a pause without data. */
export interface Readings { time: number[]; low: (number | null)[]; high: (number | null)[] }
/** Where the readings go next. Every list belongs to `time`, one value for each step. */
export interface Forecast {
  at: string; step: number; time: number[]; method: string; beside: string; range: number;
  middle: number[]; low: number[]; high: number[]; simple: number[] | null;
  before: { time: number[]; value: (number | null)[] };
  /** What really came, if the recording knows it. */
  after: (number | null)[] | null;
  limit: number; side: Side; limit_source: "yours" | "rule" | "usual"; beyond_now: boolean;
  /** null: the test found it no better than guessing. */
  chance: number | null; earlier: number; note: string; tested: Tested;
}
export type Side = "high" | "low";
/** How wrong each method was on the second half of its test. */
export interface Tested {
  chosen: string; error: Record<string, number>; tested_on: number; recordings: number; limit: number; side: Side; problems: string[];
  passed: Record<string, { inside_range: number | null; limit_passed: number; warned_right: number; warned_wrong: number }>;
}
export type Prices = Record<"per_hour" | "stop_hours" | "planned_hours" | "emergency_repair" | "planned_repair" | "check", number>;
export interface Client { currency: string; example_prices: boolean; machines: Record<string, Prices> }
export interface Savings { avoided: number; formula: string }

/** One warning, or one stretch of a machine. */
export type Question = { warning: number } | { machine: string; from: number; to: number };

/** One number for the Architecture page, with the file it was read from. */
export interface Fact { text: string; from: string }
export interface Table { title: string; head: string[]; rows: string[][]; /** first cell of the row that the app uses */ used: string | null; note: string; from: string }
export interface Architecture { numbers: Record<string, Fact>; tables: Record<string, Table> }

export interface Source {
  machines(): Promise<Machine[]>;
  warnings(): Promise<Warning[]>;
  reports(): Promise<Report[]>;
  readings(machine: string, sensor: string, from: number, to: number, points: number): Promise<Readings>;
  investigate(machine: string, from: number, to: number): Promise<Answer>;
  forecast(machine: string, sensor: string, at: number | null, limit: number | null, side: Side | null): Promise<Forecast>;
  /** The checked text of the AI, if one was saved. */
  write(question: Question): Promise<string | null>;
  /** The moments with a saved forecast, in order. */
  moments(machine: string, sensor: string): Promise<number[]>;
  mark(id: number, verdict: Verdict): Promise<void>;
  architecture(): Promise<Architecture>;
  /** What our models answered inside, for the drawings. */
  layers(): Promise<Layers>;
  /** Read and check the user's own CSV. It replaces the one before. */
  checkOwn(name: string, text: string, calmShare: number): Promise<void>;
  deleteOwn(): Promise<void>;
  client(): Promise<Client>;
  savings(prices: Prices, prevented: number, falseAlarms: number): Promise<Savings>;
}

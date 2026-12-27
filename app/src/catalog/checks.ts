/** Every text about cases and checks in one place, in plain words. */
import type { Check } from "../data/packs";

export const CHECK_WORDS: Record<Check, { name: string; asks: string; point: string; heart: string; /** short names of the models beside the nets */ models: { point: string; heart: string } }> = {
  L1: { name: "Usual range", asks: "Is this number (or its timing) far from normal?", point: "Robust z-score", heart: "Height, spread and time since the last beat", models: { point: "Robust z-score", heart: "Robust z-score" } },
  L2: { name: "Look back", asks: "Have we seen this before?", point: "Same time on the last 7 days", heart: "Distance to the closest normal shape", models: { point: "Same time on earlier days", heart: "Closest normal beat" } },
  L3: { name: "Odd one out", asks: "Is it easy to separate from the rest?", point: "Isolation Forest", heart: "PCA and Isolation Forest", models: { point: "Isolation Forest", heart: "PCA + Isolation Forest" } },
  L4: { name: "Simple network", asks: "Did it do what a small network expected?", point: "Dense network, predicts the next value", heart: "Dense autoencoder, redraws the beat", models: { point: "Dense network", heart: "Dense autoencoder" } },
  L5: { name: "Pattern network", asks: "Did it do what a pattern network expected?", point: "TCN, predicts the next value", heart: "1D-CNN autoencoder, redraws the beat", models: { point: "TCN", heart: "1D-CNN autoencoder" } },
};

export interface CaseWords {
  id: string; pack: string; kind: "point" | "heart" | "patient" | "storage"; short: string; question: string; story: string;
  value: string; also: string; source: string; windows?: string[]; group?: { pack: string; label: string }[]; first?: number;
}

const HEART_SOURCE = "MIT-BIH Arrhythmia Database, Beth Israel Hospital, Boston (ODC-BY 1.0). Two heart doctors labelled every beat.";
const NAB_SOURCE = "Numenta Anomaly Benchmark (MIT licence).";

export const CASES: CaseWords[] = [
  {
    id: "taxi", pack: "taxi", kind: "point", short: "New York taxis", question: "Which days were not normal days?",
    story: "Taxi passengers in New York follow a strong daily rhythm. A holiday or a storm breaks it, but the numbers still look possible. You need to know what is usual for this hour.",
    value: "Passengers in 30 minutes", also: "Shop sales, website visits, electricity use, bookings",
    source: `NYC Taxi and Limousine Commission, through the ${NAB_SOURCE}`,
    windows: ["Marathon, clocks change", "Thanksgiving", "Christmas", "New Year", "Snow storm"], first: 0,
  },
  {
    id: "machine", pack: "machine", kind: "point", short: "Factory machine", question: "Is this machine about to break?",
    story: "One temperature sensor sits inside a large machine. It broke down completely in February. An early warning in January was hard to see. A repair before the breakdown is much cheaper than one after it.",
    value: "Temperature", also: "Pumps, lifts, wind turbines, cooling rooms",
    source: `A real industrial machine, from the ${NAB_SOURCE}`,
    windows: ["Labelled problem", "Planned shutdown", "Early warning, hard to see", "The machine breaks down"], first: 3,
  },
  {
    id: "server", pack: "server", kind: "point", short: "Cloud server", question: "When did the server start to fail?",
    story: "A server in a cloud data centre is measured every 5 minutes. Most of the time it is calm. Then short, sharp jumps appear, and at the end the whole system fails.",
    value: "Server measurement", also: "Payment systems, apps, networks, call centres",
    source: `An Amazon cloud server, from the ${NAB_SOURCE}`,
    windows: ["Labelled problem", "Sharp jump", "The system fails"], first: 1,
  },
  {
    id: "heart", pack: "heart_medium", kind: "heart", short: "Heartbeats", question: "Which heartbeats are different?",
    story: "In a heartbeat, every single value can be ordinary while the shape or the timing is wrong. So the checks look at whole beats. They first learned this person's normal beats.",
    value: "Heart signal (mV)", also: "Engine cycles, machine presses, walking patterns, repeated production steps",
    source: HEART_SOURCE,
    group: [{ pack: "heart_easy", label: "Person 1: easy" }, { pack: "heart_medium", label: "Person 2: medium" }, { pack: "heart_hard", label: "Person 3: hard" }],
  },
  {
    id: "new-patient", pack: "patient_good", kind: "patient", short: "A new person", question: "Something is wrong, but where?",
    story: "Often people only know “something went wrong in this period”. The SEA-Net network learned from such yes/no labels, 5 seconds at a time. Nobody told it where to look, and it has never seen these two people.",
    value: "Heart signal (mV)", also: "Bad production batches, customer complaints, night shifts with a problem",
    source: HEART_SOURCE,
    group: [{ pack: "patient_good", label: "A person it works for" }, { pack: "patient_bad", label: "A person it fails on" }],
  },
  {
    id: "storage", pack: "storage/index", kind: "storage", short: "Storage system", question: "Which part of the system broke?",
    story: "Three equal servers with twelve disks keep the files of many customers. 171 sensors report every minute. When one part breaks, many signals change at once, so it is hard to see which part is the cause.",
    value: "Readings", also: "Production lines, wind farms, power grids, groups of equal machines",
    source: "SHAD, a real storage system by Inria and Scality (AGPL-3.0). The failures were caused on purpose, so the real answer is known.",
  },
];

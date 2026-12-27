/** The texts of the Architecture page. {name} is a measured number from results/architecture.json. */
import type { Architecture } from "../data/source";
import { MONEY, PLACE, RANGE, type Formula, type MethodId } from "./methods";

/** Put the measured numbers into a text. An unknown name stays visible, and a test looks for it. */
export const fill = (text: string, numbers: Architecture["numbers"]) => text.replace(/\{(\w+)\}/g, (all, name) => numbers[name]?.text ?? all);
/** The files behind the numbers of a text. */
export const filesOf = (texts: string[], numbers: Architecture["numbers"]) => [...new Set(texts.flatMap((s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => numbers[m[1]]?.from).filter(Boolean)))] as string[];

export interface Step { id: string; name: string; short: string; text: string[]; formula?: Formula; tables?: string[] }
export const SYSTEM: Step[] = [
  { id: "sensor", name: "Sensor or file", short: "readings come in", text: ["A connected device sends one reading after the other. A saved recording is read from a file.", "This website has no connected sensor. It shows recordings, and always calls them “Replay”."] },
  { id: "database", name: "Database", short: "keeps everything", text: ["In the full system all readings and warnings are kept in one DuckDB file on one computer. This website uses files saved from it. Your marks and your own file stay in your browser.", "For a long time, each small stretch keeps its lowest and highest reading, so a short peak never disappears from the chart."] },
  { id: "detect", name: "Detect", short: "is it unusual?", text: ["Each kind of problem has its own method, because no method was best everywhere. The cards below show them.", "We compare every method with a simple one and show both results, also where the simple one wins.", "This test is for the general model. In the app it decides only for the short examples of “More fields”; the other fields have their own test."], tables: ["yes_no"] },
  { id: "where", name: "Where", short: "start and end", text: ["The exact place is marked inside the unusual stretch. We tried simple formulas too, but this method marked the right place best: overlap {where_overlap} against {where_simple}."], formula: PLACE, tables: ["where"] },
  { id: "type", name: "Type", short: "what it looks like", text: ["A model names the shape, for example a sudden jump or a slow rise. It is right in {type_right} of the cases, and the right one is among the first three in {type_top}.", "So the app says “looks like” and shows how sure it is. It names a type for the compressor and the short examples."], tables: ["type"] },
  { id: "facts", name: "Facts", short: "numbers in a list", text: ["Code collects the facts: how high, how long, how far above usual. Every later text may only use numbers from this list.", "The possible causes and the next steps come from a list written by people. A possible cause is always a guess, never a proof."] },
  { id: "cost", name: "Cost", short: "an estimate", text: ["A fixed formula with your prices. No model guesses the money."], formula: MONEY },
  { id: "text", name: "Text", short: "why, in words", text: ["A fixed text is always there. A small language model writes the same facts in its own words: Qwen3-0.6B with {size_writer} weights, and {size_learned} more that we trained. It ran before, on our computer. This website shows its saved texts.", "It never decides anything. Alone, it finds problems much worse than the small model:"], tables: ["alone"] },
  { id: "check", name: "Check", short: "every number", text: ["Code compares every number in the text of the AI with the facts. If one is wrong, you see the fixed text instead.", "In our last test in the app, {app_right} of {app_texts} texts passed."], tables: ["writer"] },
  { id: "card", name: "Card", short: "what you see", text: ["What, where, why, what to do, and what it could cost. You can mark a warning as real or as a false alarm, and the app counts both."] },
];
export const BESIDE: Step[] = [
  { id: "history", name: "Saved readings", short: "of the last days", text: ["The forecast needs a longer stretch without big pauses. If too much is missing, the app makes no forecast and says why."] },
  { id: "forecast", name: "Forecast", short: "what comes next", text: ["Chronos-2-small, a ready model with {size_forecast} weights. We did not train it. Simple forecasts such as “same as yesterday” run beside it, and the better one is used.", "A forecast is no early warning: it saw {forecast_leaks_seen} of the {forecast_leaks} times when the compressor passed its limit."], tables: ["forecast compressor 1"] },
  { id: "range", name: "Range", short: "how sure is it?", text: ["The range should hold {forecast_range} of the real values. The app shows how often it really did."], formula: RANGE },
];

export interface Field { id: string; problem: string; data: { name: string; source: string; licence: string; shape: string; labels: string; split: string }[]; methods: MethodId[]; tables: string[]; weak: string[] }
const NAB = { source: "Numenta Anomaly Benchmark", licence: "MIT" };
const marked = (k: string, what: string) => `{${k}_problems} ${what}, marked by people. {${k}_tested} of them reach into the test part. Marked stretches are left out while the method learns and sets its limits`;
const split = (k: string) => `first {${k}_learn}: learn normal. Next {${k}_limits}: set the limits. The rest: test`;
/** Same ids as in domains.ts. */
export const FIELDS: Field[] = [
  { id: "machine", problem: "A machine that breaks without a warning stops the production. We look for the first signs in its sensors: an air leak in a compressor, or a temperature that does not fit.",
    data: [{ name: "Train compressor", source: "MetroPT-3, metro of Porto", licence: "CC BY 4.0", shape: "{metro_rows} readings of {metro_sensors} sensors", labels: "{metro_leaks} air leaks from the repair reports", split: "{metro_learn} readings: learn normal. {metro_choose}: choose the rule, with one leak. {metro_locked}: final test with {final_leaks} other leaks, opened once" },
      { name: "Machine temperature", ...NAB, shape: "{temp_rows} readings, one every {temp_minutes} minutes, {temp_from} to {temp_to}", labels: marked("temp", "problems"), split: split("temp") }],
    methods: ["rule", "points"], tables: ["final", "warning", "points", "forecast compressor 1", "forecast machine temperature"],
    weak: ["Most leaks are noticed after they begin. In the final test only {final_before} of {final_leaks} leaks was noticed before its reported start, by {final_early} hours. The others came up to {final_late} hours after it.", "The rule also gave {final_false} false alarms in {final_days} watched days, about {final_month} per month.", "The final test has {final_leaks} leaks of one machine. Another compressor needs its own healthy weeks first.", "One other method had fewer false alarms in the final test. We did not switch: choosing by the final test would make it worthless.", "The general model is not used to find compressor problems: it called {compressor_wrong} of the healthy hours a problem."] },
  { id: "server", problem: "A server gets slow or stops, and customers notice it first. We look for the moment when its numbers leave the usual range.",
    data: [{ name: "Cloud server", ...NAB, shape: "{cloud_rows} readings, one every {cloud_minutes} minutes, {cloud_from} to {cloud_to}", labels: marked("cloud", "problems"), split: split("cloud") },
      { name: "Test of the general model", source: "KPI data of websites (AIOps challenge)", licence: "MIT for the repository; it does not say if this covers the data", shape: "{kpi_series} series, cut into windows of {window} points", labels: "marked by people", split: "half of the series: choose the limit. The other half: test" }],
    methods: ["points", "general"], tables: ["points", "yes_no", "final_yes_no", "type", "forecast cloud server"],
    weak: ["The general model is only a little better than one simple limit: {human_model} against {human_simple}. It decides nothing for the cloud server.", "The recording of the cloud server is only two weeks long. Its number of false alarms says little about a whole year."] },
  { id: "storage", problem: "Three servers with twelve disks work together. When one part fails, all of them become slow. The question is not only when, but which part.",
    data: [{ name: "Storage system", source: "SHAD, by Inria and Scality (arXiv 2610.01168)", licence: "AGPL-3.0", shape: "{storage_sensors} sensors, one value each minute, about {storage_rows} minutes in each recording", labels: "real failures, caused on purpose: which part, and when", split: "{storage_learned} recordings: learn and choose. {storage_locked} recordings: opened once, at the end. The app shows {storage_shown} of these" }],
    methods: ["twins"], tables: ["storage", "storage_kinds", "forecast storage disk, downloads", "forecast storage disk, answer time"],
    weak: ["A network is not clearly needed. Decision trees with the same labels do as well: {trees_when} against {storage_when} for the moment, {trees_where} against {storage_where} for the part.", "Our network learned from known failures. For a new system you need such examples first. Without them, use our rules alone: they find the broken part as often, but the moment less well.", "In the final test it found {storage_found} of {storage_failures} failures, with {storage_false} false alarms in {storage_normal} normal recordings. The ones it missed are mostly slow networks and single stopped programs.", "It needs equal parts to compare. A single machine has no twin."] },
  { id: "heart", problem: "Most heartbeats have the same shape. We look for the ones that differ. The same idea works for engine cycles or repeated production steps. This is no medical tool.",
    data: [{ name: "Heart recordings", source: "MIT-BIH Arrhythmia Database", licence: "ODC-BY 1.0", shape: "{heart_rate} values per second. Three persons with {heart_least} to {heart_most} beats to learn from, and whole recordings for new persons", labels: "every beat, marked by two heart doctors. The five checks learn only from beats marked as normal, so a new person needs such marks first", split: "Five checks: the first part of each person learns, the last part tests. SEA-Net: {people_learn} recordings learn, {people_choose} choose, {people_test} test, and no person is on both sides" }],
    methods: ["beats", "seanet"], tables: ["beats", "people"],
    weak: ["For the hard person, the simplest check alone is best, and the networks are much worse.", "SEA-Net depends on luck while it learns: three runs gave F1 from {seanet_low} to {seanet_high}.", "On the same last part of the recordings, three simple facts from the person's own normal beats reach {facts_same}, and SEA-Net {seanet_same}. SEA-Net is useful when nothing is known about the person yet."] },
  { id: "taxi", problem: "Demand has a rhythm: day and night, week and weekend. We look for days that break it, such as a holiday or a storm.",
    data: [{ name: "Taxi passengers in New York", source: "NYC Taxi and Limousine Commission, Numenta Anomaly Benchmark", licence: "MIT", shape: "{taxi_rows} counts, one every {taxi_minutes} minutes, {taxi_from} to {taxi_to}", labels: marked("taxi", "known events"), split: split("taxi") }],
    methods: ["points"], tables: ["points", "forecast city taxis"],
    weak: ["The method knows the time of day, but not the calendar. It cannot say that a day is a holiday.", "Some of the known events change the demand only a little. They stay below the limits.", "The makers of the forecast model used New York taxis of January 2015 for training, so we test only until the end of 2014."] },
  { id: "more", problem: "Weather, traffic, exchange rates, connected devices and social media. We show short examples and say openly that our method is not ready for them.",
    data: [{ name: "Short examples", source: "RATs40K", licence: "Apache 2.0, as the public copy says", shape: "{rats_all} short signals from many fields", labels: "written by an AI, so not always right", split: "{rats_kept} to learn after we removed near-copies. Our model learned only from the servers and machines among them: {rats_train} to learn, {rats_val} to choose" }],
    methods: ["general"], tables: ["fields"],
    weak: ["In these fields the balanced accuracy is only {fields_low} to {fields_high}, and guessing gives 0.50. Never decide anything with it.", "One simple limit is as good or better in most of them.", "The model has never learned from these fields. It would need good labels from people first."] },
];

/** Boxes in a snake: left to right, then down, then right to left. It fits any width. */
export function snake(count: number, width: number, box = { least: 128, height: 62, gap: 26 }) {
  const columns = Math.max(1, Math.min(count, Math.floor((width + box.gap) / (box.least + box.gap)))), w = (width - (columns - 1) * box.gap) / columns;
  const boxes = Array.from({ length: count }, (_, k) => {
    const line = Math.floor(k / columns), place = k % columns, column = line % 2 ? columns - 1 - place : place;
    return { x: column * (w + box.gap), y: line * (box.height + box.gap), w, h: box.height };
  });
  const arrows = boxes.slice(1).map((b, k) => {
    const a = boxes[k];
    if (a.y !== b.y) return { x1: a.x + w / 2, y1: a.y + a.h, x2: b.x + w / 2, y2: b.y };
    return b.x > a.x ? { x1: a.x + w, y1: a.y + a.h / 2, x2: b.x, y2: b.y + b.h / 2 } : { x1: a.x, y1: a.y + a.h / 2, x2: b.x + w, y2: b.y + b.h / 2 };
  });
  return { boxes, arrows, height: count ? boxes[count - 1].y + box.height : 0 };
}

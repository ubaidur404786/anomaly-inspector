/** The visitor's own CSV file: read it, learn its calm beginning, and mark what does not fit.
 *  Same method as server/own.py of the full system, where it was tested. Nothing is sent anywhere. */
import type { Answer, Machine, Warning } from "./source";

export interface Rules {
  tested: Record<string, string>; guidance: Pick<Answer, "possible_causes" | "call" | "steps">;
  settings: { most_rows: number; most_columns: number; least_rows: number; least_calm: number; most_warnings: number; too_many: number; gap: number; days_for_hours: number;
    chosen: Record<string, { least: number; share: number; factor: number; lasting: number }> };
}
/** One column. `time` in ms since 1970. */
export interface Column { time: number[]; value: number[] }
interface Found { first: number; last: number; strength: number; value: number; usual: number; far: number; sensor: string }
interface Looked { series: Column; method: string; steady: boolean; found: Omit<Found, "sensor">[]; over: number }
const HOURS = "same hour", SECOND = 1000, DAY = 86400 * SECOND;
const many = (n: number) => n.toLocaleString("en-GB");

// Reading

const EMPTY = new Set(["", "na", "n/a", "nan", "null", "none", "#n/a", "<na>"]);
/** Rows of words. A quoted word may hold the separator. */
export function splitTable(text: string) {
  const clean = text.replace(/^[\uFEFF\s]+/, ""), head = clean.split("\n", 1)[0];
  const count = (m: string) => head.split(m).length - 1, best = [";", "\t", ","].reduce((a, b) => (count(b) > count(a) ? b : a)), mark = count(best) ? best : ",";
  const cells = (line: string) => {
    if (!line.includes('"')) return line.split(mark);
    const out: string[] = [];
    let word = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') { if (quoted && line[i + 1] === '"') { word += '"'; i++; } else quoted = !quoted; }
      else if (line[i] === mark && !quoted) { out.push(word); word = ""; } else word += line[i];
    }
    return [...out, word];
  };
  const rows = clean.split(/\r\n|\n|\r/).filter((l) => l.trim()).map((l) => cells(l).map((c) => c.trim()));
  const names = (rows.shift() ?? []).map((n, i) => n || `Column ${i + 1}`);
  if (rows.some((r) => r.length > names.length && r.slice(names.length).some(Boolean))) throw new Error("This does not look like a table. Save it as CSV, with one line for each moment.");
  return { names, mark, rows: rows.map((r) => names.map((_, i) => (EMPTY.has((r[i] ?? "").toLowerCase()) ? null : r[i]))) };
}
type Words = (string | null)[];

const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
/** "1,5" is a number only where the comma does not separate the columns. */
export function toNumbers(words: Words, mark: string) {
  const comma = mark !== "," && words.some((w) => w && /^[-+]?\d+,\d+$/.test(w)) && !words.some((w) => w?.includes("."));
  return words.map((w) => { const t = comma ? w?.replace(",", ".") : w; return t && NUMBER.test(t) && Number.isFinite(Number(t)) ? Number(t) : NaN; });
}

/** One date in ms, read as UTC if it names no zone. NaN if it is no date. */
export function readDate(word: string, dayFirst: boolean) {
  const m = /^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?:[T\s,]+(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?\s*([ap]m)?)?\s*(Z|UTC|[+-]\d{2}:?\d{2})?$/i.exec(word);
  if (!m) return /[a-z]{3}/i.test(word) && /\d/.test(word) ? Date.parse(/(GMT|UTC|Z|[+-]\d{2}:?\d{2})$/.test(word) ? word : `${word} UTC`) : NaN;
  const [a, b, c] = [+m[1], +m[2], +m[3]];
  let year = c, month = a, day = b;
  if (m[1].length > 2) [year, month, day] = [a, b, c];
  else {
    if (dayFirst ? b <= 12 : a > 12) [month, day] = [b, a];
    if (m[3].length <= 2) year += year < 69 ? 2000 : 1900;
  }
  let hour = +(m[4] ?? 0);
  if (m[8]) hour = (hour % 12) + (m[8].toLowerCase() === "pm" ? 12 : 0);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate() || hour > 23 || +(m[5] ?? 0) > 59) return NaN;
  const zone = /^([+-])(\d{2}):?(\d{2})$/.exec(m[9] ?? ""), shift = zone ? (zone[1] === "-" ? -1 : 1) * (+zone[2] * 60 + +zone[3]) * 60000 : 0;
  return Date.UTC(year, month - 1, day, hour, +(m[5] ?? 0), +(m[6] ?? 0), Math.floor(+`0.${m[7] ?? 0}` * 1000)) - shift;
}

/** Words to times, or null if these are no dates. */
export function toTimes(words: Words): { times: number[]; note: string } | null {
  const known = words.filter((w): w is string => !!w);
  if (!known.length) return null;
  const numbers = known.map((w) => (NUMBER.test(w) ? Number(w) : NaN));
  if (numbers.filter(Number.isFinite).length > 0.9 * known.length) {
    // Seconds or milliseconds since 1970, between 2001 and 2065.
    for (const [size, low] of [[1000, 1e9], [1, 1e12]])
      if (numbers.filter((n) => n >= low && n <= 3 * low).length > 0.9 * known.length) return { times: words.map((w) => (w && NUMBER.test(w) ? Math.floor(Number(w) * size) : NaN)), note: "" };
    return null;
  }
  const parts = known.map((w) => /^(\d{1,2})[./-](\d{1,2})[./-]\d{2,4}\b/.exec(w)).filter((m) => !!m);
  let tries = [false], note = "";
  if (parts.length > 0.9 * known.length) {
    if (parts.some((m) => +m[1] > 12)) tries = [true];
    // 03/04 can be March or April. The right reading keeps the lines in order and close together.
    else if (!parts.some((m) => +m[2] > 12)) { tries = [true, false]; note = "The dates can be read in two ways. We read them as day, month, year."; }
  }
  let best: { order: number; length: number; times: number[]; dayFirst: boolean } | null = null;
  for (const dayFirst of tries) {
    const times = words.map((w) => (w ? readDate(w, dayFirst) : NaN)), good = times.filter(Number.isFinite);
    if (good.length < 0.9 * known.length) continue;
    let up = 0, low = Infinity, high = -Infinity;
    good.forEach((t, i) => { if (i && t >= good[i - 1]) up++; low = Math.min(low, t); high = Math.max(high, t); });
    const order = good.length > 1 ? up / (good.length - 1) : 0, length = high - low;
    if (!best || order > best.order || (order === best.order && length < best.length)) best = { order, length, times, dayFirst };
  }
  if (!best) return null;
  return { times: best.times, note: note && !best.dayFirst ? "The dates can be read in two ways. We read them as month, day, year." : note };
}

export function readCsv(text: string, rules: Rules["settings"]) {
  const { names, mark, rows } = splitTable(text), notes: string[] = [];
  if (rows.length > rules.most_rows) throw new Error(`The file has ${many(rows.length)} lines. This version reads at most ${many(rules.most_rows)}.`);
  const column = (i: number) => rows.map((r) => r[i]), all = names.map((_, i) => i), hint = (i: number) => /time|date|datum|zeit|stamp/i.test(names[i]);
  let times: number[] | null = null, at = -1;
  for (const i of [...all.filter(hint), ...all.filter((i) => !hint(i))]) {
    const found = toTimes(column(i));
    if (!found) continue;
    times = found.times; at = i;
    if (found.note) notes.push(found.note);
    break;
  }
  let columns: { name: string; values: number[] }[] = [];
  for (const i of all) {
    if (i === at) continue;
    const words = column(i), values = toNumbers(words, mark), filled = words.filter((w) => w !== null).length, good = values.filter(Number.isFinite).length;
    if (!good || good < 0.5 * Math.max(1, filled)) continue;
    columns.push({ name: names[i].slice(0, 60), values });
    if (filled > good) notes.push(`${many(filled - good)} entries of “${names[i].slice(0, 60)}” are no numbers and were left out.`);
  }
  if (!columns.length) throw new Error("No column with numbers was found. The first line must hold the names, the next lines the numbers.");
  if (columns.length > rules.most_columns) {
    notes.push(`Only the first ${rules.most_columns} of ${columns.length} columns with numbers are used.`);
    columns = columns.slice(0, rules.most_columns);
  }
  if (!times) {
    notes.push("No column with dates was found, so the readings are counted.");
    return { times: rows.map((_, i) => i * SECOND), columns, dated: false, notes };
  }
  const got = times;
  let order = got.map((_, i) => i).filter((i) => Number.isFinite(got[i]));
  if (order.length < got.length) notes.push(`${many(got.length - order.length)} lines without a readable date were left out.`);
  if (order.some((i, k) => k > 0 && got[i] < got[order[k - 1]])) {
    order.sort((a, b) => got[a] - got[b]);
    notes.push("The lines were not in order of time. We sorted them.");
  }
  const once = order.filter((i, k) => !k || got[i] !== got[order[k - 1]]);
  if (once.length < order.length) notes.push(`${many(order.length - once.length)} lines have the same time as another one. We kept the first of each.`);
  order = once;
  return { times: order.map((i) => got[i]), columns: columns.map((c) => ({ ...c, values: order.map((i) => c.values[i]) })), dated: true, notes };
}

// Checking

/** Like numpy: between two places it takes a share of both. */
export function quantile(values: number[], share: number) {
  const s = Float64Array.from(values).sort(), at = (s.length - 1) * share, low = Math.floor(at);
  return s[low] + (s[Math.min(low + 1, s.length - 1)] - s[low]) * (at - low);
}
const median = (values: number[]) => quantile(values, 0.5);

function lookAt({ time, value }: Column, calmEnd: number, dated: boolean, rules: Rules["settings"]): Looked | null {
  const calm = time.filter((t) => t < calmEnd).length;
  if (calm < rules.least_calm || value.length - calm < 1) return null;
  const method = dated && (time[calm - 1] - time[0]) / DAY >= rules.days_for_hours ? HOURS : "whole";
  const middle = median(value.slice(0, calm)), hourOf = (t: number) => Math.floor((t % DAY) / 3600000), byHour: number[][] = Array.from({ length: 24 }, () => []);
  if (method === HOURS) for (let i = 0; i < calm; i++) byHour[hourOf(time[i])].push(value[i]);
  const hours = byHour.map((v) => (v.length ? median(v) : middle)), usual = method === HOURS ? time.map((t) => hours[hourOf(t)]) : value.map(() => middle);
  const away = value.map((v, i) => v - usual[i]), part = away.slice(0, calm), mean = part.reduce((a, b) => a + b, 0) / calm;
  const spread = median(part.map(Math.abs)) / 0.6745 || Math.sqrt(part.reduce((a, b) => a + (b - mean) ** 2, 0) / calm);
  // A value that never changed: any change at all is far away.
  const size = spread || Math.max(1e-9, Math.abs(usual[0]) * 1e-3), scores = away.map((a) => Math.abs(a) / size);
  const choice = rules.chosen[method], limit = Math.max(choice.least, choice.factor * quantile(scores.slice(0, calm), choice.share));
  // Neighbours belong together. Then stretches with only a short pause between them are joined.
  const runs: [number, number][] = [], joined: [number, number][] = [];
  let over = 0;
  for (let i = calm; i < scores.length; i++) if (scores[i] > limit) { over++; const run = runs.at(-1); if (run && run[1] === i - 1) run[1] = i; else runs.push([i, i]); }
  for (const run of runs.filter(([a, b]) => b - a + 1 >= choice.lasting)) { const before = joined.at(-1); if (before && run[0] - before[1] <= rules.gap) before[1] = run[1]; else joined.push(run); }
  const found = joined.map(([a, b]) => {
    let row = a;
    for (let i = a; i <= b; i++) if (scores[i] > scores[row]) row = i;
    return { first: time[a], last: time[b], strength: scores[row] / limit, value: value[row], usual: usual[row], far: scores[row] };
  });
  return { series: { time, value }, method, steady: spread === 0, found, over: over / (scores.length - calm) };
}

/** At most 2 decimals, more only for very small numbers. The same as in the server's texts. */
export function show(v: number) {
  if (v && Math.abs(v) < 0.1) return Math.abs(v) >= 0.0001 ? String(Number(v.toPrecision(2))) : "0";
  return v.toFixed(2).replace(/\.?0+$/, "");
}
const round = (v: number, digits: number) => Number(v.toFixed(digits)), iso = (t: number) => new Date(t).toISOString().replace("Z", "").replace(/\.000$/, "").replace(/\.(\d{3})$/, ".$1000");

function explain(group: Found[], looked: Map<string, Looked>, guidance: Rules["guidance"]) {
  const bySensor = new Map<string, Found>();
  for (const part of [...group].sort((a, b) => b.strength - a.strength)) if (!bySensor.has(part.sensor)) bySensor.set(part.sensor, part);
  const top = [...bySensor.values()][0], first = Math.min(...group.map((p) => p.first)), last = Math.max(...group.map((p) => p.last)), { series } = looked.get(top.sensor)!;
  const usual = round(top.usual, 4), peak = round(top.value, 4), now = round(series.value[series.time.indexOf(top.last)], 4), hours = round((top.last - top.first) / 3600000, 2);
  const change = Math.abs(top.usual) > 0.05 * Math.abs(top.value - top.usual) ? round(((top.value - top.usual) / Math.abs(top.usual)) * 100, 1) : null;
  let why = show(usual) === show(peak) ? `The readings of ${top.sensor} moved in an unusual way around ${show(usual)}` : `The value of ${top.sensor} ${peak > usual ? "rose" : "fell"} from its usual ${show(usual)} to ${show(peak)}`;
  why += `${hours >= 0.1 ? ` and was unusual for ${show(hours)} h` : ""}.${show(now) === show(peak) ? "" : ` The last reading is ${show(now)}.`}`;
  const reason = (p: Found, one: Looked) => { const when = one.method === HOURS ? "At this hour" : "In the calm time";
    return one.steady ? `The value was ${show(p.value)}. ${when} it was always ${show(p.usual)}.` : `The value was ${show(p.value)}. ${when} about ${show(p.usual)} is usual. That is ${p.far.toFixed(0)} times the usual distance.`; };
  const answer: Answer = { label: "Anomaly", sure: "maybe", source: "saved", type: top.value >= top.usual ? "Unusually high" : "Unusually low", where: { start: iso(first), end: iso(last), sensors: [...bySensor.keys()] },
    facts: { usual, now, peak, unit: "", change_percent: change, hours_lasting: hours, hours_left: null }, why, cost: null, ...guidance,
    evidence: [...looked].map(([name, one]) => ({ name, agrees: bySensor.has(name), text: bySensor.has(name) ? reason(bySensor.get(name)!, one) : "Saw nothing unusual here." })) };
  return { since: first, until: last, strength: round(Math.min(top.strength, 1e6), 2), answer };
}

export interface Checked { machine: Machine & { sensors: Record<string, { label: string; unit: string; longest_gap: number }> }; readings: Map<string, Column>; warnings: Warning[] }
/** The number of the first warning of an own file. The saved recordings use smaller ones. */
const NUMBERS = 1_000_000;

export function check(text: string, name: string, title: string, calmShare: number, { settings: rules, tested, guidance }: Rules): Checked {
  const { times, columns, dated, notes } = readCsv(text, rules);
  if (times.length < rules.least_rows) throw new Error(`Only ${times.length} usable lines were found. At least ${rules.least_rows} are needed.`);
  const calmEnd = times[Math.floor(times.length * calmShare)], looked = new Map<string, Looked>(), skipped: string[] = [];
  for (const c of columns) {
    const good = c.values.map((_, i) => i).filter((i) => Number.isFinite(c.values[i]));
    const one = lookAt({ time: good.map((i) => times[i]), value: good.map((i) => c.values[i]) }, calmEnd, dated, rules);
    if (one) looked.set(c.name, one); else skipped.push(c.name);
  }
  if (!looked.size) throw new Error("The calm beginning is too short to learn from. Choose a longer calm time or a longer file.");
  if (skipped.length) notes.push(`Too few readings in the calm time to check: ${skipped.join(", ")}.`);
  const noisy = [...looked].filter(([, one]) => one.over > rules.too_many).map(([n]) => n);
  if (noisy.length) notes.push(`A large part of ${noisy.join(", ")} looks unusual. Then the beginning is probably not like the rest. Choose another calm time, and do not trust these warnings.`);
  // Stretches of different columns that overlap are one warning.
  const groups: Found[][] = [];
  for (const part of [...looked].flatMap(([sensor, one]) => one.found.map((f) => ({ ...f, sensor }))).sort((a, b) => a.first - b.first)) {
    const group = groups.at(-1);
    if (group && part.first <= Math.max(...group.map((p) => p.last))) group.push(part); else groups.push([part]);
  }
  let found = groups.map((g) => explain(g, looked, guidance));
  if (found.length > rules.most_warnings) {
    notes.push(`${many(found.length)} stretches look unusual. Only the ${rules.most_warnings} clearest are shown.`);
    found = found.sort((a, b) => b.strength - a.strength).slice(0, rules.most_warnings).sort((a, b) => a.since - b.since);
  }
  const methods = new Set([...looked.values()].map((o) => o.method)), main = methods.has(HOURS) ? HOURS : "whole", start = "A reading that is much further away than usual gives a warning.";
  const how = `${main === HOURS ? "For every hour of the day we learn the usual value from the calm beginning." : "We learn the usual value from the calm beginning."} ${start}${methods.size > 1 ? " Columns with too few days are compared with one usual value for all hours." : ""}`;
  const step = median(times.slice(1).map((t, i) => t - times[i])) / SECOND;
  return {
    machine: { name, title, about: "Your own file. It was read and checked in your browser only.", first: iso(times[0]), last: iso(times[times.length - 1]), own: true, stops: false, rule: null, axis: dated ? "date" : "count", checked_from: iso(calmEnd),
      sensors: Object.fromEntries([...looked.keys()].map((n) => [n, { label: n, unit: "", longest_gap: Math.max(5 * step, 1) }])), notes, calm_share: calmShare,
      note: "Nobody has marked the real problems in your file, so we cannot say which warnings are right. Check them yourself and mark them.",
      method: { name: "Compare with the calm beginning", how, tested: tested[main], result: `${found.length} warning${found.length === 1 ? "" : "s"} after the calm time.` } },
    readings: new Map([...looked].map(([n, one]) => [n, one.series])),
    warnings: found.map((w, i) => ({ id: NUMBERS + i, machine: name, since: iso(w.since), raised: iso(w.since), until: iso(w.until), verdict: null, strength: w.strength, answer: w.answer })),
  };
}

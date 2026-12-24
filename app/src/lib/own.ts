/** Check a visitor's own file. Only the two checks that need no trained network. Nothing leaves the browser. */

export interface Table { names: string[]; numbers: { name: string; column: number }[]; time: number | null; rows: string[][] }
export interface OwnAlert { first: number; last: number; peak: number; strength: number; checks: ("L1" | "L2")[]; value: number; expected: number }
export interface OwnResult { alerts: OwnAlert[]; testStart: number; low: number; high: number; period: number }
export const MOST_ROWS = 200000;

const numberOf = (text: string | undefined, comma = false) => {
  const clean = (text ?? "").trim().replace(/^"|"$/g, "");
  return clean === "" ? NaN : Number(comma ? clean.replace(",", ".") : clean);
};
export const timeOf = (text: string | undefined) => {
  const clean = (text ?? "").trim().replace(/^"|"$/g, "");
  return /\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/.test(clean) ? Date.parse(/^\d{4}-\d\d-\d\d \d/.test(clean) ? clean.replace(" ", "T") : clean) : NaN;
};

export function readTable(text: string): Table {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error("This file is empty. Choose a CSV file with one row for each measurement.");
  if (lines.length > MOST_ROWS + 1) throw new Error(`This file has more than ${MOST_ROWS.toLocaleString("en-GB")} rows. Choose a shorter period.`);
  const mark = [";", "\t", ","].map((m) => ({ m, n: lines[0].split(m).length })).sort((a, b) => b.n - a.n)[0].m;
  const cells = lines.map((l) => l.split(mark)), comma = mark !== ",";
  const isHead = !cells[0].some((c) => Number.isFinite(numberOf(c, comma)));
  const names = cells[0].map((c, i) => (isHead ? c.trim().replace(/^"|"$/g, "") : "") || `Column ${i + 1}`);
  const rows = isHead ? cells.slice(1) : cells, look = rows.slice(0, 200);
  const share = (test: (r: string[]) => boolean) => look.filter(test).length / look.length;
  const time = names.findIndex((_, i) => share((r) => Number.isFinite(timeOf(r[i]))) > 0.9);
  const numbers = names.map((name, column) => ({ name, column })).filter(({ column }) => column !== time && share((r) => Number.isFinite(numberOf(r[column], comma))) > 0.8);
  if (!numbers.length) throw new Error("No column with numbers was found. Choose a CSV file with one row for each measurement.");
  if (comma) for (const r of rows) for (const { column } of numbers) r[column] = (r[column] ?? "").replace(",", ".");
  return { names, numbers, time: time < 0 ? null : time, rows };
}

export const columnOf = (table: Table, column: number) => Float64Array.from(table.rows, (r) => numberOf(r[column]));

/** Rows in one day, from the most common step between two times. */
export function rowsPerDay(times: ArrayLike<number>): number {
  const steps: number[] = [];
  for (let i = 1; i < Math.min(times.length, 2000); i++) if (times[i] > times[i - 1]) steps.push(times[i] - times[i - 1]);
  const step = median(steps);
  return step > 0 ? Math.round(86400000 / step) : 0;
}

export function median(list: number[]): number {
  const s = list.filter(Number.isFinite).sort((a, b) => a - b), n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN;
}

function usual(list: number[]): [number, number] {
  const middle = median(list), spread = 1.4826 * median(list.map((v) => Math.abs(v - middle)));
  if (spread > 0) return [middle, spread];
  const good = list.filter(Number.isFinite), mean = good.reduce((a, b) => a + b, 0) / Math.max(1, good.length);
  return [middle, Math.sqrt(good.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, good.length)) || 1];
}

/** The first half teaches what is usual and sets the alarm limits. The second half is checked. `period` 0 means: no daily rhythm. */
export function inspect(value: Float64Array, period: number): OwnResult {
  const n = value.length, fit = Math.floor(n * 0.35), testStart = Math.floor(n * 0.5);
  if (n < 60) throw new Error("At least 60 rows are needed to learn what is usual.");
  if (period && fit < period * 3) throw new Error("The file is too short for a daily rhythm. Add more days, or choose “No daily rhythm”.");
  const expected = new Float64Array(n).fill(NaN);
  if (period > 1) for (let i = period; i < n; i++) {
    const before: number[] = [];
    for (let k = 1; k <= 7 && i - k * period >= 0; k++) before.push(value[i - k * period]);
    expected[i] = median(before);
  }
  const lists: { check: "L1" | "L2"; score: Float64Array; limit: number }[] = [];
  const add = (check: "L1" | "L2", raw: Float64Array) => {
    const [middle, spread] = usual(Array.from(raw.subarray(0, fit)));
    const score = raw.map((v) => Math.abs(v - middle) / spread);
    const calm = Array.from(score.subarray(fit, testStart)).filter(Number.isFinite).sort((a, b) => a - b);
    // Most of the calm part stays below the limit, also when one strange value hides in it.
    const limit = Math.max(4, (calm[Math.floor(calm.length * 0.995)] ?? 0) * 1.2);
    lists.push({ check, score, limit });
    return { middle, spread, limit };
  };
  const wide = add("L1", value);
  if (period > 1) add("L2", value.map((v, i) => v - expected[i]));
  const join = Math.max(2, Math.round((period || 48) / 24)), alerts: OwnAlert[] = [];
  for (let i = testStart; i < n; i++) for (const { check, score, limit } of lists) {
    if (!(score[i] > limit)) continue;
    let open = alerts.at(-1);
    if (!open || i - open.last > join) alerts.push(open = { first: i, last: i, peak: i, strength: 0, checks: [], value: value[i], expected: NaN });
    open.last = i;
    if (!open.checks.includes(check)) open.checks.push(check);
    if (score[i] / limit > open.strength) Object.assign(open, { strength: score[i] / limit, peak: i, value: value[i], expected: Number.isFinite(expected[i]) ? expected[i] : wide.middle });
  }
  return { alerts, testStart, low: wide.middle - wide.limit * wide.spread, high: wide.middle + wide.limit * wide.spread, period };
}

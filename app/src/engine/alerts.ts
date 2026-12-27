/** Turn stored scores into alerts, and count what is right and wrong. */
import { CHECKS, type Check, type HeartInfo, type Pack, type PatientInfo, type PointInfo } from "../data/packs";

export interface Alert {
  id: number; start: number; end: number; /** the most unusual place */ peak: number;
  /** position in the stored lists */ row: number; checks: Check[]; right: boolean; what: string;
}
export interface Truth { start: number; end: number; name: string }
export interface Result { alerts: Alert[]; truth: Truth[]; caught: number; from: number; to: number; normal: number }

export const pointTime = (info: PointInfo, row: number) => info.start + row * info.minutes * 60000;
export const pointRow = (info: PointInfo, time: number) => Math.round((time - info.start) / (info.minutes * 60000));

/** Moments marked by any check are joined when they are close. An alert needs `votes` checks that agree. */
export function pointAlerts(pack: Pack<PointInfo>, names: string[], enabled: Check[], votes: number, strict = 1): Result {
  const { info } = pack, value = pack.get("value"), n = value.length;
  const join = info.minutes >= 30 ? 4 : 12, half = info.minutes * 30000;
  const scores = enabled.map((c) => ({ c, s: pack.get(`score_${c}`), limit: info.limits[c] * strict }));
  const groups: { first: number; last: number }[] = [];
  for (let i = info.testStart; i < n; i++) {
    if (!scores.some(({ s, limit }) => s[i] > limit)) continue;
    const open = groups.at(-1);
    if (open && i - open.last <= join) open.last = i;
    else groups.push({ first: i, last: i });
  }
  const truth = info.windows.map(([a, b], i) => ({ a, b, name: names[i] ?? "Labelled problem" })).filter((w) => w.b >= info.testStart);
  const hit = new Set<number>(), alerts: Alert[] = [];
  for (const { first, last } of groups) {
    let peak = first, top = -1;
    const checks = scores.filter(({ s, limit }) => {
      let any = false;
      for (let i = first; i <= last; i++) if (s[i] > limit) { any = true; if (s[i] / limit > top) [top, peak] = [s[i] / limit, i]; }
      return any;
    }).map(({ c }) => c);
    if (checks.length < votes) continue;
    const right = truth.findIndex((w) => first <= w.b && last >= w.a);
    truth.forEach((w, k) => first <= w.b && last >= w.a && hit.add(k));
    const up = value[peak] >= value[Math.max(0, peak - Math.round(720 / info.minutes))];
    alerts.push({ id: alerts.length + 1, start: pointTime(info, first) - half, end: pointTime(info, last) + half, peak: pointTime(info, peak),
      row: peak, checks, right: right >= 0, what: right >= 0 ? truth[right].name : up ? "Unusually high" : "Unusually low" });
  }
  return { alerts, truth: truth.map((w) => ({ start: pointTime(info, w.a), end: pointTime(info, w.b), name: w.name })), caught: hit.size,
    from: pointTime(info, info.testStart), to: pointTime(info, n - 1), normal: NaN };
}

export function heartAlerts(pack: Pack<HeartInfo>, enabled: Check[], votes: number, strict = 1): Result {
  const { info } = pack, sample = pack.get<Int32Array>("sample"), abnormal = pack.get<Uint8Array>("abnormal"), facts = pack.get("factScores");
  const scores = enabled.map((c) => ({ c, s: pack.get(`score_${c}`), limit: info.limits[c] * strict }));
  const alerts: Alert[] = [], truth: Truth[] = [];
  let caught = 0;
  for (let i = 0; i < sample.length; i++) {
    const at = sample[i] / info.rate, start = at - 0.16, end = at + 0.28;
    if (abnormal[i]) truth.push({ start, end, name: "Abnormal beat" });
    const checks = scores.filter(({ s, limit }) => s[i] > limit).map(({ c }) => c);
    if (checks.length < Math.max(1, votes)) continue;
    if (abnormal[i]) caught++;
    const early = facts[3 * i + 2] > Math.max(facts[3 * i], facts[3 * i + 1]) && facts[3 * i + 2] > info.limits.L1;
    alerts.push({ id: alerts.length + 1, start, end, peak: at, row: i, checks, right: !!abnormal[i], what: early ? "Came too early" : "Strange shape" });
  }
  return { alerts, truth, caught, from: 0, to: pack.get("signal").length / info.rate, normal: sample.length - truth.length };
}

export function patientAlerts(pack: Pack<PatientInfo>): Result {
  const { info } = pack, start = pack.get<Int32Array>("windowStart"), score = pack.get("windowScore");
  const bad = pack.get<Uint8Array>("windowAbnormal"), seconds = pack.get("second"), abnormal = pack.get<Uint8Array>("abnormal");
  const alerts: Alert[] = [];
  let caught = 0, windows = 0;
  start.forEach((s, i) => {
    windows += bad[i];
    if (score[i] <= info.limit) return;
    caught += bad[i];
    alerts.push({ id: alerts.length + 1, start: s, end: s + 5, peak: s + 2.5, row: i, checks: [], right: !!bad[i], what: "Something in these 5 seconds" });
  });
  const truth: Truth[] = [];
  seconds.forEach((s, i) => abnormal[i] && truth.push({ start: s - 0.16, end: s + 0.28, name: "Abnormal beat" }));
  return { alerts, truth, caught, from: 0, to: pack.get("signal").length / info.rate, normal: start.length - windows };
}

export const patientWindows = (pack: Pack<PatientInfo>) => pack.get<Uint8Array>("windowAbnormal").reduce((a, b) => a + b, 0);

/** How many normal scores were at least this high? `normal` is sorted from low to high. */
export function atLeast(normal: Float32Array, score: number): number {
  let low = 0, high = normal.length;
  while (low < high) { const mid = (low + high) >> 1; if (normal[mid] < score) low = mid + 1; else high = mid; }
  return normal.length - low;
}

export const allChecks = [...CHECKS];
export const clock = (second: number) => `${Math.floor(second / 60)}:${(second % 60).toFixed(1).padStart(4, "0")}`;
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
export const day = (time: number) => DAY.format(time);
export const hour = (time: number) => TIME.format(time);
export const nice = (x: number) => (Math.abs(x) >= 100 ? Math.round(x).toLocaleString("en-GB") : x.toFixed(Math.abs(x) >= 10 ? 1 : 2));

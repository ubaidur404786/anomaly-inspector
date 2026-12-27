/** Times of the readings have no zone. They are handled as UTC everywhere, so no computer shifts them. */
import type { Axis, Machine } from "../data/source";

export const HOUR = 3600000, DAY = 24 * HOUR;
export const SPANS = [
  { name: "Year", length: 365 * DAY }, { name: "Month", length: 30 * DAY }, { name: "Day", length: DAY },
  { name: "Hour", length: HOUR }, { name: "Minute", length: 60000 }, { name: "10 seconds", length: 10000 }];
/** Only zooms that make sense for this recording. "All" always shows everything. */
export const spansFor = (total: number, axis: Axis = "date") => [{ name: "All", length: total },
  ...SPANS.filter((s) => s.length < total && (axis === "elapsed" || (axis === "date" && s.length >= 60000)))];
export interface View { from: number; to: number }

export const parse = (text: string) => Date.parse(/Z$|[+-]\d\d:\d\d$/.test(text) ? text : `${text}Z`);
const format = (options: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }); return (t: number) => f.format(t); };
export const day = format({ day: "numeric", month: "short" });
export const month = format({ month: "short", year: "numeric" });
export const date = format({ day: "numeric", month: "short", year: "numeric" });
export const clock = format({ hour: "2-digit", minute: "2-digit" });
export const seconds = format({ hour: "2-digit", minute: "2-digit", second: "2-digit" });
/** Recordings without a date count from the start: 7:34.9, or reading 12 (one reading for each second). */
const since = (t: number) => `${Math.floor(t / 60000)}:${((t % 60000) / 1000).toFixed(1).padStart(4, "0")}`;
export const moment = (t: number, axis: Axis = "date") => (axis === "elapsed" ? since(t) : axis === "count" ? `reading ${Math.round(t / 1000) + 1}` : `${day(t)}, ${clock(t)}`);

/** "2 hours", "35 minutes", "3 days". */
export function duration(length: number, axis: Axis = "date") {
  if (axis === "count") return `${Math.round(length / 1000) + 1} readings`;
  if (axis === "elapsed" && length < 60000) return `${(length / 1000).toFixed(1)} seconds`;
  if (length < 60000) return "less than a minute";
  const [size, name] = length >= 2 * DAY ? [DAY, "day"] : length >= HOUR ? [HOUR, "hour"] : [60000, "minute"];
  const count = Math.round((length / size) * (size === HOUR ? 10 : 1)) / (size === HOUR ? 10 : 1);
  return `${count} ${name}${count === 1 ? "" : "s"}`;
}

/** Move a view back inside the data. A view longer than the data shows all of it. */
export function inside(view: View, all: View): View {
  const length = Math.min(view.to - view.from, all.to - all.from);
  const from = Math.min(Math.max(view.from, all.from), all.to - length);
  return { from, to: from + length };
}
export const around = (middle: number, length: number, all: View) => inside({ from: middle - length / 2, to: middle + length / 2 }, all);

const STEPS = [100, 200, 500, 1000, 5000, 10000, 30000, 60000, 2 * 60000, 5 * 60000, 10 * 60000, 30 * 60000, HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY];
/** Places and words for the time axis, about one for each 90 pixels. */
export function ticks({ from, to }: View, width: number, axis: Axis = "date") {
  const room = Math.max(2, width / 90), step = STEPS.find((s) => (to - from) / s <= room) ?? Math.ceil((to - from) / room / DAY) * DAY;
  const out: { at: number; text: string }[] = [];
  for (let at = Math.ceil(from / step) * step; at <= to; at += step)
    out.push({ at, text: axis === "elapsed" ? since(at) : axis === "count" ? String(Math.round(at / 1000) + 1) : at % DAY === 0 ? day(at) : step < 60000 ? seconds(at) : clock(at) });
  return out;
}

/** The address keeps the place, so a view can be opened again: #/inspect/compressor 1/history/<from>-<to> */
const viewText = ({ from, to }: View) => `${Math.round(from)}-${Math.round(to)}`;
/** The name of the visitor's own file. It has its own page. */
export const OWN_NAME = "my data";
export const historyLink = (machine: string, view: View) => (machine === OWN_NAME ? `#/own/${viewText(view)}` : `#/inspect/${encodeURIComponent(machine)}/history/${viewText(view)}`);
export const reportLink = (what: { warning: number } | ({ machine: string } & View)) => ("warning" in what ? `#/report/${what.warning}` : `#/report/${encodeURIComponent(what.machine)}/${viewText(what)}`);
export function readView(text: string | undefined): View | null {
  const found = /^(\d+)-(\d+)$/.exec(text ?? "");
  return found && +found[2] > +found[1] ? { from: +found[1], to: +found[2] } : null;
}

/** Free space on both sides when a warning is shown. */
export const roomFor = (machine: Machine, total: number) => (machine.axis === "elapsed" ? 5000 : machine.axis === "count" ? Math.min(total, 200000) : Math.min(DAY, total / 10));

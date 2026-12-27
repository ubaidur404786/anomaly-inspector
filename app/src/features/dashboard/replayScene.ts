/** A recording that plays like a sensor. It never shows anything before its time. */
import type { Machine, Readings, Report, Warning } from "../../data/source";
import { parse, roomFor, type View } from "../../lib/time";

/** Seconds a long stretch takes on the screen. A short one plays at its real speed. */
const LONGEST = 45;
export const speedOf = (scene: View) => Math.max(1, (scene.to - scene.from) / (LONGEST * 1000));

/** What to play: some calm time, the warning, and what came after. Without a warning the marked problem, or everything. */
export function sceneOf(machine: Machine, warning: Warning | undefined, reports: Report[]): View {
  const all = { from: parse(machine.first), to: parse(machine.last) }, total = all.to - all.from;
  const room = machine.axis === "elapsed" ? 10000 : roomFor(machine, total);
  if (warning) return clip({ from: parse(warning.since) - room, to: parse(warning.until) + room }, all);
  if (reports.length) return clip({ from: parse(reports[0].start) - room, to: parse(reports[0].end) + room }, all);
  return all;
}
const clip = (v: View, all: View) => ({ from: Math.max(v.from, all.from), to: Math.min(v.to, all.to) });

/** Only what a sensor would have sent until `now`. A point stands for `step` ms, so it counts when that time is over. */
export function until({ time, low, high }: Readings, now: number, step: number): Readings {
  let n = time.findIndex((t) => t + step > now);
  if (n < 0) n = time.length;
  return { time: time.slice(0, n), low: low.slice(0, n), high: high.slice(0, n) };
}
/** The last warning that was already given at `now`, inside the scene. */
export const lastRaised = (warnings: Warning[], scene: View, now: number) => warnings
  .filter((w) => parse(w.raised) >= scene.from && parse(w.raised) <= now)
  .reduce<Warning | undefined>((a, b) => (a && parse(a.raised) >= parse(b.raised) ? a : b), undefined);

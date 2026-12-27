/** The real sample and the real answer behind the first picture. Also when the model missed the problem. */
import type { Machine, Report, Warning } from "../../data/source";
import type { ModelId } from "../../catalog/flows";
import { reportOf } from "../../lib/format";
import { around, duration, moment, parse, roomFor, type View } from "../../lib/time";
import { labelOf } from "../investigate/words";

export interface Flow { sensor: string; view: View; /** the marked problem */ mark: View; length: string; found: boolean; when: string | null; where: string | null; what: string | null }

/** The clearest warning that belongs to a real problem. Without one, the problem that was missed. */
export function flowOf(machine: Machine, warnings: Warning[], reports: Report[]): Flow | null {
  const own = reports.filter((r) => r.machine === machine.name);
  const hit = warnings.filter((w) => w.machine === machine.name && reportOf(w, own)).reduce<Warning | undefined>((a, b) => (a && (a.strength ?? 0) >= (b.strength ?? 0) ? a : b), undefined);
  if (!hit && !own.length) return null;
  const sensors = Object.keys(machine.sensors), answer = hit?.answer, axis = machine.axis ?? "date";
  const all = { from: parse(machine.first), to: parse(machine.last) }, total = all.to - all.from;
  const mark = hit ? { from: parse(hit.since), to: parse(hit.until) } : { from: parse(own[0].start), to: parse(own[0].end) };
  const wide = Math.min(total, Math.max(roomFor(machine, total) * 1.2, (mark.to - mark.from) * 3));
  const picked = answer?.where?.sensors[0], sensor = picked && picked in machine.sensors ? picked : "answer time" in machine.sensors ? "answer time" : sensors[0];
  // SEA-Net marks its own score. The visitor should see the heartbeats that went in.
  const shown = sensor === "score of the network" ? "heart signal" : sensor;
  const type = answer && labelOf(machine, answer);
  return { sensor: shown, view: around((mark.from + mark.to) / 2, wide, all), mark, length: axis === "count" ? `${Math.round(total / 1000) + 1} readings` : duration(total, axis), found: !!hit,
    when: hit ? moment(mark.from, axis) : null,
    where: /^Server \d+(, disk \d+)?/.exec(answer?.evidence[0]?.name ?? "")?.[0] ?? null,
    what: !type || type === "Something abnormal inside" ? null : type };
}

/** What a method can answer at all. The others stay grey, also when a problem is found. */
export const CAN: Record<ModelId, { where: boolean; what: boolean }> = {
  reader: { where: true, what: true }, checks: { where: false, what: true }, seanet: { where: false, what: false }, rule: { where: false, what: true }, trees: { where: false, what: true } };
export const LAST = 5;

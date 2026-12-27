/** Words for a manager. Times and money come first, the technical names stay in the details. */
import type { Report, Warning } from "../data/source";
import { HOUR, duration, parse } from "./time";

export const money = (amount: number, currency: string) => `${amount < 0 ? "-" : ""}${Math.abs(amount).toLocaleString("en-GB", { maximumFractionDigits: 2 })} ${currency}`;
export const number = (value: number, unit = "") => `${Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 100) / 100}${unit === "%" ? "%" : unit ? ` ${unit}` : ""}`;

/** The reported failure a warning belongs to: raised at most 48 hours before it, as in the tests.
 *  A saved recording is checked as a whole, so there the two must touch. */
export const reportOf = (w: Warning, reports: Report[]) => reports.find((r) => r.machine === w.machine && (w.strength != null
  ? parse(w.since) <= parse(r.end) && parse(w.until) >= parse(r.start)
  : parse(w.raised) >= parse(r.start) - 48 * HOUR && parse(w.raised) <= parse(r.end)));

/** "2 hours after the reported start". Never hides that a warning came late. */
export function timing(w: Warning, report: Report) {
  const early = parse(report.start) - parse(w.raised);
  return `${duration(Math.abs(early))} ${early >= 0 ? "before" : "after"} the reported start`;
}

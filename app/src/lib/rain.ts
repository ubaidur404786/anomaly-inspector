/** The balls for the falling nets. Every red ball is one real problem, and every net catches what that check really caught. */
import { heartAlerts, patientAlerts, patientWindows, pointAlerts } from "./alerts";
import { CHECKS, type Check, type Pack } from "./data";
import type { CaseWords } from "./words";

export interface Drop { /** the first net that catches it, or -1 */ net: number; real: boolean }
export interface Rain { drops: Drop[]; real: number[]; wrong: number[]; missed: number }

export function rainOf(words: CaseWords, pack: Pack<any>, enabled: Check[]): Rain {
  const drops: Drop[] = [];
  const first = (checks: Check[]) => Math.min(...checks.map((c) => CHECKS.indexOf(c)));
  if (words.kind === "patient") {
    const { alerts, caught } = patientAlerts(pack);
    alerts.forEach((a) => drops.push({ net: 0, real: a.right }));
    for (let i = caught; i < patientWindows(pack); i++) drops.push({ net: -1, real: true });
  } else {
    // One check is enough here, so we see what each net does alone.
    const { alerts, truth } = words.kind === "point" ? pointAlerts(pack, words.windows!, enabled, 1) : heartAlerts(pack, enabled, 1);
    for (const t of truth) {
      const hits = alerts.filter((a) => (words.kind === "point" ? a.start <= t.end && a.end >= t.start : a.start === t.start));
      drops.push({ net: hits.length ? Math.min(...hits.map((a) => first(a.checks))) : -1, real: true });
    }
    for (const a of alerts) if (!a.right) drops.push({ net: first(a.checks), real: false });
  }
  const nets = words.kind === "patient" ? 1 : CHECKS.length;
  const count = (real: boolean) => Array.from({ length: nets }, (_, k) => drops.filter((d) => d.net === k && d.real === real).length);
  return { real: count(true), wrong: count(false), missed: drops.filter((d) => d.net < 0).length, drops: mix(drops) };
}

/** Always the same mixed order. */
function mix<T>(list: T[]): T[] {
  let seed = 7;
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    seed = (seed * 16807) % 2147483647;
    const k = seed % (i + 1);
    [out[i], out[k]] = [out[k], out[i]];
  }
  return out;
}

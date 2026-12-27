/** The balls for the falling nets. Every red ball is one real problem, and every net catches what that check really caught. */
import { heartAlerts, patientAlerts, pointAlerts } from "../../engine/alerts";
import { CHECKS, type Check, type Pack } from "../../data/packs";
import { CHECK_WORDS, type CaseWords } from "../../catalog/checks";

export interface Drop { /** the first net that catches it, or -1 */ net: number; real: boolean; /** its label, and which place it opens */ tag?: { id: number | null; /** time, for the order */ at?: number; what: string; when?: string; more: string } }
export interface Rain { drops: Drop[]; real: number[]; wrong: number[]; missed: number }

/** For a new person one network replaces the five checks. It stands in the place of the finest net. */
const PATIENT = CHECKS.length - 1;
/** `when` writes a time. The number of a place is its time, so a click can open it. */
export function rainOf(words: CaseWords, pack: Pack<any>, enabled: Check[], when: (t: number) => string = String): Rain {
  const drops: Drop[] = [];
  const tag = (at: number, start: number, what: string, more: string) => ({ id: at, at: start, what, when: when(start), more });
  const agree = (checks: Check[]) => (checks.length === 1 ? `Only “${CHECK_WORDS[checks[0]].name}” sees it` : `${checks.length} of 5 checks see it`);
  const first = (checks: Check[]) => Math.min(...checks.map((c) => CHECKS.indexOf(c)));
  if (words.kind === "patient") {
    const { alerts } = patientAlerts(pack);
    alerts.forEach((a) => drops.push({ net: PATIENT, real: a.right, tag: tag(a.peak, a.start, a.right ? "Abnormal beat" : "False alarm", a.right ? "Somewhere in these 5 seconds" : "All beats are normal here") }));
    const score = pack.get("windowScore"), bad = pack.get<Uint8Array>("windowAbnormal");
    pack.get<Int32Array>("windowStart").forEach((s, i) => { if (bad[i] && score[i] <= pack.info.limit) drops.push({ net: -1, real: true, tag: tag(s + 2.5, s, "Missed", "An abnormal beat that nobody told") }); });
  } else {
    // One check is enough here, so we see what each net does alone.
    const { alerts, truth } = words.kind === "point" ? pointAlerts(pack, words.windows!, enabled, 1) : heartAlerts(pack, enabled, 1);
    for (const t of truth) {
      const hits = alerts.filter((a) => (words.kind === "point" ? a.start <= t.end && a.end >= t.start : a.start === t.start));
      const all = CHECKS.filter((c) => hits.some((a) => a.checks.includes(c)));
      drops.push({ net: hits.length ? first(all) : -1, real: true, tag: hits.length ? tag(hits[0].peak, t.start, t.name, agree(all)) : tag((t.start + t.end) / 2, t.start, "Missed", t.name) });
    }
    for (const a of alerts) if (!a.right) drops.push({ net: first(a.checks), real: false, tag: tag(a.peak, a.start, "False alarm", agree(a.checks)) });
  }
  const count = (real: boolean) => CHECKS.map((_, k) => drops.filter((d) => d.net === k && d.real === real).length);
  return { real: count(true), wrong: count(false), missed: drops.filter((d) => d.net < 0).length, drops: mix(drops) };
}

/** Always the same mixed order. */
export function mix<T>(list: T[]): T[] {
  let seed = 7;
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    seed = (seed * 16807) % 2147483647;
    const k = seed % (i + 1);
    [out[i], out[k]] = [out[k], out[i]];
  }
  return out;
}

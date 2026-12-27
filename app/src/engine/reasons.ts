/** Plain sentences for the "why" part. Every number comes from the data or from the check itself. */
import { atLeast, day, hour, nice, pointTime, type Alert } from "./alerts";
import type { Check, HeartInfo, Pack, PatientInfo, PointInfo } from "../data/packs";

const times = (ratio: number) => (ratio >= 9.95 ? Math.round(ratio) : ratio.toFixed(1));

/** "How unusual": always says what the score is compared with. */
export function unusual(normal: Float32Array, score: number, limit: number, thing: string): string {
  const count = atLeast(normal, score);
  const calm = `${normal.length.toLocaleString("en-GB")} ${thing}`;
  return `The score is ${times(score / limit)} times the alarm limit. ${count === 0 ? `None of ${calm} scored this high.` : `Of ${calm}, ${count} scored this high.`}`;
}

export function pointReason(pack: Pack<PointInfo>, alert: Alert, check: Check): { why: string; how: string } {
  const row = alert.row, value = pack.get("value")[row], { info } = pack;
  const score = pack.get(`score_${check}`), limit = info.limits[check];
  let best = row;
  const from = Math.max(0, Math.round((alert.start - info.start) / (info.minutes * 60000)));
  const to = Math.min(score.length - 1, Math.round((alert.end - info.start) / (info.minutes * 60000)));
  for (let i = from; i <= to; i++) if (score[i] > (score[best] || 0)) best = i;
  const now = pack.get("value")[best] ?? value, when = `${day(pointTime(info, best))} at ${hour(pointTime(info, best))}`;
  const line = check === "L2" || check === "L4" || check === "L5" ? pack.get(`expected_${check}`)[best] : NaN;
  const why = {
    L1: () => { const [center, spread] = info.usual.L1; return `On ${when} the value was ${nice(now)}. The usual middle is ${nice(center)}, and values normally stay between ${nice(center - limit * spread)} and ${nice(center + limit * spread)}.`; },
    L2: () => `On ${when} the value was ${nice(now)}. At this time on the last 7 days it was about ${nice(line)}.`,
    L3: () => `On ${when} this moment was easy to separate from all others when five simple facts are combined. This check can say that something is odd. It is not reliable at saying which fact is the cause.`,
    L4: () => `On ${when} the small network expected about ${nice(line)} from what came just before. The real value was ${nice(now)}.`,
    L5: () => `On ${when} the pattern network expected about ${nice(line)} from what came just before. The real value was ${nice(now)}.`,
  }[check]();
  return { why, how: unusual(pack.get(`normal_${check}`), score[best], limit, "calm moments") };
}

export function heartReason(pack: Pack<HeartInfo>, alert: Alert, check: Check): { why: string; how: string } {
  const row = alert.row, facts = pack.get("facts"), parts = pack.get("factScores"), usual = pack.info.usual;
  const names = ["height", "spread", "interval"];
  const top = [0, 1, 2].reduce((a, b) => (parts[3 * row + b] > parts[3 * row + a] ? b : a));
  const mine = facts[3 * row + top];
  const why = {
    L1: () => names[top] === "interval"
      ? `The beat came ${mine.toFixed(2)} seconds after the one before. This person's usual gap is ${usual[2].toFixed(2)} seconds, so it came too early.`
      : names[top] === "height" ? `The beat is ${mine.toFixed(1)} mV high from its lowest to its highest point. This person's usual height is ${usual[0].toFixed(1)} mV.`
        : `The beat moves away from its middle by ${mine.toFixed(2)} mV on average. For this person ${usual[1].toFixed(2)} mV is usual, so it is ${mine > usual[1] ? "wider and stronger" : "flatter"}.`,
    L2: () => `We compared this beat with ${pack.info.learned} normal beats of the same person. Even the closest one looks different.`,
    L3: () => "A few basic shapes can rebuild this person's normal beats. They cannot rebuild this one. This check can say that a beat is odd, but it is not reliable at saying where.",
    L4: () => "A small network learned to redraw normal beats. When it redraws this beat, the drawing does not match.",
    L5: () => "A pattern network learned to redraw normal beats. When it redraws this beat, the drawing does not match.",
  }[check]();
  return { why, how: unusual(pack.get(`normal_${check}`), pack.get(`score_${check}`)[row], pack.info.limits[check], "normal beats") };
}

export function patientReason(pack: Pack<PatientInfo>, alert: Alert): { why: string; how: string } {
  const normal = pack.get("normal"), score = pack.get("windowScore")[alert.row], count = atLeast(normal, score);
  return {
    why: "The network gives every moment a score. The highest 10% of the moments decide, and they are marked in yellow. That is where it looked.",
    how: `Of ${normal.length.toLocaleString("en-GB")} normal 5-second pieces from other people, ${count === 0 ? "none" : count} scored this high. For a new person this number can be too optimistic.`,
  };
}

/** The picture that belongs to each reason. */
import { useMemo } from "react";
import { nice, type Alert } from "../../engine/alerts";
import type { Check, HeartInfo, Pack, PointInfo } from "../../data/packs";
import { BEAT, BEFORE } from "../../engine/score";
import { pathOf, Strip, type Line } from "../../ui/Strip";

/** Two lines on top of each other: what happened (blue) and what was expected (dashed). */
export function Compare({ real, expected, from, to, kind, words, bands, label }: { real: Line; expected: Line; from: number; to: number; kind: "date" | "second"; words: [string, string]; bands?: { start: number; end: number }[]; label: string }) {
  const [low, high] = useMemo(() => {
    let a = Infinity, b = -Infinity;
    for (const y of [real.y, expected.y]) for (let i = 0; i < y.length; i++) if (Number.isFinite(y[i])) { a = Math.min(a, y[i]); b = Math.max(b, y[i]); }
    const room = (b - a || 1) * 0.08;
    return [a - room, b + room];
  }, [real, expected]);
  return (
    <figure className="evidence">
      <Strip line={real} from={from} to={to} kind={kind} low={low} high={high} height={190} bands={bands} label={label}
        over={(s) => <path d={pathOf(expected, s)} className="expected" />} />
      <figcaption><span className="key pen-key" />{words[0]}<span className="key expected-key" />{words[1]}</figcaption>
    </figure>
  );
}

/** A number line with the usual range. */
export function Range({ value, low, high, unit = "" }: { value: number; low: number; high: number; unit?: string }) {
  const min = Math.min(low, value), max = Math.max(high, value), room = (max - min || 1) * 0.1;
  const at = (v: number) => ((v - min + room) / (max - min + 2 * room)) * 100;
  const out = value < low || value > high;
  return (
    <div className="range" role="img" aria-label={`Value ${nice(value)}${unit}. Usual range ${nice(low)} to ${nice(high)}${unit}.`}>
      <div className="track"><i className="usual" style={{ left: `${at(low)}%`, width: `${at(high) - at(low)}%` }} /><b className={out ? "out" : ""} style={{ left: `${at(value)}%` }} /></div>
      <div className="range-words"><span>Usual: {nice(low)} to {nice(high)}{unit}</span><span className={out ? "bad" : ""}>Here: {nice(value)}{unit}</span></div>
    </div>
  );
}

export function PointEvidence({ pack, alert, check }: { pack: Pack<PointInfo>; alert: Alert; check: Check }) {
  const { info } = pack, value = pack.get("value"), dayRows = 1440 / info.minutes;
  if (check === "L1") {
    const [center, spread] = info.usual.L1;
    const score = pack.get("score_L1");
    let best = alert.row;
    for (let i = Math.round((alert.start - info.start) / 60000 / info.minutes); i <= (alert.end - info.start) / 60000 / info.minutes; i++) if (score[i] > (score[best] || 0)) best = i;
    return <Range value={value[best]} low={center - info.limits.L1 * spread} high={center + info.limits.L1 * spread} />;
  }
  if (check === "L3") return null;
  const step = info.minutes * 60000, side = dayRows / (info.minutes === 5 ? 4 : 1);
  const a = Math.max(0, Math.round((alert.start - info.start) / step - side)), b = Math.min(value.length, Math.round((alert.end - info.start) / step + side));
  const x = Float64Array.from({ length: b - a }, (_, i) => info.start + (a + i) * step);
  const name = check === "L2" ? "Last 7 days at this time" : "Expected by the network";
  return <Compare real={{ x, y: value.slice(a, b) }} expected={{ x, y: pack.get(`expected_${check}`).slice(a, b) }} from={x[0]} to={x[x.length - 1]} kind="date"
    words={["What happened", name]} bands={[alert]} label={`What happened compared with: ${name}`} />;
}

export function HeartEvidence({ pack, alert, check }: { pack: Pack<HeartInfo>; alert: Alert; check: Check }) {
  const { info } = pack, row = alert.row;
  if (check === "L1") {
    const facts = pack.get("facts"), parts = pack.get("factScores");
    const rows = [["Height", "mV"], ["Spread", "mV"], ["Time since last beat", "s"]];
    return (
      <table className="facts"><thead><tr><th>Fact</th><th>This beat</th><th>Usual</th></tr></thead><tbody>
        {rows.map(([name, unit], i) => <tr key={name} className={parts[3 * row + i] > info.limits.L1 ? "hit" : ""}><td>{name}</td><td>{facts[3 * row + i].toFixed(2)} {unit}</td><td>{info.usual[i].toFixed(2)} {unit}</td></tr>)}
      </tbody></table>
    );
  }
  const at = pack.get<Int32Array>("sample")[row], cut = pack.get<Int16Array>("signal").slice(at - BEFORE, at - BEFORE + BEAT);
  const sorted = Array.from(cut).sort((p, q) => p - q), middle = (sorted[BEAT / 2 - 1] + sorted[BEAT / 2]) / 2;
  const x = Float32Array.from({ length: BEAT }, (_, i) => (i - BEFORE) / info.rate), real = { x, y: Float32Array.from(cut, (v) => (v - middle) / info.gain) };
  let other: Float32Array, word: string;
  if (check === "L2" || check === "L3") {
    const k = pack.get<Int32Array>("closest")[row];
    other = Float32Array.from(pack.get<Int16Array>("closestShapes").subarray(k * BEAT, (k + 1) * BEAT), (v) => v / 1000);
    word = "Closest normal beat";
  } else {
    const slot = pack.get<Int32Array>("slot")[row];
    if (slot < 0) return null;
    other = Float32Array.from(pack.get<Int16Array>(`redrawn_${check}`).subarray(slot * BEAT, (slot + 1) * BEAT), (v) => v / 1000);
    word = "Drawn by the network";
  }
  return <Compare real={real} expected={{ x, y: other }} from={x[0]} to={x[BEAT - 1]} kind="second" words={["This beat", word]} label={`This beat compared with: ${word}`} />;
}

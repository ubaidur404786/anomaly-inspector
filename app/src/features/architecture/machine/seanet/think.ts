/** Everything the SEA-Net scenes show. The layers are calculated here, in the browser. */
import { loadJson, loadPack, type Pack, type PatientInfo } from "../../../../data/packs";
import { LENGTH, SECONDS, read, weightsOf, type Inside } from "../../../../engine/seanet";
import type { Places, Weights } from "../../../../engine/reader";

export type Which = "seen" | "unseen" | "calm";
export interface Round { loss: number | null; new: number; area: number; pieces: Record<Which, { score: number; moments: number[]; top: number[] }>; /** 12 strange pieces, then 12 normal ones */ some: number[]; push: Record<string, number>; filters: number[][] }
export interface Training { learn: number; choose: number; test: number; kept: number; pieces: Record<Which, { signal: number[]; strange: number[] }>; rounds: Round[] }
export interface Flow { weights: Weights; training: Training }
let flow: Promise<Flow> | null = null;
export const loadFlow = () => (flow ??= Promise.all([loadJson<{ weights: Places; training: Training }>("flow/seanet"), fetch(`${import.meta.env.BASE_URL}data/flow/seanet.bin`).then((r) => { if (!r.ok) throw new Error(`Could not load the network (${r.status})`); return r.arrayBuffer(); })])
  .then(([info, b]) => ({ training: info.training, weights: weightsOf(new Float32Array(b), info.weights) }), (e) => { flow = null; throw e; }));

export type Verdict = "found" | "missed" | "false" | "calm";
export const VERDICTS: Record<Verdict, string> = { found: "Found", missed: "Missed", false: "False alarm", calm: "Calm" };
export interface Person { weights: Weights; limit: number; count: number; starts: Int32Array; scores: Float32Array; verdicts: Verdict[]; piece: (k: number) => Piece }
export interface Piece extends Inside { raw: Float32Array; start: number; /** seconds inside the piece, of each strange beat */ strange: number[]; verdict: Verdict }

export async function meet(name: string): Promise<Person> {
  const [{ weights }, pack] = await Promise.all([loadFlow(), loadPack<PatientInfo>(name)]);
  return person(pack, weights);
}
export function person(pack: Pack<PatientInfo>, weights: Weights): Person {
  const { limit, rate, gain } = pack.info, signal = pack.get<Int16Array>("signal"), starts = pack.get<Int32Array>("windowStart"), scores = pack.get("windowScore"), bad = pack.get<Uint8Array>("windowAbnormal"), beats = pack.get("second"), abnormal = pack.get<Uint8Array>("abnormal");
  const verdicts = Array.from(scores, (s, k): Verdict => (bad[k] ? (s > limit ? "found" : "missed") : s > limit ? "false" : "calm")), known = new Map<number, Piece>();
  return { weights, limit, count: starts.length, starts, scores, verdicts, piece: (k) => {
    let p = known.get(k);
    if (!p) {
      const start = starts[k], raw = Float32Array.from(signal.subarray(start * rate, start * rate + LENGTH), (v) => v / gain);
      p = { ...read(raw, weights), raw, start, verdict: verdicts[k], strange: Array.from(beats).flatMap((s, i) => (abnormal[i] && s >= start && s < start + SECONDS ? [s - start] : [])) };
      if (known.size > 12) known.delete(known.keys().next().value!);
      known.set(k, p);
    }
    return p;
  } };
}
/** The next piece with this result, after piece `from`. It starts again at the front. */
export function nextOf(verdicts: Verdict[], want: Verdict, from: number) { const n = verdicts.length; for (let i = 1; i <= n; i++) if (verdicts[(from + i) % n] === want) return (from + i) % n; return -1; }
export const seconds = (t: number) => ((t + 0.5) / (LENGTH / SECONDS)).toFixed(1);
export const chance = (v: number) => 1 / (1 + Math.exp(-v));

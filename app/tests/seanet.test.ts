/** The SEA-Net that the page shows layer by layer must be the SEA-Net that the app uses. */
import { readFileSync } from "node:fs";
import * as ort from "onnxruntime-node";
import { expect, test } from "vitest";
import { unpack, type PatientInfo } from "../src/data/packs";
import { GAPS, LENGTH, REACH, TOP, highest, places, read, slide, weightsOf } from "../src/engine/seanet";

const folder = new URL("../public/data/", import.meta.url);
const bytes = (path: string) => { const b = readFileSync(new URL(path, folder)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const json = (path: string) => JSON.parse(readFileSync(new URL(path, folder), "utf8"));
const flow = json("flow/seanet.json"), w = weightsOf(new Float32Array(bytes("flow/seanet.bin")), flow.weights);

test("every layer by hand gives the scores of the real network", async () => {
  const session = await ort.InferenceSession.create(readFileSync(new URL("models/seanet.onnx", folder)));
  for (const name of ["patient_good", "patient_bad"]) {
    const pack = unpack<PatientInfo>(json(`${name}.json`), bytes(`${name}.bin`)), signal = pack.get<Int16Array>("signal"), start = pack.get<Int32Array>("windowStart"), saved = pack.get("windowScore");
    for (const k of [0, 5, 144, 300]) {
      const mine = read(Array.from(signal.subarray(start[k] * 180, start[k] * 180 + LENGTH), (v) => v / pack.info.gain), w);
      const real = await session.run({ x: new ort.Tensor("float32", mine.input, [1, 1, LENGTH]) }), moments = real.moments.data as Float32Array;
      expect(Math.max(...mine.moments.map((v, t) => Math.abs(v - moments[t]))), `${name} ${k}`).toBeLessThan(0.01);
      expect(mine.score).toBeCloseTo((real.window.data as Float32Array)[0], 2);
      expect(Math.abs(mine.score - saved[k])).toBeLessThan(0.15); // the saved signal is rounded
    }
  }
});
test("a filter sees both sides, and the reach is counted right", () => {
  const row = new Float32Array(9); row[4] = 1;
  expect([...slide(row, Float32Array.from([1, 2, 3]), 0, 2, new Float32Array(9))]).toEqual([0, 0, 3, 0, 2, 0, 1, 0, 0]);
  expect(REACH).toEqual([0, 176, 264, 308, 330, 333]);
  expect(GAPS.length).toBe(4);
});
test("the highest moments make groups", () => {
  expect(highest(Float32Array.from([1, 5, 3]))).toEqual([1, 2, 0]);
  expect(places([40, 10, 11, 25, 80])).toEqual([[10, 40], [80, 80]]);
  expect(TOP).toBe(90);
});
test("the repeated training is complete and fits the first one", () => {
  const t = flow.training;
  expect([t.learn, t.choose, t.test]).toEqual([17, 6, 21]);
  expect(t.rounds).toHaveLength(26);
  expect(t.rounds[0].loss).toBeNull();
  for (const r of t.rounds) for (const p of ["seen", "unseen", "calm"]) expect(r.pieces[p].moments).toHaveLength(LENGTH / 3);
  const last = t.rounds[t.kept].pieces;
  expect(last.unseen.score).toBeGreaterThan(0); expect(last.calm.score).toBeLessThan(0);
});

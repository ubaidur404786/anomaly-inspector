/** The browser must give the same scores as Python for every recording in the app. */
import { existsSync, readFileSync } from "node:fs";
import * as ort from "onnxruntime-node";
import { expect, test } from "vitest";
import { unpack } from "../src/data/packs";
import type { Run } from "../src/engine/score";
import { PARTS, scoreParts, suspicion, times, type Sample, type StorageInfo } from "../src/engine/storage";

const folder = new URL("../public/data/", import.meta.url);
const json = (path: string | URL) => JSON.parse(readFileSync(path, "utf8"));
const python: Record<string, { every: number; scores: number[][] }> = json(new URL("fixtures/storage.json", import.meta.url));
const samples: Sample[] = json(new URL("storage/index.json", folder));
const run: Run = async (model, data, dims) => {
  const session = await ort.InferenceSession.create(readFileSync(new URL(`models/${model}.onnx`, folder)));
  const out = await session.run({ x: new ort.Tensor("float32", data, dims) });
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.data as Float32Array]));
};
const open = (id: string) => {
  const b = readFileSync(new URL(`storage/${id}.bin`, folder));
  return unpack<StorageInfo>(json(new URL(`storage/${id}.json`, folder)), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};

test("there are eight recordings, with their licence", () => {
  expect(samples).toHaveLength(8);
  expect(existsSync(new URL("storage/LICENSE.txt", folder))).toBe(true);
});

test.each(samples.map((s) => [s.name, s.id]))("%s: the scores and the answer agree with Python", async (_, id) => {
  const pack = open(id), scores = await scoreParts(pack, run), time = times(pack), T = time.length;
  let worst = 0;
  python[id].scores.forEach((row, p) => row.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - scores[p * T + i * python[id].every])); }));
  if (process.env.SHOW) console.log(id, "largest difference", worst.toFixed(5));
  expect(worst).toBeLessThan(0.02);
  const { problems, limit } = pack.info;
  for (const p of problems) expect(suspicion(pack, scores, p.start, p.end)[0].part).toBe(p.part); // the network blames the part of the report
  if (!problems.length) expect(Math.max(...scores)).toBeLessThan(limit);
  // no part crosses the limit far away from a problem of the report
  for (let p = 0; p < 15; p++) for (let t = 0; t < T; t++) if (scores[p * T + t] > limit) expect(problems.some((q) => q.part === PARTS[p] && time[t] >= q.start - 9e5 && time[t] <= q.end + 18e5)).toBe(true);
});

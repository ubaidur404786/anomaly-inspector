/** The network that the page shows layer by layer must be the network that the app uses. */
import { readFileSync } from "node:fs";
import * as ort from "onnxruntime-node";
import { expect, test } from "vitest";
import { unpack } from "../src/data/packs";
import { highestMinutes, read, soFar, weightsOf, type Places } from "../src/engine/reader";
import { describe as describeParts, type StorageInfo } from "../src/engine/storage";

const folder = new URL("../public/data/", import.meta.url);
const bytes = (path: string) => { const b = readFileSync(new URL(path, folder)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const json = (path: string) => JSON.parse(readFileSync(new URL(path, folder), "utf8"));
const flow = json("flow/shad.json") as { weights: Places; training: { learned: number; held: number; columns: number; truth: Record<"seen" | "unseen", number[][]>; rounds: { loss: number | null; new: number; seen: number[][]; unseen: number[][] }[] } };
const all = new Float32Array(bytes("flow/shad.bin"));

test("every layer by hand gives the scores of the real network", async () => {
  const pack = unpack<StorageInfo>(json("storage/1774292005.json"), bytes("storage/1774292005.bin")), parts = describeParts(pack), T = parts.T;
  for (const [kind, x, count] of [["servers", parts.servers, 3], ["disks", parts.disks, 12]] as const) {
    const session = await ort.InferenceSession.create(readFileSync(new URL(`models/storage-${kind}.onnx`, folder)));
    const real = (await session.run({ x: new ort.Tensor("float32", x.x, [count, x.channels, T]) })).score.data as Float32Array, w = weightsOf(all, flow.weights, kind);
    let worst = 0;
    for (let p = 0; p < count; p++) read(x.x.subarray(p * x.channels * T, (p + 1) * x.channels * T), x.channels, T, w).score.forEach((v, t) => { worst = Math.max(worst, Math.abs(v - real[p * T + t])); });
    expect(worst, kind).toBeLessThan(0.002);
  }
});
test("the alarm so far never uses the future", () => {
  const score = [1, 5, 2, 9, 1, 1, 1, 1, 1, 1, 1, 7];
  expect([...soFar(score)].slice(0, 3)).toEqual([1, 3, expect.closeTo(8 / 3)]);
  expect(highestMinutes(score, 3)).toEqual([3, 1, 2, 0]);
});
test("the saved training holds a picture before it starts and after each round", () => {
  const { rounds, truth, columns, learned, held } = flow.training;
  expect(rounds).toHaveLength(21);
  expect(rounds[0].loss).toBeNull();
  expect(learned + held).toBe(171);
  for (const r of rounds) for (const grid of [r.seen, r.unseen]) { expect(grid).toHaveLength(15); expect(grid.every((row) => row.length === columns)).toBe(true); }
  // It finds the failure in a recording it never learned from: high inside the failure, low everywhere else.
  const mean = (r: number, broken: number) => { const l = truth.unseen.flatMap((row, p) => row.flatMap((v, c) => (v === broken ? [rounds[r].unseen[p][c] / 255] : []))); return l.reduce((a, b) => a + b, 0) / l.length; };
  expect(mean(20, 1)).toBeGreaterThan(0.7);
  expect(mean(20, 0)).toBeLessThan(0.2);
  expect(mean(0, 1) - mean(0, 0)).toBeLessThan(0.2); // before the first round it cannot tell them apart
});
test("every sensor has its own plain name", async () => {
  const { sensorName } = await import("../src/features/architecture/machine/shad/think");
  const own = (json("storage/1774292005.json").sensors as string[]).filter((s) => s.startsWith("store1-") && !/-g\ddisk/.test(s)).map((s) => sensorName(s.slice(7)));
  expect(new Set(own).size).toBe(own.length);
  expect(own.join()).not.toMatch(/_|undefined|\$/);
});

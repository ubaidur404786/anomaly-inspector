/** The browser code must give the same scores as Python (fixtures come from src/export_app.py). */
import { readFileSync } from "node:fs";
import * as ort from "onnxruntime-node";
import { expect, test } from "vitest";
import { CHECKS, unpack, type CreateInfo, type PointInfo } from "../src/data/packs";
import { median, scoreBeats, scorePoints, scoreWindow, topMoments, type Run } from "../src/engine/score";

const folder = new URL("../public/data/", import.meta.url);
const read = <T>(name: string) => {
  const bytes = readFileSync(new URL(`${name}.bin`, folder));
  return unpack<T>(JSON.parse(readFileSync(new URL(`${name}.json`, folder), "utf8")),
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
};
const python = JSON.parse(readFileSync(new URL("fixtures/scores.json", import.meta.url), "utf8"));

const run: Run = async (model, data, dims) => {
  const session = await ort.InferenceSession.create(readFileSync(new URL(`models/${model}.onnx`, folder)));
  const out = await session.run({ x: new ort.Tensor("float32", data, dims) });
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.data as Float32Array]));
};
const close = (a: number, b: number) => expect(Math.abs(a - b) / Math.max(1, Math.abs(b))).toBeLessThan(0.002);

test("median by hand", () => {
  expect(median([10, 11, 10, 12, 11, 50])).toBe(11);
});

test("the 10% highest moments decide", () => {
  expect(Array.from(topMoments(Float32Array.from([0, 1, 9, 2, 3, 0, 0, 0, 0, 0])))).toEqual([0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
});

for (const name of ["machine", "taxi", "server"]) {
  test(`${name}: all five checks give the Python scores`, async () => {
    const pack = read<PointInfo>(name), value = pack.get("value");
    for (const [i, row] of python[name].rows.entries()) {
      if (i % 4) continue;
      const mine = await scorePoints(pack, name, value, row, row + 1, run);
      CHECKS.forEach((check, k) => close(mine[check][0], python[name].scores[i][k]));
    }
  });
}

test("heartbeats: five checks and SEA-Net give the Python scores", async () => {
  const pack = read<CreateInfo>("create");
  for (const example of python.create) {
    const signal = pack.get(`signal_${example.window}`), all = pack.info.windows[example.window].beats;
    const before = example.beats.map((b: number) => all[all.indexOf(b) - 1]);
    const mine = await scoreBeats(pack, signal, example.beats, before, run);
    example.scores.forEach((row: number[], i: number) => row.forEach((s, k) => close(mine.ratio[i][k] * pack.info.limits[CHECKS[k]], s)));
    close((await scoreWindow(signal.slice(720, 2520), run)).score, example.seanet);
  }
});

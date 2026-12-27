/** The tools of the "Try to fool it" page: what do the checks say? */
import { readFileSync } from "node:fs";
import * as ort from "onnxruntime-node";
import { expect, test } from "vitest";
import { unpack, type CreateInfo } from "../src/data/packs";
import { editHeart, HEART_TOOLS, type HeartTool } from "../src/features/create/edit";
import { scoreBeats, scoreWindow, type Run } from "../src/engine/score";

const folder = new URL("../public/data/", import.meta.url);
const bytes = readFileSync(new URL("create.bin", folder));
const pack = unpack<CreateInfo>(JSON.parse(readFileSync(new URL("create.json", folder), "utf8")), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
const sessions: Record<string, Promise<ort.InferenceSession>> = {};
const run: Run = async (model, data, dims) => {
  const out = await (await (sessions[model] ??= ort.InferenceSession.create(readFileSync(new URL(`models/${model}.onnx`, folder))))).run({ x: new ort.Tensor("float32", data, dims) });
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.data as Float32Array]));
};

async function judge(sheet: number, tool: HeartTool | null, amount: number) {
  const signal = pack.get(`signal_${sheet}`), all = pack.info.windows[sheet].beats;
  const which = all.findIndex((b) => b > 1300);
  const made = editHeart(signal, all, which, tool, amount);
  const rows = made.beats.map((_, i) => i).filter((i) => i > 0 && made.beats[i] >= 720 && made.beats[i] < 2520);
  const { ratio } = await scoreBeats(pack, made.signal, rows.map((i) => made.beats[i]), rows.map((i) => made.beats[i - 1]), run);
  const sea = (await scoreWindow(made.signal.slice(720, 2520), run)).score;
  return { checks: [0, 1, 2, 3, 4].map((k) => Math.max(...ratio.map((r) => r[k]))), sea: sea - pack.info.seanetLimit };
}

test("the unchanged recordings are calm", async () => {
  for (let sheet = 0; sheet < pack.info.windows.length; sheet++) {
    const { checks, sea } = await judge(sheet, null, 0);
    expect(Math.max(...checks)).toBeLessThan(1);
    expect(sea).toBeLessThan(0);
  }
});

test("strong changes are noticed", async () => {
  for (const tool of Object.keys(HEART_TOOLS) as HeartTool[]) {
    for (const amount of process.env.SHOW ? [0.24, 0.6, 1] : [1]) {
      const { checks, sea } = await judge(0, tool, amount);
      if (process.env.SHOW) console.log(tool, amount, checks.map((c) => c.toFixed(2)).join(" "), "SEA", sea.toFixed(1));
      if (amount === 1 && tool !== "missing") expect(Math.max(...checks)).toBeGreaterThan(1);
    }
  }
});

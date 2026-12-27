import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DATASETS, EXPERIMENTS, datasetOf, detailsOf, problemsOf, shortResult, websites } from "../src/catalog/datasets";
import { DOMAINS } from "../src/catalog/domains";
import type { Architecture, Machine } from "../src/data/source";
import { hasDrawing } from "../src/features/welcome/Drawings";

const read = <T>(name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, "utf8")) as T;
const found = read<Architecture>("cases/architecture"), { machines } = read<{ machines: Machine[] }>("cases/index");
const all = DOMAINS.flatMap((d) => d.cases.map((c) => c.id));

describe("the dataset cards", () => {
  it("lead to every problem exactly once", () => {
    expect(DATASETS.flatMap((d) => d.cases).sort()).toEqual([...all].sort());
    for (const id of all) expect(datasetOf(id).cases).toContain(id);
    for (const d of DATASETS) { expect(problemsOf(d).every(Boolean)).toBe(true); expect(d.cases.length > 0 || !!d.results, d.id).toBe(true); }
  });
  it("show the numbers of the result files", () => {
    expect(DATASETS.map((d) => d.score?.(found) ?? null)).toEqual(["97%", "88–100%", "76–89%", "3 of 3", null, null]);
  });
  it("agree with the results that the browser pages show", () => {
    const { point } = read<{ point: { series: string; method: string; F1: number }[] }>("results");
    const best = ["easy", "daily", "noisy"].map((s) => Math.max(...point.filter((r) => r.series.startsWith(s) && /^L[1-5]/.test(r.method)).map((r) => r.F1)));
    expect(websites(found).map((s) => s.score)).toEqual(best.map((v) => `${Math.round(v * 100)}%`));
  });
  it("name every check that shares the first place", () => {
    expect(websites(found).map((s) => s.check)).toEqual(["All five checks", "Simple network, Pattern network", "Odd one out"]);
  });
  it("type no measured number into a text", () => {
    for (const d of DATASETS) {
      for (const text of [d.meaning, d.method, d.test, d.weak]) expect(text.replace(/\{\w+\}|F1\b|gives 0\.50/g, ""), text).not.toMatch(/\d/);
      for (const [, text] of detailsOf(d, found)) expect(text).not.toMatch(/[{}]|undefined/);
    }
  });
  it("have a drawing for every card", () => { for (const id of [...DATASETS.map((d) => d.id), ...all]) expect(hasDrawing(id), id).toBe(true); });
});

describe("the problem cards", () => {
  const say = (name: string) => shortResult(machines.find((m) => m.name === name));
  it("say the result in a few words, also a bad one", () => {
    expect(say("storage disk")).toEqual({ text: "4 of 4 found", look: "good" });
    expect(say("cloud server")).toEqual({ text: "3 of 3 found, 6 false alarms", look: "" });
    expect(say("new patient failed")).toEqual({ text: "0 of 1 found, 359 false alarms", look: "bad" });
    expect(say("example iot").text).toBe("Missed");
    expect(shortResult(undefined).text).toBe("");
  });
  it("say something for every recording", () => { for (const id of all) expect(say(id).text, id).toBeTruthy(); });
  it("mark only real problems as an experiment", () => { for (const id of EXPERIMENTS) expect(all).toContain(id); });
});

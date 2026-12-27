import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DATASETS } from "../src/catalog/datasets";
import { EXAMPLE, FIRST_OF, MODELS, modelOf, setOf } from "../src/catalog/flows";
import type { Machine, Report, Warning } from "../src/data/source";
import { CAN, flowOf } from "../src/features/start/flow";

const { machines, warnings, reports } = JSON.parse(readFileSync("public/data/cases/index.json", "utf8")) as { machines: Machine[]; warnings: Warning[]; reports: Report[] };
const flow = (name: string) => flowOf(machines.find((m) => m.name === name)!, warnings, reports)!;

describe("the first picture", () => {
  it("shows a problem of the dataset, or none where we may not", () => {
    for (const d of DATASETS) { const one = FIRST_OF[d.id]; if (one) expect(d.cases).toContain(one); else expect(d.cases).toEqual([]); }
  });
  it("names the model that really answers", () => {
    const words: Record<string, RegExp> = { reader: /^Compare/, checks: /^Five checks/, seanet: /^SEA-Net/, trees: /^General model/ };
    for (const d of DATASETS) for (const id of d.cases) { const model = modelOf(d.id, id), method = machines.find((m) => m.name === id)!.method; if (model.id === "rule") expect(method).toBeFalsy(); else expect(method!.name, id).toMatch(words[model.id]); }
  });
  it("leads from every model to a problem that uses it", () => { for (const m of MODELS) expect(modelOf(setOf(EXAMPLE[m.id]), EXAMPLE[m.id])).toBe(m); });
  it("shows every recording, and says when the model missed the problem", () => {
    const missed = machines.filter((m) => !flow(m.name).found).map((m) => m.name).sort();
    expect(missed).toEqual(["example finance", "example iot", "example social", "example traffic", "example weather", "new patient failed", "storage missed"]);
    for (const m of machines) { const f = flow(m.name); expect(m.sensors[f.sensor], m.name).toBeTruthy(); expect(f.view.from, m.name).toBeLessThanOrEqual(f.mark.from); expect(f.view.to, m.name).toBeGreaterThanOrEqual(f.mark.to); if (!f.found) expect([f.when, f.where, f.what]).toEqual([null, null, null]); }
  });
  it("answers only what the method can", () => {
    expect(flow("storage slow")).toMatchObject({ where: "Server 3", what: "Slow network" });
    for (const d of DATASETS) for (const id of d.cases) { const f = flow(id), can = CAN[modelOf(d.id, id).id]; if (f.where) expect(can.where, id).toBe(true); if (f.what) expect(can.what, id).toBe(true); }
  });
});

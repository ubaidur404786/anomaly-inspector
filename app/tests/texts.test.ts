import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Architecture } from "../src/data/source";

const { numbers, tables } = JSON.parse(readFileSync("public/data/cases/architecture.json", "utf8")) as Architecture;
const of = (name: string) => numbers[name].text;
const page = (path: string) => readFileSync(`src/features/${path}.tsx`, "utf8");
const files = (folder: string): string[] => readdirSync(folder).flatMap((f) => (statSync(`${folder}/${f}`).isDirectory() ? files(`${folder}/${f}`) : [`${folder}/${f}`]));

describe("numbers typed into a page still match the results", () => {
  it("storage systems", () => {
    const text = page("architecture/How"), known = tables.storage.rows.find((r) => r[0].startsWith("Autoencoder"))![2];
    expect(text).toContain(`from ${of("storage_learned")} recordings`);
    expect(text).toContain(`once on ${of("storage_locked")} others`);
    expect(text).toContain(`did this in ${known}`);
    expect(text).toContain(`33 of ${of("storage_failures")} failures`);
    expect(`${Math.round((33 / +of("storage_failures")) * 100)}%`).toBe(of("storage_where"));
    expect(+of("storage_false")).toBe(0);
    expect(text).toContain(`no false alarm in ${of("storage_normal")} normal recordings`);
  });
  it("savings, trees and new persons", () => {
    expect(page("savings/Savings")).toContain(`about ${of("final_month")} false alarms per month`);
    expect(page("architecture/machine/trees/InUse")).toContain(`${of("features")} numbers describe its shape`);
    expect(page("architecture/machine/trees/InUse")).toContain(`${of("trees")} trees ask questions`);
    expect(page("checks/Explanation")).toContain(`set on ${of("people_choose")} other people`);
  });
  it("the README", () => {
    const text = readFileSync("../README.md", "utf8"), { machines, warnings } = JSON.parse(readFileSync("public/data/cases/index.json", "utf8"));
    for (const part of [`${machines.length} recorded cases`, `${warnings.length} saved warnings`, `found ${of("own_hours_found")} of the problems`, `${of("own_hours_right")} of its warnings`, `F1 ${of("seanet_low")} to ${of("seanet_high")}`]) expect(text).toContain(part);
    for (const [, path] of text.matchAll(/\]\((docs\/[^)]+|[\w/]+\.(?:md|ipynb))\)/g)) expect(statSync(`../${path}`).isFile(), path).toBe(true);
  });
});

it("every name in braces is a measured number", () => {
  for (const file of files("src").filter((f) => /catalog|Machine\.tsx|Card\.tsx/.test(f))) {
    for (const [, name] of readFileSync(file, "utf8").matchAll(/(?<![$\w=(>])\{([a-z]+_[a-z_]+)\}/g)) expect(numbers[name], `${file}: ${name}`).toBeTruthy();
  }
});

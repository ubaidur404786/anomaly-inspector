/** The website must give the same answers as the Python code of the full system. The fixture comes from there. */
import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { Machine, Prices, Side, Warning } from "../src/cases/data/source";
import { check, readDate, type Rules } from "../src/cases/data/own";
import { forecastFrom, saved, savings, touching, type SavedForecasts } from "../src/cases/data/saved";
import { OWN_NAME, parse } from "../src/cases/lib/time";

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const fixture = json("tests/fixtures/cases.json"), rules = json("public/data/cases/own.json") as Rules, index = json("public/data/cases/index.json");
beforeAll(() => {
  globalThis.fetch = (async (url: string) => { const path = `public/${String(url).replace(/^\.?\//, "")}`; return existsSync(path) ? new Response(readFileSync(path)) : new Response("", { status: 404 }); }) as typeof fetch;
});
/** Equal, but numbers may differ in the last digit. */
function near(a: unknown, b: unknown, where = "") {
  if (typeof b === "number" && typeof a === "number") { if (Math.abs(a - b) > 2e-4 * Math.max(1, Math.abs(b))) expect(a, where).toBe(b); }
  else if (b && typeof b === "object") { expect(Object.keys(a as object).sort(), where).toEqual(Object.keys(b).sort()); for (const k of Object.keys(b)) near((a as any)[k], (b as any)[k], `${where}.${k}`); }
  else expect(a, where).toBe(b);
}

describe("saved answers", () => {
  it("draws the same chart", async () => {
    expect(fixture.charts.length).toBeGreaterThan(50);
    for (const c of fixture.charts) near(await saved.readings(c.machine, c.sensor, c.from, c.to, c.points), { time: c.time, low: c.low, high: c.high }, `${c.machine} ${c.sensor} ${c.from}`);
  });
  it("finds the same warning in a stretch", () => {
    for (const [machine, from, to, start] of fixture.looks) expect(touching(index.warnings.filter((w: Warning) => w.machine === machine), from, to)?.answer.where?.start ?? null, `${machine} ${from}`).toBe(start);
  });
  it("gives the same forecast for any limit", () => {
    for (const { machine, sensor, limit, side, answer } of fixture.forecasts) {
      const f = json(`public/data/cases/forecast-${`${machine}-${sensor}`.replaceAll(" ", "-")}.json`) as SavedForecasts, got = forecastFrom(f, null, limit, side as Side | null);
      near({ ...got, at: parse(got.at), tested: null }, answer, `${machine} ${side}`);
    }
  });
  it("calculates the same savings", () => {
    for (const m of fixture.money) expect(savings(m.prices as Prices, m.prevented, m.false_alarms)).toEqual({ avoided: m.avoided, formula: m.formula });
  });
  it("has readings for every recording, and nothing private", () => {
    for (const m of index.machines as Machine[]) for (const s of Object.keys(m.sensors)) expect(index.readings[m.name][s], `${m.name} ${s}`).toBeDefined();
    expect(JSON.stringify(index)).not.toMatch(/this laptop|test board|my data|[A-Z]:\\\\/);
  });
  it("keeps a mark, and forgets the own file with its marks", async () => {
    const first = (await saved.warnings())[0];
    await saved.mark(first.id, "real");
    expect((await saved.warnings()).at(-1)).toMatchObject({ id: first.id, verdict: "real" });
    await saved.checkOwn("a.csv", fixture.own[0].text, 0.3);
    const own = (await saved.warnings()).find((w) => w.machine === OWN_NAME)!;
    await saved.mark(own.id, "false");
    expect((await saved.readings(OWN_NAME, "temperature", parse(own.since), parse(own.until), 50)).time.length).toBeGreaterThan(0);
    await saved.checkOwn("a.csv", fixture.own[0].text, 0.3);
    expect((await saved.warnings()).filter((w) => w.machine === OWN_NAME).every((w) => !w.verdict)).toBe(true);
    await saved.deleteOwn();
    expect((await saved.machines()).some((m) => m.own)).toBe(false);
  });
});

describe("the visitor's own file", () => {
  it("is read and checked as in Python", () => {
    for (const [k, c] of fixture.own.entries()) {
      const { machine, warnings } = check(c.text, OWN_NAME, "x", c.calm, rules);
      expect([machine.axis, parse(machine.checked_from!), machine.notes, machine.method], `file ${k}`).toEqual([c.info.axis, parse(c.info.checked_from), c.info.notes, c.info.method]);
      near(machine.sensors, c.info.sensors, `file ${k} sensors`);
      expect(warnings.length).toBe(c.warnings.length);
      near(warnings.map((w) => ({ since: parse(w.since), until: parse(w.until), strength: w.strength, answer: w.answer })), c.warnings.map((w: Warning) => ({ ...w, answer: { ...w.answer, ...rules.guidance } })), `file ${k}`);
    }
  });
  it("reads many forms of a date", () => {
    const want = Date.UTC(2026, 2, 4, 13, 5);
    for (const [text, dayFirst] of [["2026-03-04 13:05", false], ["2026-03-04T13:05:00Z", false], ["4.3.2026 13:05", true], ["03/04/2026 1:05 PM", false], ["2026-03-04T15:05:00+02:00", false], ["4 Mar 2026 13:05", false]] as const) expect(readDate(text, dayFirst), text).toBe(want);
    for (const text of ["", "12.5", "31.02.2026", "2026-13-01", "hello"]) expect(readDate(text, true), text).toBeNaN();
  });
  it("says clearly what is wrong with a file", () => {
    const run = (text: string) => () => check(text, OWN_NAME, "x", 0.3, rules);
    expect(run("a,b\nx,y\nz,w")).toThrow("No column with numbers"); expect(run("time,a\n2026-01-01,1\n2026-01-02,2")).toThrow("At least 60");
    expect(run("a\n1,2,3\n")).toThrow("table");
  });
});

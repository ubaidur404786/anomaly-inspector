import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Machine, Report, Warning } from "../src/data/source";
import { DAY, HOUR, around, duration, historyLink, inside, moment, parse, readView, spansFor, ticks } from "../src/lib/time";
import { DOMAINS, FIRST, PHASES, caseLink, closed, readPlace } from "../src/catalog/domains";
import { lastRaised, sceneOf, speedOf, until } from "../src/features/dashboard/replayScene";
import { chanceText, chartOf, doubts, missed, momentsOf } from "../src/features/dashboard/forecast";
import type { Architecture, Forecast, Tested } from "../src/data/source";
import { money, reportOf, timing } from "../src/lib/format";
import { BESIDE, FIELDS, SYSTEM, fill, filesOf, snake } from "../src/catalog/architecture";
import { METHODS, MONEY, PLACE, RANGE, type Method } from "../src/catalog/methods";
import { OPEN, OWN, RULES, VERDICTS, failed, marksOf, trust, truthOf } from "../src/catalog/verdicts";
import { decode, example } from "../src/features/own/ownExample";
import { tally } from "../src/features/nets/savedNets";
import { rowsOf } from "../src/features/investigate/rows";
import { causeOf, explain, labelOf } from "../src/features/investigate/words";
import { checksStops, detailsOf, guideOf } from "../src/features/tour/stops";
import { FORECAST_NETS, netsOf, savedRain } from "../src/features/nets/savedNets";
import { labelsOf, MOST, ROW, spread } from "../src/features/nets/labels";
import { OWN_NAME, reportLink } from "../src/lib/time";
import { longestPause } from "../src/features/start/Start";
import { CASES } from "../src/catalog/checks";
import { linePath } from "../src/ui/Chart";

const all = { from: 0, to: 90 * DAY };
describe("time", () => {
  it("reads times without a zone as UTC", () => {
    expect(parse("2020-04-18T02:00:00")).toBe(Date.UTC(2020, 3, 18, 2));
    expect(parse("2020-04-18T02:00")).toBe(Date.UTC(2020, 3, 18, 2));
  });
  it("keeps a view inside the data", () => {
    expect(inside({ from: -DAY, to: DAY }, all)).toEqual({ from: 0, to: 2 * DAY });
    expect(around(90 * DAY, HOUR, all)).toEqual({ from: 90 * DAY - HOUR, to: 90 * DAY });
    expect(around(5 * DAY, 365 * DAY, all)).toEqual(all);
  });
  it("puts a view in the address and back", () => {
    const link = historyLink("compressor 1", { from: 10, to: 20 });
    expect(readView(link.split("/")[4])).toEqual({ from: 10, to: 20 });
    expect(readView("20-10")).toBeNull();
    expect(readView("x")).toBeNull();
  });
  it("has a readable number of ticks from a minute to a year", () => {
    for (const length of [60000, HOUR, DAY, 30 * DAY, 90 * DAY, 365 * DAY]) {
      const count = ticks({ from: 1234567, to: 1234567 + length }, 900).length;
      expect(count).toBeGreaterThan(2);
      expect(count).toBeLessThan(12);
    }
  });
  it("says a length in words", () => {
    expect([HOUR, 2.02 * HOUR, 35 * 60000, 3 * DAY].map((l) => duration(l))).toEqual(["1 hour", "2 hours", "35 minutes", "3 days"]);
    expect([0, 59000, 60000].map((l) => duration(l))).toEqual(["less than a minute", "less than a minute", "1 minute"]);
  });
});

describe("recordings without a date", () => {
  it("count minutes or readings from the start", () => {
    expect(moment(454900, "elapsed")).toBe("7:34.9");
    expect(moment(11000, "count")).toBe("reading 12");
    expect([duration(6300, "elapsed"), duration(63000, "count")]).toEqual(["6.3 seconds", "64 readings"]);
  });
  it("offer only zooms that fit", () => {
    expect(spansFor(723000, "elapsed").map((s) => s.name)).toEqual(["All", "Minute", "10 seconds"]);
    expect(spansFor(63000, "count").map((s) => s.name)).toEqual(["All"]);
    expect(spansFor(18 * HOUR).map((s) => s.name)).toEqual(["All", "Hour", "Minute"]);
  });
});

describe("place", () => {
  it("has at least one problem in every field, and no name twice", () => {
    const names = DOMAINS.flatMap((d) => { expect(d.cases.length).toBeGreaterThan(0); return d.cases.map((c) => c.id); });
    expect(new Set(names).size).toBe(names.length);
  });
  it("reads the problem and the phase from the address", () => {
    const place = readPlace(caseLink("cloud server", "live").slice(2).split("/"));
    expect([place.domain.id, place.one.id, place.phase]).toEqual(["server", "cloud server", "live"]);
  });
  it("still opens the addresses from before", () => {
    for (const { id } of CASES) { const { one, phase } = readPlace(["inspect", id]); expect([one.checks?.id, phase]).toEqual([id, "checks"]); }
  });
  it("still opens past and current, also with a stretch", () => {
    const old = readPlace(["inspect", "cloud%20server", "past", "1000-5000"]);
    expect([old.one.id, old.phase, readPlace(["inspect", "cloud%20server", "current"]).phase]).toEqual(["cloud server", "history", "live"]);
    expect(historyLink("cloud server", { from: 1000, to: 5000 })).toBe("#/inspect/cloud%20server/history/1000-5000");
    for (const odd of ["constructor", "toString"]) expect(readPlace(["inspect", "cloud%20server", odd]).phase).toBe("history");
  });
  it("opens the first problem for an unknown address", () => {
    for (const route of [["inspect"], ["inspect", "nothing", "never"], ["inspect", "%"]])
      expect([readPlace(route).one.id, readPlace(route).phase]).toEqual([FIRST, "history"]);
  });
});

describe("live", () => {
  it("shows a point only when its time is over", () => {
    const all = { time: [0, 10, 20], low: [1, 1, 1], high: [1, 9, 1] };
    expect(until(all, 19, 10).time).toEqual([0]);
    expect(until(all, 20, 10).high).toEqual([1, 9]);
    expect(until(all, 99, 10).time).toHaveLength(3);
  });
  it("gives no warning before its time", () => {
    const w = (id: number, raised: string) => ({ id, raised }) as Warning, list = [w(1, "2020-01-01T10:00:00"), w(2, "2020-01-01T12:00:00")];
    const at = (h: number) => Date.UTC(2020, 0, 1, h), scene = { from: at(9), to: at(14) };
    expect([9, 10, 11, 13].map((h) => lastRaised(list, scene, at(h))?.id)).toEqual([undefined, 1, 1, 2]);
    expect(lastRaised(list, { ...scene, from: at(11) }, at(11))).toBeUndefined();
  });
  it("plays the calm time before a warning and stays in the data", () => {
    const m = { first: "2020-01-01T00:00:00", last: "2020-02-01T00:00:00" } as Machine;
    const scene = sceneOf(m, { since: "2020-01-01T12:00:00", until: "2020-01-02T00:00:00" } as Warning, []);
    expect(scene).toEqual({ from: Date.UTC(2020, 0, 1), to: Date.UTC(2020, 0, 3) });
    expect(speedOf(scene)).toBe(3840);
    expect(speedOf({ from: 0, to: 20000 })).toBe(1);
  });
});

describe("words", () => {
  const report = { machine: "a", start: "2020-04-18T00:00:00", end: "2020-04-18T23:59:00", text: "" } as Report;
  const at = (raised: string) => ({ machine: "a", raised }) as Warning;
  it("says after when the warning was late", () => {
    expect(timing(at("2020-04-18T02:00:00"), report)).toBe("2 hours after the reported start");
    expect(timing(at("2020-04-17T18:00:00"), report)).toBe("6 hours before the reported start");
  });
  it("joins a warning to a report only within 48 hours", () => {
    expect(reportOf(at("2020-04-16T00:00:00"), [report])).toBe(report);
    expect(reportOf(at("2020-04-12T13:30:00"), [report])).toBeUndefined();
    expect(reportOf(at("2020-04-19T00:00:00"), [report])).toBeUndefined();
  });
  it("joins a saved warning only to a problem it touches", () => {
    const saved = (since: string, until: string) => ({ machine: "a", since, raised: since, until, strength: 2 }) as Warning;
    expect(reportOf(saved("2020-04-18T23:00:00", "2020-04-19T05:00:00"), [report])).toBe(report);
    expect(reportOf(saved("2020-04-17T10:00:00", "2020-04-17T12:00:00"), [report])).toBeUndefined();
  });
  it("writes money", () => expect([money(14400, "USD"), money(-600, "USD")]).toEqual(["14,400 USD", "-600 USD"]));
});

describe("chart", () => {
  it("lifts the pen at a pause", () => {
    const path = linePath({ time: [0, 1, 2, 3], low: [1, 1, null, 2], high: [1, 3, null, 2] }, (t) => t, (v) => v);
    expect(path.match(/M/g)).toHaveLength(2);
  });
  it("finds the pause before a failure", () => {
    expect(longestPause([0, 4, 8, 9], [1, null, 1, 1], 8)).toEqual({ from: 0, to: 8 });
    expect(longestPause([0, 4, 8], [1, null, 1], 8 + 7 * HOUR)).toBeNull();
  });
});

describe("forecast", () => {
  it("is never fully sure", () => {
    expect([chanceText(0, 200), chanceText(0, 25), chanceText(1, 200), chanceText(0.354, 200)]).toEqual(["less than 1%", "less than 4%", "more than 99%", "about 35%"]);
  });
  it("measures the mistake only where something was recorded", () => {
    expect(missed([1, 2, 3], [2, null, 6])).toBe(2);
    expect(missed([1], [null])).toBeNull();
    expect(missed(null, [1])).toBeNull();
  });
  it("shows three times its length of the past, and all of the future", () => {
    const n = 20, at = "2020-01-02T00:00:00", start = parse(at);
    const f = { at, step: HOUR, time: [start, start + HOUR], before: { time: Array.from({ length: n }, (_, i) => start - (n - i) * HOUR), value: Array(n).fill(1) } } as unknown as Forecast;
    const { readings, view } = chartOf(f);
    expect(readings.time).toHaveLength(6);
    expect(view).toEqual({ from: start - 6 * HOUR, to: start + 2 * HOUR });
  });
  it("offers the moment before each warning, in order", () => {
    const w = (since: string) => ({ since }) as Warning, m = { last: "2020-02-01T00:00:00" } as Machine;
    expect(momentsOf(m, [w("2020-01-20T00:00:00"), w("2020-01-10T00:00:00")]).map((p) => p.at)).toEqual([null, parse(m.last), parse("2020-01-10T00:00:00"), parse("2020-01-20T00:00:00")]);
  });
  it("says why it is only a test", () => expect(doubts({ problems: ["short"] } as Tested)[0]).toContain("too short"));
  it("gives a reason where there is no forecast", () => expect(DOMAINS.filter((d) => d.noFuture).map((d) => d.id)).toEqual(["heart", "more"]));
});

describe("architecture", () => {
  const found = JSON.parse(readFileSync("public/data/cases/architecture.json", "utf8")) as Architecture;
  const methods: Method[] = Object.values(METHODS), steps = [...SYSTEM, ...BESIDE];
  const texts = [...steps.flatMap((s) => [s.short, ...s.text]), ...FIELDS.flatMap((f) => [f.problem, ...f.weak, ...f.data.flatMap((d) => [d.shape, d.labels, d.split])]),
    ...methods.flatMap((m) => [m.idea, ...m.flow.flat(), ...m.parts.flatMap((p) => [p.layers, p.size, p.input, p.output])])];
  it("finds every number and table it names", () => {
    for (const t of texts) expect(fill(t, found.numbers)).not.toContain("{");
    for (const name of [...steps.flatMap((s) => s.tables ?? []), ...FIELDS.flatMap((f) => f.tables)]) expect(found.tables[name], name).toBeDefined();
  });
  it("types no measured number into the page", () => {
    // Names, a year, the fixed value of guessing, and the shape of a method. Everything else must be {read}.
    const fixed = /\{\w+\}|Qwen3-0\.6B|Chronos-2-small|RATs40K|ESP32|2610\.\d+|1D-CNN|F1\b|January 2015|end of 2014|gives 0\.50|\b[234] (blocks|learned numbers)/g;
    for (const t of texts) expect(t.replace(fixed, ""), t).not.toMatch(/\d/);
  });
  it("calculates every example correctly", () => {
    for (const { example: e, name } of [...methods.flatMap((m) => m.formulas), MONEY, PLACE, RANGE]) {
      const code = e.sum.replace(/−/g, "-").replace(/×/g, "*").replace(/2 \^ \((.*?)\)/g, "Math.pow(2, $1)").replace(/\^/g, "**").replace(/\|(.*?)\|/g, "Math.abs($1)").replace(/\b(log2|min|exp)\(/g, "Math.$1(");
      const digits = e.result.split(".")[1]?.length ?? 0;
      expect((Function(`return ${code}`)() as number).toFixed(digits), name).toBe(e.result.replace("−", "-"));
    }
  });
  it("has a page for every field", () => expect(FIELDS.map((f) => f.id)).toEqual(DOMAINS.map((d) => d.id)));
  it("names the files behind a text", () => expect(filesOf(["{metro_rows} and {metro_sensors}"], found.numbers)).toEqual(["results/data_report.md"]));
  it("draws the boxes inside any width, without overlap", () => {
    for (const width of [100, 300, 700, 1200]) for (const count of [1, 3, 6, 10]) {
      const { boxes, arrows, height } = snake(count, width);
      expect(arrows).toHaveLength(count - 1);
      for (const b of boxes) { expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.w).toBeLessThanOrEqual(width + 0.01); expect(b.y + b.h).toBeLessThanOrEqual(height); }
      expect(new Set(boxes.map((b) => `${b.x.toFixed(1)} ${b.y}`)).size).toBe(count);
    }
  });
  it("keeps the words short enough for a box", () => {
    for (const [name, short] of [...steps.map((s) => [s.name, s.short]), ...methods.flatMap((m) => m.flow)]) { expect(fill(name, found.numbers).length, name).toBeLessThanOrEqual(16); expect(fill(short, found.numbers).length, short).toBeLessThanOrEqual(21); }
  });
});

describe("trust", () => {
  const found = JSON.parse(readFileSync("public/data/cases/architecture.json", "utf8")) as Architecture;
  const machine = (more: Partial<Machine>) => ({ name: "m", title: "M", sensors: {}, first: "2020-01-01", last: "2020-01-02", ...more }) as unknown as Machine;
  const method = (result: string) => ({ name: "", how: "", result, tested: "in general" });
  const warning = (id: number, verdict: string | null) => ({ id, machine: "m", since: "2020-01-01T05:00", raised: "2020-01-01T05:00", until: "2020-01-01T06:00", verdict }) as unknown as Warning;
  it("says something about every field and reads every number", () => {
    expect(VERDICTS.map((v) => v.id).sort()).toEqual(DOMAINS.map((d) => d.id).sort());
    for (const text of [...[...VERDICTS, OWN].flatMap((v) => [v.stamp, v.result, v.but]), ...RULES, ...OPEN, trust(machine({}))]) {
      expect(fill(text, found.numbers), text).not.toMatch(/[{}]|undefined/);
      expect(text.replace(/\{\w+\}|F1\b|\b1 is perfect|gives 0\.50/g, ""), text).not.toMatch(/\d/);
    }
  });
  it("puts the right test beside an answer", () => {
    expect(trust(machine({ method: method("Found 1 of 2.") }))).toContain("Found 1 of 2.");
    expect(trust(machine({ own: true, method: method("3 warnings") }))).toBe("in general");
    expect(failed(machine({ method: method("Found 0 of 3.") }))).toBe(true);
    expect(failed(machine({ method: method("Found 10 of 30.") }))).toBe(false);
  });
  it("counts the marks of the user", () => {
    const [m] = marksOf([machine({}), machine({ name: "other" })], [warning(1, "real"), warning(2, "false"), warning(3, null)]);
    expect([m.real, m.wrong, m.open]).toEqual([1, 1, 1]);
    expect(marksOf([machine({})], [warning(3, null)])).toEqual([]);
  });
  it("claims no truth where nobody marked it", () => {
    expect(truthOf(machine({ own: true, method: method("") }), warning(1, null), [])).toBeNull();
    expect(truthOf(machine({ method: method("") }), warning(1, null), [])?.real).toBe(false);
  });
  it("opens own data on its own page, and a report by number or stretch", () => {
    expect(historyLink(OWN_NAME, { from: 1, to: 2 })).toBe("#/own/1-2");
    expect(reportLink({ warning: 7 })).toBe("#/report/7");
    expect(reportLink({ machine: "a b", from: 1, to: 2 })).toBe("#/report/a%20b/1-2");
  });
  it("points the tour only at pages that exist", () => {
    const every = ["cloud server", "example iot", "heart easy"].flatMap((id) => [true, false].flatMap((yes) => [guideOf(id, { warned: yes }), detailsOf(id, { warned: yes, wide: yes })]));
    for (const stop of every.flat()) if (!stop.ask) expect(stop.link).toMatch(/^#\/(|inspect\/.+|architecture(\/.+)?|proof|own)$/);
    for (const stop of [...every.flat(), ...checksStops("storage"), ...checksStops("point")]) expect(stop.text.split(" ").length, stop.text).toBeLessThanOrEqual(14);
  });
  it("asks what comes next only at the end", () => {
    const stops = guideOf("heart easy", { warned: true });
    expect(stops.map((s) => !!s.ask)).toEqual(stops.map((_, i) => i === stops.length - 1));
  });
  it("walks the dashboard from the picked problem to the nets, then shows a vote", () => {
    const at = (id: string) => guideOf(id, { warned: true }).map((s) => s.at);
    expect(at("storage cut")).toEqual([".map-grid", ".case", ".phases", ".finds", ".signal > .panel", ".signal .panel-foot", ".answer > section", ".nets", ".fields", ".votes-scene .stage", ""]);
    const vote = (id: string) => guideOf(id, { warned: true }).find((s) => s.at === ".votes-scene .stage")!.link;
    expect(["storage cut", "compressor 1", "new patient", "cloud server", "city taxis"].map(vote)).toEqual(["heart", "heart", "heart", "server", "taxi"].map((f) => `#/architecture/${f}`));
  });
  it("reads old Windows files and makes a stable example", () => {
    expect(decode(new Uint8Array([0x54, 0xfc]).buffer)).toBe("T\u00fc");
    expect(example()).toBe(example());
    expect(example().split("\n")).toHaveLength(673);
  });
});

describe("the nets on the dashboard", () => {
  const index = JSON.parse(readFileSync("public/data/cases/index.json", "utf8")) as { machines: Machine[]; warnings: Warning[]; reports: Report[] };
  const rainFor = (name: string, on?: boolean[]) => {
    const machine = index.machines.find((m) => m.name === name)!;
    return savedRain(machine, index.warnings.filter((w) => w.machine === name), index.reports.filter((r) => r.machine === name), on ?? FORECAST_NETS.map(() => true));
  };
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  it("catch every saved warning and say the same as the test result", () => {
    for (const m of index.machines) {
      const rain = rainFor(m.name), own = index.warnings.filter((w) => w.machine === m.name);
      expect(sum(rain.real) + sum(rain.wrong), m.name).toBe(own.length);
      expect(rain.drops.length, m.name).toBeGreaterThan(0);
      const told = /Found (\d+) of (\d+) (?:known|failures)/.exec(m.method?.result ?? "");
      if (told) expect(rain.missed, m.name).toBe(+told[2] - +told[1]);
      const wrong = /(\d+) false alarms? in \d+ (?:days|hours)/.exec(m.method?.result ?? "");
      if (wrong) expect(sum(rain.wrong), m.name).toBe(+wrong[1]);
    }
  });
  it("have the same five places for every problem, and a reason for each grey one", () => {
    for (const m of index.machines) {
      const nets = netsOf(m), rain = rainFor(m.name);
      expect(nets.length, m.name).toBe(5);
      nets.forEach((n, i) => { if (n.why) expect(rain.real[i] + rain.wrong[i], `${m.name} ${n.name}`).toBe(0); });
      expect([0, 4], m.name).toContain(nets.filter((n) => n.why).length);
      for (const d of rain.drops) expect(d.tag?.what, m.name).toBeTruthy();
    }
  });
  it("let a warning fall when the nets that caught it are off", () => {
    const all = rainFor("machine temperature"), last = rainFor("machine temperature", [false, false, true, false, false]);
    expect(sum(all.real) + sum(all.wrong)).toBe(3);
    expect(sum(last.real) + sum(last.wrong)).toBe(1);
  });
  it("say why a grey view does not fit", () => {
    for (const d of DOMAINS) for (const one of d.cases) for (const p of PHASES) {
      const machine = index.machines.find((m) => m.name === one.id)!, fits = p.id === "future" ? !!machine.forecast?.length : true;
      expect(closed(d, one, p.id) === null, `${one.id} ${p.id}`).toBe(fits);
    }
  });
});

describe("the list and the answer", () => {
  const index = JSON.parse(readFileSync("public/data/cases/index.json", "utf8")) as { machines: Machine[]; warnings: Warning[]; reports: Report[] };
  const of = (m: Machine) => ({ warnings: index.warnings.filter((w) => w.machine === m.name), reports: index.reports.filter((r) => r.machine === m.name) });
  it("list every warning and every missed problem of all recordings, by time", () => {
    expect(index.machines).toHaveLength(19);
    for (const m of index.machines) {
      const { warnings, reports } = of(m), rows = rowsOf(m, warnings, reports), sum = tally(m, warnings, reports);
      expect(rows.length, m.name).toBeGreaterThan(0);
      expect(rows.length, m.name).toBe(sum.warnings + sum.known - sum.caught);
      expect(rows.filter((r) => r.look === "wrong").length, m.name).toBe(sum.wrong);
      expect(new Set(rows.map((r) => r.id)).size, m.name).toBe(rows.length);
      const times = rows.map((r) => Date.parse(`${r.start}Z`) || Date.parse(r.start));
      expect(times, m.name).toEqual([...times].sort((a, b) => a - b));
    }
  });
  it("give every warning a label, a cause and at most two short sentences", () => {
    for (const w of index.warnings) {
      const m = index.machines.find((one) => one.name === w.machine)!, text = explain(m, w.answer), cause = causeOf(m, w.answer);
      expect(labelOf(m, w.answer), w.machine).toBeTruthy();
      expect(cause.main, w.machine).toBeTruthy();
      expect(text, w.machine).not.toMatch(/undefined|NaN|null/);
      expect(text.split(/(?<=\.)\s/).length, text).toBeLessThanOrEqual(2);
      expect(text.length, text).toBeLessThan(140);
    }
  });
  it("never name a broken part in the visitor's own file", () => {
    const m = index.machines.find((one) => one.name === "storage disk")!, { answer } = index.warnings.find((w) => w.machine === m.name)!;
    expect(causeOf({ ...m, own: true }, answer).title).toBe("Possible cause");
  });
  it("name the broken part for storage, and call everything else a guess", () => {
    for (const w of index.warnings) {
      const m = index.machines.find((one) => one.name === w.machine)!, { title, main } = causeOf(m, w.answer);
      expect(title, w.machine).toBe(m.name.startsWith("storage") ? "Cause" : "Possible cause");
      if (title === "Cause") expect(main).toMatch(/^Server \d/);
    }
  });
});

describe("the labels beside the nets", () => {
  const index = JSON.parse(readFileSync("public/data/cases/index.json", "utf8")) as { machines: Machine[]; warnings: Warning[]; reports: Report[] };
  it("never overlap, stay inside and keep their order", () => {
    for (const wanted of [[], [480], [120, 120, 120], [10, 10, 300, 480, 480, 480], Array(MOST).fill(475)]) {
      const at = spread(wanted, ROW, 30, 500);
      at.forEach((y, i) => { expect(y - ROW / 2).toBeGreaterThanOrEqual(30); expect(y + ROW / 2).toBeLessThanOrEqual(500); if (i) expect(y - at[i - 1]).toBeGreaterThanOrEqual(ROW - 1e-6); });
    }
    expect(spread([100, 300], ROW, 0, 500)).toEqual([100, 300]);
  });
  it("name only anomalies, always the selected one, and count the rest", () => {
    for (const m of index.machines) {
      const rain = savedRain(m, index.warnings.filter((w) => w.machine === m.name), index.reports.filter((r) => r.machine === m.name), [true, true, true, true, true]);
      for (const { tag } of rain.drops) {
        const { labels, more } = labelsOf(rain, tag!.id);
        expect(labels.some((l) => l.drop.tag!.id === tag!.id), `${m.name} ${tag!.id}`).toBe(true);
        expect(labels.length + more, m.name).toBe(rain.drops.length);
        expect(new Set(labels.map((l) => l.key)).size, m.name).toBe(labels.length);
      }
    }
  });
  it("carry the real model names", () => {
    const of = (name: string) => netsOf(index.machines.find((m) => m.name === name)!).filter((n) => !n.why).map((n) => n.name);
    expect(of("machine temperature")).toEqual(["Robust z-score", "Same time on earlier days", "Isolation Forest", "Dense network", "TCN"]);
    for (const m of index.machines) expect(of(m.name).length, m.name).toBeGreaterThan(0);
  });
});

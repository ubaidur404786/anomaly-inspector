import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allChecks, pointAlerts } from "../src/lib/alerts";
import { unpack, type PointInfo } from "../src/lib/data";
import { columnOf, inspect, readTable, rowsPerDay, timeOf } from "../src/lib/own";
import { rainOf } from "../src/lib/rain";
import { CASES } from "../src/lib/words";

const load = (name: string) => {
  const b = readFileSync(`public/data/${name}.bin`);
  return unpack<any>(JSON.parse(readFileSync(`public/data/${name}.json`, "utf8")), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};
const wave = (n: number, odd: number) => Float64Array.from({ length: n }, (_, i) => 50 + 10 * Math.sin((i / 24) * 2 * Math.PI) + (i * 7919 % 13) / 13 + (i === odd ? -14 : 0));

describe("a visitor's file", () => {
  it("reads comma and semicolon files", () => {
    const a = readTable("time,load,name\n2024-01-01 00:00,1.5,x\n2024-01-01 01:00,2.5,y\n");
    expect(a.time).toBe(0); expect(a.numbers.map((c) => c.name)).toEqual(["load"]); expect([...columnOf(a, 1)]).toEqual([1.5, 2.5]);
    expect(rowsPerDay(a.rows.map((r) => timeOf(r[0])))).toBe(24);
    expect([...columnOf(readTable("load;b\n1,5;2\n2,5;3"), 0)]).toEqual([1.5, 2.5]);
    expect([...columnOf(readTable("4\n5\n6"), 0)]).toEqual([4, 5, 6]);
  });
  it("says clearly what is wrong with a file", () => {
    expect(() => readTable("")).toThrow("empty"); expect(() => readTable("a,b\nx,y\nz,w")).toThrow("numbers"); expect(() => inspect(wave(40, -1), 0)).toThrow("60 rows");
  });
  it("finds a value that is only wrong for its time", () => {
    const { alerts } = inspect(wave(1200, 900), 24);
    expect(alerts.length).toBe(1); expect(alerts[0].peak).toBe(900); expect(alerts[0].checks).toEqual(["L2"]);
    expect(inspect(wave(1200, -1), 24).alerts.length).toBe(0);
  });
  it("finds the breakdown of the example machine", () => {
    const pack = load("machine"), [a, b] = pack.info.windows[3];
    const { alerts } = inspect(Float64Array.from(pack.get("value")), 288);
    console.log(alerts.map((x) => [x.first, x.last, x.strength.toFixed(1), x.checks.join("+")].join(" ")));
    expect(alerts.some((x) => x.first <= b && x.last >= a)).toBe(true);
  });
});

describe("the nets", () => {
  it.each(CASES.filter((c) => c.kind !== "storage").map((c) => [c.id, c] as const))("%s: every real problem is one red ball", (_, words) => {
    const pack = load(words.pack), rain = rainOf(words, pack, allChecks), sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
    expect(sum(rain.real) + sum(rain.wrong) + rain.missed).toBe(rain.drops.length);
    if (words.kind === "point") {
      const one = pointAlerts(pack as { info: PointInfo; get: any }, words.windows!, allChecks, 1);
      expect(sum(rain.real)).toBe(one.caught); expect(sum(rain.wrong)).toBe(one.alerts.filter((a) => !a.right).length);
    }
    console.log(words.id, rain.real, rain.wrong, rain.missed);
  });
});

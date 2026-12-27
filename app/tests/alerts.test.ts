import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allChecks, pointAlerts } from "../src/engine/alerts";
import { unpack, type PointInfo } from "../src/data/packs";
import { rainOf } from "../src/features/nets/rain";
import { CASES } from "../src/catalog/checks";

const load = (name: string) => {
  const b = readFileSync(`public/data/${name}.bin`);
  return unpack<any>(JSON.parse(readFileSync(`public/data/${name}.json`, "utf8")), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};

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

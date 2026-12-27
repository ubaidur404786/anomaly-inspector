/** What "How it works" shows must be what the app says elsewhere. */
import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { best, inReport, loadRule } from "../src/features/architecture/machine/rule/think";
import { FIELDS, chance, loadTrees, plain, sums } from "../src/features/architecture/machine/trees/think";
import { NEEDED, meet, treesOf } from "../src/features/architecture/machine/checks/think";

vi.stubGlobal("fetch", async (url: string | URL) => { const path = String(url).replace(/^.*?data\//, "").split("?")[0]; return new Response(readFileSync(new URL(`../public/data/${path}`, import.meta.url))); });
const json = (path: string) => JSON.parse(readFileSync(new URL(`../public/data/${path}`, import.meta.url), "utf8"));

test("the rule in the browser gives the saved warnings", async () => {
  const r = await loadRule(), saved = json("cases/index.json").warnings.filter((w: { machine: string }) => w.machine === "compressor 1"), ms = (s: string) => Date.parse(`${s}Z`);
  const both = (l: { since: number; raised: number; until: number }[]) => l.map((w) => [w.since, w.raised, w.until].map((t) => Math.round(t / 1000))).sort((a, b) => a[0] - b[0]);
  expect(both(r.warnings)).toEqual(both(saved.map((w: Record<string, string>) => ({ since: ms(w.since), raised: ms(w.raised), until: ms(w.until) }))));
  expect(r.warnings.filter((w) => inReport(r, w)).length).toBe(1);
  const t = r.tries[best(r.tries, r.mostShare)];
  expect(Math.round(t.limit)).toBe(Math.round(r.limit)); expect(t.hours).toBe(r.hours);
});
test("the trees add up to the chance, and every number has a name", async () => {
  const t = await loadTrees();
  for (const [id] of FIELDS) { const e = t.examples[id]; expect(chance(sums(t.start, e.each).at(-1)!)).toBeCloseTo(e.chance, 2); for (const way of e.ways) for (const [f, limit, below] of way) if (Math.abs(e.features[f] - limit) > 0.002) expect(e.features[f] < limit).toBe(!!below); }
  expect(t.names.filter((n) => plain(n) === n)).toEqual([]);
});
test.each(["heart_easy", "heart_medium", "heart_hard", "server", "taxi", "machine"])("%s: the votes fit the saved scores", async (name) => {
  const s = await meet(name);
  expect(s.items.length).toBeGreaterThan(3); expect(s.strip.length).toBeGreaterThan(100);
  for (const i of s.items) { expect(i.votes).toBe(i.ratio.filter((r) => r > 1).length); expect(i.votes >= NEEDED).toBe(i.verdict === "found" || i.verdict === "false"); }
  if (s.kind === "point") for (const i of s.items) { const { ways, usual } = treesOf(s, i.rows[2]); const mean = ways.reduce((a, w) => a + w.length, 0) / ways.length; expect(2 ** (-mean / usual) / s.limits[2]).toBeCloseTo(i.ratio[2], 1); }
});

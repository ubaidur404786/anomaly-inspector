/** The right column of the nets: which anomalies get a label, and where it stands so that no label covers another. */
import type { Drop, Rain } from "./rain";

/** The green line at the bottom counts as one more net: a missed problem lies there. */
export const GROUND = 5;
export const MOST = 8, ROW = 46;
export interface Label { key: string; drop: Drop; /** equal tested times share one label */ many: number; net: number }

/** A false alarm that no net holds any more is simply gone. */
const placeOf = (d: Drop) => (d.net >= 0 ? d.net : d.real ? GROUND : -1);

/** At most `most` labels. The selected anomaly always has one, then every net and every kind takes its turn. */
export function labelsOf(rain: Rain, picked: number | null = null, most = MOST): { labels: Label[]; more: number } {
  const many = new Map<Drop, number>();
  for (const d of rain.drops) if (d.tag && placeOf(d) >= 0) many.set(d, (many.get(d) ?? 0) + 1);
  const all = [...many].map(([drop, n]): Label => ({ key: `${placeOf(drop)}:${drop.tag!.id ?? drop.tag!.what}`, drop, many: n, net: placeOf(drop) }));
  const groups = new Map<string, Label[]>(), chosen = all.filter((l) => picked !== null && l.drop.tag!.id === picked).slice(0, most);
  for (const l of all) if (!chosen.includes(l)) { const k = `${l.drop.real}${l.net}`; groups.set(k, [...(groups.get(k) ?? []), l]); }
  const turns = [...groups].sort(([a], [b]) => (a < b ? 1 : -1)).map(([, list]) => list);
  for (let i = 0; chosen.length < most && turns.some((g) => i < g.length); i++) for (const g of turns) if (g[i] && chosen.length < most) chosen.push(g[i]);
  const shown = chosen.reduce((a, l) => a + l.many, 0), total = all.reduce((a, l) => a + l.many, 0);
  return { labels: chosen.sort((a, b) => a.net - b.net || (a.drop.tag!.at ?? 0) - (b.drop.tag!.at ?? 0)), more: total - shown };
}

/** Middle of each row, as near as possible to where it wants to be. The order stays, and rows never overlap. */
export function spread(wanted: number[], size: number, top: number, bottom: number): number[] {
  const groups: { sum: number; n: number }[] = [];
  wanted.forEach((y, i) => {
    groups.push({ sum: y - i * size, n: 1 });
    // Two groups in the wrong order become one group around their common middle.
    for (let g = groups.at(-2); g && g.sum / g.n > groups.at(-1)!.sum / groups.at(-1)!.n; g = groups.at(-2)) { const last = groups.pop()!; g.sum += last.sum; g.n += last.n; }
  });
  const low = top + size / 2, high = Math.max(low, bottom - size / 2 - (wanted.length - 1) * size);
  return groups.flatMap((g) => Array<number>(g.n).fill(Math.min(high, Math.max(low, g.sum / g.n)))).map((y, i) => y + i * size);
}

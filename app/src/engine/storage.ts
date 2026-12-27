/** The storage system: 171 sensors, 3 equal servers, 12 disks. The same steps as senior/grid.py, tested against Python. */
import type { Pack } from "../data/packs";
import type { Run } from "./score";

export const SERVERS = ["store1", "store2", "store3"] as const;
export const DISKS = ["g1disk01", "g1disk02", "g2disk01", "g2disk02"] as const;
/** The order of the network: first the servers, then all disks. */
export const PARTS = [...SERVERS, ...SERVERS.flatMap((s) => DISKS.map((d) => `${s}-${d}`))];
/** The order for people: every server with its own disks. */
export const ROWS = SERVERS.flatMap((s) => [s as string, ...DISKS.map((d) => `${s}-${d}`)]);
export type Kind = "disk" | "cut" | "program" | "slow";
export interface Problem { part: string; kind: Kind; sure: string; start: number; end: number; what: string; why: string; first: string }
export interface Real { part: string; kind: Kind; start: number; end: number; found: boolean }
export interface StorageInfo { id: string; start: number; sensors: string[]; limit: number; severity: string; customers: string; problems: Problem[]; truth: Real[] }
export interface Sample { id: string; name: string; start: number; hours: number; line: number[] }
export type Recording = Pack<StorageInfo>;

export const partName = (part: string) => {
  const [server, disk] = part.split("-");
  return `Server ${server.slice(-1)}${disk ? `, disk ${DISKS.indexOf(disk as (typeof DISKS)[number]) + 1}` : ""}`;
};

/** All readings of one sensor. NaN means that nothing arrived. */
export function sensor(pack: Recording, name: string): Float32Array {
  const at = pack.info.sensors.indexOf(name), n = minutes(pack).length;
  if (at < 0) throw new Error(`There is no sensor called "${name}"`);
  return pack.get("values").subarray(at * n, (at + 1) * n);
}
export const minutes = (pack: Recording) => pack.get<Uint16Array>("minute");
export const times = (pack: Recording) => Float64Array.from(minutes(pack), (m) => pack.info.start + m * 60000);

/** The average of several lists. Gaps do not count. Only gaps: a gap. */
export function average(lists: ArrayLike<number>[]): Float64Array {
  return Float64Array.from({ length: lists[0].length }, (_, t) => {
    let sum = 0, count = 0;
    for (const l of lists) if (!Number.isNaN(l[t])) { sum += l[t]; count++; }
    return count ? sum / count : NaN;
  });
}

const SMALL: [string, number][] = [["bytes", 10000], ["milliseconds", 0.05], ["ratio", 0.01], ["seconds", 0.001]];

/** Each value minus the middle of all values up to this minute. The future is never used. */
function againstPast(x: ArrayLike<number>): Float64Array {
  const seen: number[] = [], out = new Float64Array(x.length);
  for (let t = 0; t < x.length; t++) {
    const v = x[t];
    if (!Number.isNaN(v)) {
      let low = 0, high = seen.length;
      while (low < high) { const mid = (low + high) >> 1; if (seen[mid] < v) low = mid + 1; else high = mid; }
      seen.splice(low, 0, v);
    }
    const n = seen.length;
    out[t] = n < 10 ? NaN : v - (n % 2 ? seen[n >> 1] : (seen[n / 2 - 1] + seen[n / 2]) / 2);
  }
  return out;
}
const gone = (x: ArrayLike<number>) => Float64Array.from(x, (v) => (Number.isNaN(v) ? 1 : 0));
const minus = (a: ArrayLike<number>, b: ArrayLike<number>) => Float64Array.from(a, (v, i) => v - b[i]);

/** What the network reads: every part against its twins, against its own past, and its missing readings. */
export function describe(pack: Recording) {
  const all = pack.info.sensors, T = minutes(pack).length;
  const own = all.filter((c) => c.startsWith("store1-")).map((c) => c.slice(7));
  const disk = own.filter((c) => c.startsWith(`${DISKS[0]}-`)).map((c) => c.slice(DISKS[0].length + 1));
  const single = own.filter((c) => !DISKS.some((d) => c.startsWith(d)));
  const log = (name: string) => {
    const small = SMALL.find(([end]) => name.endsWith(end))?.[1] ?? 1;
    return Float64Array.from(sensor(pack, name), (v) => Math.log(Math.max(v, 0) + small)); // NaN stays NaN
  };
  const disks = SERVERS.map((s) => DISKS.map((d) => disk.map((k) => log(`${s}-${d}-${k}`))));
  const servers = SERVERS.map((s, i) => [...single.map((k) => log(`${s}-${k}`)), ...disk.map((_, k) => average(disks[i].map((d) => d[k])))]);
  const fill = (table: Float64Array[][], twins: (part: number) => number[], nearby: (part: number, channel: number) => ArrayLike<number>) => {
    const channels = table[0].length, out = new Float32Array(table.length * channels * 3 * T);
    table.forEach((part, p) => part.forEach((x, c) => {
      const views = [againstPast(minus(x, average(twins(p).map((q) => table[q][c])))), againstPast(x), minus(gone(x), nearby(p, c))];
      views.forEach((v, k) => { const at = (p * channels * 3 + c * 3 + k) * T; for (let t = 0; t < T; t++) out[at + t] = Number.isNaN(v[t]) ? 0 : Math.max(-1e6, Math.min(1e6, v[t])); });
    }));
    return { x: out, channels: channels * 3 };
  };
  const others = (s: number) => [0, 1, 2].filter((o) => o !== s);
  const silent = servers.map((s) => average(s.slice(0, single.length).map(gone))); // how much of a server is missing
  return { T,
    servers: fill(servers, others, (s, c) => average(others(s).map((o) => gone(servers[o][c])))),
    disks: fill(disks.flat(), (p) => others(p >> 2).map((o) => o * 4 + (p % 4)), (p) => silent[p >> 2]) };
}

/** Scores of all 15 parts, one part after the other. */
export async function scoreParts(pack: Recording, run: Run): Promise<Float32Array> {
  const { T, servers, disks } = describe(pack), out = new Float32Array(15 * T);
  out.set((await run("storage-servers", servers.x, [3, servers.channels, T])).score);
  out.set((await run("storage-disks", disks.x, [12, disks.channels, T])).score, 3 * T);
  return out;
}

/** How suspicious each part is between two times: the average of its ten highest minutes, divided by the limit. */
export function suspicion(pack: Recording, scores: Float32Array, start: number, end: number) {
  const time = times(pack), T = time.length;
  return PARTS.map((part, p) => {
    const top = Array.from(scores.subarray(p * T, (p + 1) * T)).filter((_, t) => time[t] >= start && time[t] <= end).sort((a, b) => b - a).slice(0, 10);
    return { part, times: Math.max(0, top.reduce((a, b) => a + b, 0) / (top.length || 1) / pack.info.limit) };
  }).sort((a, b) => b.times - a.times);
}

/** The average of the minutes around each minute. A gap stays a gap. */
export function smooth(x: ArrayLike<number>, half = 7): Float64Array {
  return Float64Array.from(x, (v, t) => {
    if (Number.isNaN(v)) return NaN;
    let sum = 0, count = 0;
    for (let i = Math.max(0, t - half); i <= Math.min(x.length - 1, t + half); i++) if (!Number.isNaN(x[i])) { sum += x[i]; count++; }
    return sum / count;
  });
}

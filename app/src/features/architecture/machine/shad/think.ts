/** Everything the scene "In use" shows about one recording. Calculated here, in the browser. */
import { loadJson, loadPack } from "../../../../data/packs";
import { read, soFar, weightsOf, type Inside, type Places, type Weights } from "../../../../engine/reader";
import { DISKS, PARTS, SERVERS, describe, sensor, times, type Kind, type Recording, type StorageInfo } from "../../../../engine/storage";

export interface Round { loss: number | null; new: number; seen: number[][]; unseen: number[][]; push: Record<string, number>; filters: number[][] }
export interface Training { learned: number; held: number; columns: number; truth: Record<"seen" | "unseen", number[][]>; rounds: Round[]; minutes: Record<"seen" | "unseen", number> }
export interface Flow { weights: Places; training: Training; all: Float32Array }
let flow: Promise<Flow> | null = null;
export const loadFlow = () => (flow ??= Promise.all([loadJson<Omit<Flow, "all">>("flow/shad"), fetch(`${import.meta.env.BASE_URL}data/flow/shad.bin`).then((r) => { if (!r.ok) throw new Error(`Could not load the network (${r.status})`); return r.arrayBuffer(); })])
  .then(([info, b]) => ({ ...info, all: new Float32Array(b) }), (e) => { flow = null; throw e; }));

export interface Part extends Inside { name: string; server: boolean; channels: number; sensors: string[]; weights: Weights; alarm: Float32Array; /** how much each view differs from usual, 3 rows */ views: Float32Array }
export interface Thought { pack: Recording; T: number; time: Float64Array; parts: Part[]; limit: number; truth: { part: number; kind: Kind; from: number; to: number; found: boolean }[]; /** first minute with an alarm, or -1 */ alarm: number }

export async function think(id: string): Promise<Thought> {
  const [f, pack] = await Promise.all([loadFlow(), loadPack<StorageInfo>(`storage/${id}`)]);
  await new Promise((r) => setTimeout(r, 30)); // the page says "calculating" first
  const all = describe(pack), T = all.T, time = times(pack), own = pack.info.sensors.filter((s) => s.startsWith("store1-")).map((s) => s.slice(7));
  const disk = own.filter((s) => s.startsWith(DISKS[0])).map((s) => s.slice(DISKS[0].length + 1)), single = own.filter((s) => !DISKS.some((d) => s.startsWith(d)));
  const parts = PARTS.map((name, p): Part => {
    const server = p < SERVERS.length, { x, channels } = server ? all.servers : all.disks, at = (server ? p : p - SERVERS.length) * channels * T;
    const weights = weightsOf(f.all, f.weights, server ? "servers" : "disks"), inside = read(x.subarray(at, at + channels * T), channels, T, weights), views = new Float32Array(3 * T);
    for (let c = 0; c < channels; c++) for (let t = 0; t < T; t++) views[(c % 3) * T + t] += Math.abs(inside.input[c * T + t]) / (channels / 3);
    return { ...inside, name, server, channels, sensors: server ? [...single, ...disk.map((d) => `data disks-${d}`)] : disk, weights, alarm: soFar(inside.score), views };
  });
  const minute = (ms: number) => { const k = time.findIndex((t) => t >= ms); return k < 0 ? T - 1 : k; }, limit = pack.info.limit;
  let alarm = -1;
  for (let t = 0; t < T && alarm < 0; t++) if (parts.some((p) => p.alarm[t] > limit)) alarm = t;
  return { pack, T, time, parts, limit, alarm, truth: pack.info.truth.map((r) => ({ part: PARTS.indexOf(r.part), kind: r.kind, from: minute(r.start), to: minute(r.end), found: r.found })) };
}

/** The readings of one sensor of a part. The average disk of a server is made of its data disks. */
export function readings(pack: Recording, part: string, name: string): Float32Array {
  if (!name.startsWith("data disks-")) return sensor(pack, `${part}-${name}`);
  const four = DISKS.map((d) => sensor(pack, `${part}-${d}-${name.slice(11)}`));
  return Float32Array.from(four[0], (_, t) => { const good = four.map((l) => l[t]).filter((v) => !Number.isNaN(v)); return good.length ? good.reduce((a, b) => a + b, 0) / good.length : NaN; });
}
/** The same part of the two other servers. */
export const twinsOf = (part: string) => { const [server, ...rest] = part.split("-"); return SERVERS.filter((s) => s !== server).map((s) => [s, ...rest].join("-")); };

const SAY: [RegExp, string][] = [[/disk_io_time_seconds/, "disk busy"], [/disk_read_bytes/, "disk reads"], [/disk_write_bytes/, "disk writes"], [/disk_usage_ratio/, "disk full"], [/latency_(\w+)_milliseconds/, "answer time, $1"], [/throughput_(\w+)_bytes/, "data $1"],
  [/network_(in|out)_bytes/, "network $1"], [/cpu_usage_ratio/, "processor use"], [/cpu_load_ratio/, "processor load"], [/memory_usage_ratio/, "memory use"], [/operations_(\w+)/, "jobs $1"], [/errors_(\w+)/, "errors $1"], [/(balance|repair|rebuild)_(\w+)_tasks/, "$1 jobs, $2"]];
export function sensorName(name: string) {
  const place = name.startsWith("data disks-") ? ", data disks" : name.startsWith("root-") ? ", system disk" : name.startsWith("ssd01-") ? ", fast disk 1" : name.startsWith("ssd02-") ? ", fast disk 2" : "";
  const found = SAY.find(([r]) => r.test(name)), text = found ? name.replace(new RegExp(`^.*?${found[0].source}.*$`), found[1]) : name.replaceAll("_", " ");
  return text[0].toUpperCase() + text.slice(1) + place;
}
export const KINDS: Record<Kind, string> = { disk: "Disk stopped", cut: "Server cut off", program: "Program stopped", slow: "Slow network" };

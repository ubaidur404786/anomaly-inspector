/** Load a case: one .json file with texts and limits, and one .bin file with long lists of numbers. */

export const CHECKS = ["L1", "L2", "L3", "L4", "L5"] as const;
export type Check = (typeof CHECKS)[number];
export type Numbers = Float32Array | Float64Array | Int32Array | Int16Array | Int8Array | Uint8Array | Uint16Array;
type Place = { type: string; at: number; length: number };

export interface Pack<Info> {
  info: Info;
  get: <T extends Numbers = Float32Array>(name: string) => T;
}

const TYPES = {
  float32: Float32Array, float64: Float64Array, int32: Int32Array, int16: Int16Array, int8: Int8Array, uint8: Uint8Array, uint16: Uint16Array,
} as const;

export function unpack<Info>(info: Info & { arrays: Record<string, Place> }, buffer: ArrayBuffer): Pack<Info> {
  const cache = new Map<string, Numbers>();
  return {
    info,
    get<T extends Numbers>(name: string): T {
      let found = cache.get(name);
      if (!found) {
        const place = info.arrays[name];
        if (!place) throw new Error(`The data has no list called "${name}"`);
        const Type = TYPES[place.type as keyof typeof TYPES];
        // A copy, because float64 lists must start at a multiple of 8 bytes.
        found = new Type(buffer.slice(place.at, place.at + place.length * Type.BYTES_PER_ELEMENT));
        cache.set(name, found);
      }
      return found as T;
    },
  };
}

const loaded = new Map<string, Promise<unknown>>();

async function fetchOk(path: string) {
  const answer = await fetch(`${import.meta.env.BASE_URL}data/${path}`);
  if (!answer.ok) throw new Error(`Could not load ${path} (${answer.status})`);
  return answer;
}

function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (!loaded.has(key)) {
    const promise = load();
    promise.catch(() => loaded.delete(key)); // a failed download may be tried again
    loaded.set(key, promise);
  }
  return loaded.get(key) as Promise<T>;
}

export const loadPack = <Info>(name: string) =>
  once(name, async () => {
    const [info, buffer] = await Promise.all([
      fetchOk(`${name}.json`).then((r) => r.json()),
      fetchOk(`${name}.bin`).then((r) => r.arrayBuffer()),
    ]);
    return unpack<Info>(info, buffer);
  });

export const loadJson = <T>(name: string) => once(name, () => fetchOk(`${name}.json`).then((r) => r.json() as Promise<T>));

export interface PointInfo {
  kind: "point"; start: number; minutes: number; fitEnd: number; testStart: number; windows: [number, number][];
  forestPath: number; spread: Record<"L4" | "L5", number>; limits: Record<Check, number>;
  usual: Record<"L1" | "L2" | "L4" | "L5", [number, number]>; factsUsual: number[];
}
export interface HeartInfo {
  kind: "heart"; record: number; rate: number; gain: number; startSecond: number;
  limits: Record<Check, number>; learned: number; usual: [number, number, number];
}
export interface PatientInfo { kind: "patient"; record: number; rate: number; gain: number; limit: number }
export interface CreateInfo {
  record: number; limits: Record<Check, number>; scale: Record<Check, number>;
  facts: Record<"height" | "spread" | "interval", [number, number, number]>;
  forestPath: number; spread: Record<"L4" | "L5", number>; seanetLimit: number; windows: { start: number; beats: number[] }[];
}

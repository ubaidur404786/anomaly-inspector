/** Edits for the "Try to fool it" page. They change a copy, never the real recording. */
export type HeartTool = "early" | "wide" | "tall" | "flip" | "missing" | "noise";
export const HEART_TOOLS: Record<HeartTool, { name: string; words: string }> = {
  early: { name: "Too early", words: "Move the beat closer to the one before" },
  wide: { name: "Wider", words: "Stretch the spike" },
  tall: { name: "Taller", words: "Make the beat stronger" },
  flip: { name: "Upside down", words: "Turn the beat around" },
  missing: { name: "Missing", words: "Take the beat away" },
  noise: { name: "Noise", words: "Add shaking, like a loose sensor" },
};

/** Smooth steps from 0 to 1 and back, so an edit has no hard edges. */
const fade = (i: number, n: number, edge = 14) => Math.min(1, i / edge, (n - 1 - i) / edge);

function noise(length: number) { // the same noise every time
  let seed = 7;
  const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return Float32Array.from({ length }, () => next() + next() + next() - 1.5);
}

export function editHeart(signal: Float32Array, beats: number[], which: number, tool: HeartTool | null, amount: number) {
  const out = signal.slice(), places = beats.slice();
  if (!tool || amount === 0) return { signal: out, beats: places, gone: false };
  if (tool === "noise") {
    noise(out.length).forEach((v, i) => { if (i >= 720 && i < 2520) out[i] += v * amount * 0.6; });
    return { signal: out, beats: places, gone: false };
  }
  const at = beats[which], first = at - 95, n = 235, line = (i: number) => signal[first] + ((signal[first + n - 1] - signal[first]) * i) / (n - 1);
  const piece = Float32Array.from({ length: n }, (_, i) => signal[first + i] - line(i)); // the beat above its base line
  const read = (x: number) => { const a = Math.floor(x); return a < 0 || a >= n - 1 ? 0 : piece[a] + (piece[a + 1] - piece[a]) * (x - a); };
  if (tool === "early") {
    const shift = Math.round(amount * 0.42 * 360);
    for (let i = 0; i < n; i++) out[first + i] = line(i);
    for (let i = 0; i < n; i++) out[first + i - shift] += piece[i];
    places[which] = at - shift;
    return { signal: out, beats: places, gone: false };
  }
  for (let i = 0; i < n; i++) {
    const old = piece[i];
    const value = tool === "tall" ? old * (1 + 1.6 * amount) : tool === "flip" ? old * (1 - 2 * amount) : tool === "missing" ? old * (1 - amount)
      : read(95 + (i - 95) / (1 + 2.6 * amount));
    out[first + i] = line(i) + old + (value - old) * fade(i, n);
  }
  const gone = tool === "missing" && amount > 0.8;
  if (gone) places.splice(which, 1);
  return { signal: out, beats: places, gone };
}

export type PointTool = "spike" | "drop" | "stuck" | "drift" | "shift";
export const POINT_TOOLS: Record<PointTool, { name: string; words: string }> = {
  spike: { name: "Sudden jump", words: "One short, high value" },
  drop: { name: "Outage", words: "Values fall for a while" },
  stuck: { name: "Stuck sensor", words: "The same value again and again" },
  drift: { name: "Slow drift", words: "Values creep up, little by little" },
  shift: { name: "Wrong time", words: "The day starts some hours late" },
};

export function editPoints(value: Float32Array, first: number, last: number, tool: PointTool | null, amount: number, size: number): Float32Array {
  const out = value.slice();
  if (!tool || amount === 0) return out;
  const n = last - first, middle = first + Math.round(n * 0.55), wide = Math.round(n * 0.14);
  for (let i = first; i < last; i++) {
    if (tool === "spike" && Math.abs(i - middle) <= 1) out[i] += amount * size;
    if (tool === "drop" && i >= middle && i < middle + wide) out[i] -= amount * size * 0.6;
    if (tool === "stuck" && i >= middle && i < middle + Math.round(n * 0.05 + n * 0.3 * amount)) out[i] = value[middle];
    if (tool === "drift") out[i] += (amount * size * 0.5 * (i - first)) / n;
    if (tool === "shift") out[i] = value[Math.max(0, i - Math.round(amount * n * 0.2))];
  }
  return out;
}

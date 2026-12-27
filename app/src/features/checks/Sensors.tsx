/** The charts for many sensors: one row for each part, all sensors as one picture, and the scores of the network. */
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { day, hour, nice } from "../../engine/alerts";
import { average, DISKS, PARTS, partName, ROWS, sensor, SERVERS, smooth, type Problem, type Real, type Recording } from "../../engine/storage";
import { useWidth } from "../../ui/Strip";

export type Signal = "waiting" | "writing" | "traffic" | "processor" | "disks" | "downloads" | "all";
interface Words { name: string; unit: string; about: string; look: string }
const SAME = "Which server is different from the other two?";
export const SIGNALS: Record<Signal, Words> = {
  traffic: { name: "Network traffic", unit: "MB/s", about: "How much data arrives at each server.", look: SAME },
  waiting: { name: "Waiting time", unit: "ms", about: "How long each server waits for answers from the others.", look: SAME },
  writing: { name: "Writing", unit: "MB/s", about: "How much each server writes to its disks.", look: SAME },
  processor: { name: "Processor", unit: "%", about: "How busy each server is.", look: SAME },
  disks: { name: "Single disks", unit: "MB/s", about: "How much is written to each of the 12 disks.", look: "Does one line stop while the others go on?" },
  downloads: { name: "Customer downloads", unit: "MB/s", about: "What customers download from the whole system.", look: "Is there a drop that lasts?" },
  all: { name: "All 171 sensors", unit: "", about: "Every line of this picture is one sensor. Dark means unusual for this sensor, red means that no reading arrived.", look: "This is what the inspector reads." },
};
interface Row { part: string; name: string; y: Float64Array }

function rowsOf(pack: Recording, signal: Exclude<Signal, "all">): Row[] {
  const get = (name: string, by: number) => Float64Array.from(sensor(pack, name), (v) => v * by), MB = 1e-6;
  const each = (make: (s: string) => Float64Array) => SERVERS.map((s) => ({ part: s as string, name: partName(s), y: make(s) }));
  if (signal === "waiting") return each((s) => get(`${s}-latency_sent_milliseconds`, 1));
  if (signal === "traffic") return each((s) => get(`${s}-network_in_bytes`, MB));
  if (signal === "processor") return each((s) => get(`${s}-cpu_usage_ratio`, 100));
  if (signal === "writing") return each((s) => average(DISKS.map((d) => get(`${s}-${d}-disk_write_bytes`, 4 * MB))));
  if (signal === "disks") return SERVERS.flatMap((s) => DISKS.map((d) => ({ part: `${s}-${d}`, name: partName(`${s}-${d}`), y: get(`${s}-${d}-disk_write_bytes`, MB) })));
  return [{ part: "all", name: "Whole system", y: get("s3_throughput_out_bytes", MB) }];
}

/** Round times for the axis. */
function ticks(from: number, to: number, width: number) {
  const M = 60000, room = Math.max(2, width / 80), step = [5, 10, 15, 30, 60, 120, 180, 240, 360].map((m) => m * M).find((s) => (to - from) / s <= room) ?? 360 * M, out = [];
  for (let t = Math.ceil(from / step) * step; t < to; t += step) out.push({ t, text: t % (24 * 60 * M) ? hour(t) : day(t) });
  return out;
}
const pathOf = (time: Float64Array, y: ArrayLike<number>, X: (t: number) => number, Y: (v: number) => number, a: number, b: number) => {
  let d = "", pen = "M";
  for (let i = a; i < b; i++) {
    if (Number.isNaN(y[i])) { pen = "M"; continue; }
    // eight silent minutes or more are a gap, also when the whole row is missing
    if (i > a && time[i] - time[i - 1] > 8 * 60000) pen = "M";
    d += `${pen}${X(time[i]).toFixed(1)} ${Y(y[i]).toFixed(1)}`; pen = "L";
  }
  return d;
};
const nearest = (time: Float64Array, t: number) => { let a = 0, b = time.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (time[m] < t) a = m; else b = m; } return t - time[a] < time[b] - t ? a : b; };

export function Readings({ pack, time, signal, from, to, problems }: { pack: Recording; time: Float64Array; signal: Exclude<Signal, "all">; from: number; to: number; problems: Problem[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const rows = useMemo(() => rowsOf(pack, signal).map((r) => ({ ...r, calm: smooth(r.y) })), [pack, signal]);
  const small = rows.length > 3, H = small ? 40 : rows.length === 1 ? 190 : 92, height = rows.length * H + 24;
  const a = nearest(time, from), b = nearest(time, to) + 1, unit = SIGNALS[signal].unit;
  const [low, high, cut] = useMemo(() => {
    const v = rows.flatMap((r) => Array.from(r.y.subarray(a, b)).filter((x) => !Number.isNaN(x))).sort((p, q) => p - q);
    if (!v.length) return [0, 1, false];
    // One short peak must not press all other lines flat, so rare peaks are cut off at the top, and the text says so.
    const top = v[v.length - 1] || 1, usual = v[Math.floor(v.length * (small ? 0.97 : 0.995))] * 1.4, cut = usual > 0 && usual < top * 0.8;
    return [Math.min(0, v[0]), cut ? usual : top, cut];
  }, [rows, a, b]);
  const X = (t: number) => ((t - from) / (to - from)) * width, Y = (row: number) => (v: number) => row * H + H - 6 - ((Math.min(v, high) - low) / (high - low)) * (H - (small ? 12 : 26));
  const shapes = useMemo(() => width ? rows.map((r, i) => ({ raw: pathOf(time, r.y, X, Y(i), a, b), calm: pathOf(time, r.calm, X, Y(i), a, b) })) : [], [rows, width, a, b, low, high]);
  const move = (e: PointerEvent) => setAt(nearest(time, from + (e.nativeEvent.offsetX / width) * (to - from)));
  const seen = at !== null && at >= a && at < b ? at : null;
  const hits = (part: string) => problems.filter((p) => (p.part === part || part === "all" || (signal === "disks" && part.startsWith(`${p.part}-`))) && p.end > from && p.start < to);
  return (
    <figure className="readings">
      <div ref={ref} className="strip" style={{ height }}>
        {width > 0 && <svg width={width} height={height} role="img" aria-label={`${SIGNALS[signal].name}, ${rows.length === 1 ? "one line" : `${rows.length} rows, one for each ${small ? "disk" : "server"}`}`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} style={{ touchAction: "pan-y" }}>
          {rows.map((r, i) => <g key={r.part}>
            {i > 0 && <line className={`row-line${small && i % 4 === 0 ? " strong" : ""}`} x1={0} x2={width} y1={i * H} y2={i * H} />}
            {hits(r.part).map((p, k) => <rect key={k} className="marker on" x={Math.max(0, X(p.start))} width={Math.max(4, Math.min(width, X(p.end)) - Math.max(0, X(p.start)))} y={i * H + 1} height={H - 2} />)}
            {shapes[i] && <><path className="pen thin" d={shapes[i].raw} /><path className="pen" d={shapes[i].calm} /></>}
            <text className="row-name" x={8} y={i * H + (small ? 14 : 18)}>{r.name}</text>
            {seen !== null && <text className="row-value" x={width - 8} y={i * H + (small ? 14 : 18)} textAnchor="end">{Number.isNaN(r.y[seen]) ? "no reading" : `${nice(r.y[seen])} ${unit}`}</text>}
          </g>)}
          {seen !== null && <line className="cross" x1={X(time[seen])} x2={X(time[seen])} y1={0} y2={height - 22} />}
          {ticks(from, to, width).map(({ t, text }) => X(t) > 20 && X(t) < width - 20 && <g key={t} className="tick"><line x1={X(t)} x2={X(t)} y1={height - 24} y2={height - 20} /><text x={X(t)} y={height - 6} textAnchor="middle">{text}</text></g>)}
        </svg>}
      </div>
      <figcaption className="hint">{seen !== null ? <strong>{day(time[seen])}, {hour(time[seen])}</strong> : <>Thin line: every minute. Thick line: average of 15 minutes.</>} All rows use the same scale, {nice(low)} to {nice(high)} {unit}.{cut && " A few higher peaks are cut off."}{problems.length > 0 && signal !== "downloads" && " Yellow: the broken part."}</figcaption>
    </figure>
  );
}

const groupOf = (name: string) => { const i = SERVERS.findIndex((s) => name.startsWith(`${s}-`)); return i + 1; };

/** Every sensor is one line of pixels: how far from its own usual value, and where nothing arrived. */
export function AllSensors({ pack, time, from, to, problems }: { pack: Recording; time: Float64Array; from: number; to: number; problems: Problem[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tip, setTip] = useState<string | null>(null);
  const order = useMemo(() => pack.info.sensors.map((name) => ({ name, group: groupOf(name) })).sort((p, q) => p.group - q.group), [pack]);
  const starts = [0, 1, 2, 3].map((g) => order.findIndex((o) => o.group === g)), H = 2;
  const image = useMemo(() => {
    const T = time.length, data = new Uint8ClampedArray(order.length * T * 4);
    order.forEach(({ name }, r) => {
      const y = sensor(pack, name), real = Array.from(y).filter((v) => !Number.isNaN(v)).sort((p, q) => p - q);
      const middle = real[real.length >> 1] ?? 0, spread = (real[Math.floor(real.length * 0.9)] ?? 0) - (real[Math.floor(real.length * 0.1)] ?? 0) || Math.abs(middle) || 1;
      for (let t = 0; t < T; t++) {
        const k = (r * T + t) * 4, far = Math.min(1, Math.abs(y[t] - middle) / spread / 2);
        const colour = Number.isNaN(y[t]) ? [200, 32, 47] : [230 - 210 * far, 241 - 201 * far, 234 - 174 * far];
        data.set([...colour, 255], k);
      }
    });
    return new ImageData(data, T, order.length);
  }, [pack, order]);
  const a = nearest(time, from), b = nearest(time, to) + 1, height = order.length * H;
  useEffect(() => {
    const c = canvas.current; if (!c || !width) return;
    const scale = devicePixelRatio || 1; c.width = width * scale; c.height = height * scale;
    const whole = document.createElement("canvas"); whole.width = image.width; whole.height = image.height; whole.getContext("2d")!.putImageData(image, 0, 0);
    const pen = c.getContext("2d")!; pen.imageSmoothingEnabled = false; pen.drawImage(whole, a, 0, b - a, image.height, 0, 0, c.width, c.height);
  }, [image, width, a, b]);
  const X = (t: number) => ((t - from) / (to - from)) * width;
  return (
    <figure className="readings">
      <div className="all-sensors"><div className="all-names">{["System", "Server 1", "Server 2", "Server 3"].map((n, i) => <span key={n} style={{ top: starts[i] * H }}>{n}</span>)}</div>
        <div ref={ref} style={{ height, position: "relative" }} onPointerLeave={() => setTip(null)} onPointerMove={(e) => { const box = e.currentTarget.getBoundingClientRect(), row = order[Math.floor((e.clientY - box.top) / H)], i = nearest(time, from + ((e.clientX - box.left) / width) * (to - from)); if (row) { const v = sensor(pack, row.name)[i]; setTip(`${row.name.replace("store", "server ").replaceAll("_", " ").replace("-", ", ")} at ${hour(time[i])}: ${Number.isNaN(v) ? "no reading" : nice(v)}`); } }}>
          <canvas ref={canvas} role="img" aria-label="All 171 sensors over time" style={{ width: "100%", height }} />
          {width > 0 && problems.map((p, i) => { const g = groupOf(`${p.part}-`), x = Math.max(0, X(p.start)); return X(p.end) > 0 && x < width && <i key={i} className="frame" style={{ left: x, width: Math.max(5, Math.min(width, X(p.end)) - x), top: starts[g] * H, height: ((starts[g + 1] ?? order.length) - starts[g]) * H }} />; })}
        </div></div>
      <figcaption className="hint">{tip ?? `${day(from)}, ${hour(from)} to ${hour(to)}. Point at a line to see its name and value.`}{problems.length > 0 && !tip && " Black frame: the server with the broken part."}</figcaption>
    </figure>
  );
}

/** What the network thinks about every part at every minute. */
export function ScoreMap({ pack, time, scores, truth, selected }: { pack: Recording; time: Float64Array; scores: Float32Array; truth: Real[]; selected?: Problem }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tip, setTip] = useState<string | null>(null);
  const T = time.length, H = 17, height = ROWS.length * H, from = time[0], to = time[T - 1] + 60000, { limit } = pack.info;
  const X = (t: number) => ((t - from) / (to - from)) * width;
  useEffect(() => {
    const c = canvas.current; if (!c || !width) return;
    const scale = devicePixelRatio || 1; c.width = width * scale; c.height = height * scale;
    const pen = c.getContext("2d")!; const wide = c.width, tall = c.height / ROWS.length;
    // One pixel can hold several minutes. The highest score wins, so a short alarm stays visible.
    ROWS.forEach((part, r) => {
      const at = PARTS.indexOf(part) * T, top = new Float32Array(wide).fill(-Infinity);
      for (let t = 0; t < T; t++) { const place = (at: number) => ((at - from) / (to - from)) * wide, x0 = Math.floor(place(time[t])), x1 = Math.max(x0, Math.ceil(place(Math.min(time[t + 1] ?? to, time[t] + 8 * 60000))) - 1); for (let x = x0; x <= x1 && x < top.length; x++) top[x] = Math.max(top[x], scores[at + t] / limit); }
      top.forEach((v, x) => { if (v <= 0) return; pen.fillStyle = v > 1 ? "#ffe14a" : `rgba(143, 190, 232, ${0.12 + 0.75 * v})`; pen.fillRect(x, Math.round(r * tall) + 1, 1, Math.round(tall) - 2); });
    });
  }, [scores, width]);
  return (
    <figure className="map">
      <div className="map-body"><div className="map-names" aria-hidden="true">{ROWS.map((p) => <span key={p} className={p.includes("-") ? "" : "head"} style={{ height: H }}>{p.includes("-") ? partName(p).split(", ")[1] : partName(p)}</span>)}</div>
        <div ref={ref} className="map-plot" style={{ height: height + 22 }} onPointerLeave={() => setTip(null)} onPointerMove={(e) => { const box = e.currentTarget.getBoundingClientRect(), part = ROWS[Math.floor((e.clientY - box.top) / H)]; if (!part) return setTip(null); const i = nearest(time, from + ((e.clientX - box.left) / width) * (to - from)); setTip(`${partName(part)}, ${hour(time[i])}: ${Math.max(0, Math.round((scores[PARTS.indexOf(part) * T + i] / limit) * 100))}% of the alarm limit`); }}>
          <canvas ref={canvas} role="img" aria-label="Score of every part over time" style={{ width: "100%", height }} />
          {width > 0 && <svg width={width} height={height + 22} aria-hidden="true">
            {[5, 10].map((r) => <line key={r} className="map-line" x1={0} x2={width} y1={r * H} y2={r * H} />)}
            {selected && <rect className="map-now" x={X(selected.start)} width={Math.max(3, X(selected.end) - X(selected.start))} y={0} height={height} />}
            {truth.map((t, i) => <rect key={i} className="map-real" x={X(t.start) - 2} width={Math.max(5, X(t.end) - X(t.start) + 4)} y={ROWS.indexOf(t.part) * H - 1} height={H + 2} rx={2} />)}
            {ticks(from, to, width).map(({ t, text }) => X(t) > 20 && X(t) < width - 20 && <text key={t} x={X(t)} y={height + 17} textAnchor="middle">{text}</text>)}
          </svg>}
        </div></div>
      <figcaption>{tip ?? <><span><i className="k-alarm" />Alarm</span><span><i className="k-some" />A little suspicious</span>{truth.length > 0 && <span><i className="k-real" />Really broken</span>}</>}</figcaption>
    </figure>
  );
}

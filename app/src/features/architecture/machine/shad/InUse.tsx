/** Scene 1: a recording runs through the finished network, minute by minute. */
import { Icon } from "../../../../ui/Icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { loadJson } from "../../../../data/packs";
import { useLoad } from "../../../../data";
import { FEATURES, GAPS, KERNELS, REACH, TOP } from "../../../../engine/reader";
import { PARTS, ROWS, partName, type Sample } from "../../../../engine/storage";
import { Answer, Blocks, Judge, Views } from "./Details";
import { FILTER_COLOURS, HOT, INK, LINES, MARKER, PAPER, PEN, SOFT, VIEW_COLOURS, blue, both, box, css, drops, heat, high, picture, pipe, ribbon, word, type Pipe } from "../paint";
import { Player, Plus, Stage, still, type Station } from "../Stage";
import { KINDS, readings, think, type Thought } from "./think";

/** How the eight recordings are called in the tray. */
const NAMES = [["1774292005", "Slow network"], ["1774587691", "One server cut off"], ["1773767785", "Four disks stop"], ["1774936591", "A program stops"], ["1774026232", "Two servers cut off"], ["1774844998", "Two programs, one missed"], ["1775270764", "A failure we missed"], ["1773343565", "A normal day"]] as const;
const TRAY: Record<string, string> = Object.fromEntries(NAMES), FIRST_TO_LAST = NAMES.map(([id]) => id);
const SHOWN = 180; // minutes in the window of the reader. More than one score can look back
const SPEEDS = [["Slow", 3], ["Normal", 14], ["Fast", 60]] as const;
const TOPS = ROWS.map((_, i) => 78 + Math.floor(i / 5) * 186 + (i % 5 ? 12 + (i % 5) * 32 : 0)), TALL = ROWS.map((_, i) => (i % 5 ? 26 : 38)), MIDS = TOPS.map((y, i) => y + TALL[i] / 2);
const ORDER = ROWS.map((r) => PARTS.indexOf(r)), STRIP = { x: 238, w: 100 }, VIEWS = 362, CARD = { x: 478, w: 352, y: 72, h: 494 }, MAP = { x: 602, w: 176, h: 46 }, MAPS = [96, 172, 256, 340, 424], ENDS = [500, 532], SMALL = { y: 584, h: 48 }, GRID = { x: 900, w: 128 };
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

export function InUse({ first = "1774292005" }: { first?: string }) {
  const [id, setId] = useState<string>(FIRST_TO_LAST.some((k) => k === first) ? first : "1774292005"), samples = useLoad(() => loadJson<Sample[]>("storage/index"), []), { value, error, busy } = useLoad(() => think(id).then((thought) => ({ id, thought })), [id]);
  const ready = value?.id === id && !busy ? value.thought : null;
  return (
    <div className="scene">
      <div className="tray" role="group" aria-label="Choose a recording">
        <h3>Recordings</h3>
        <ul>{FIRST_TO_LAST.flatMap((one) => samples.value?.find((s) => s.id === one) ?? []).map((s) => <li key={s.id}><button type="button" aria-pressed={s.id === id} onClick={() => setId(s.id)}>
          <span>{TRAY[s.id] ?? s.name}</span><svg viewBox="0 0 60 16" preserveAspectRatio="none" aria-hidden="true"><path d={`M${s.line.map((v, k) => `${k} ${(15 - v * 14).toFixed(1)}`).join("L")}`} /></svg></button></li>)}</ul>
      </div>
      {value ? <Running key={value.id} thought={value.thought} waiting={!ready} /> : <p className={error ? "warn" : "scene-wait"}>{error ?? "The network reads the recording…"}</p>}
      {value && error && <p className="warn">{error}</p>}
    </div>
  );
}

function Running({ thought: k, waiting }: { thought: Thought; waiting: boolean }) {
  const { T, parts, limit, truth } = k;
  const suspect = useMemo(() => parts.reduce((a, p, i) => (p.alarm[T - 1] > parts[a].alarm[T - 1] ? i : a), 0), [k]);
  const begin = Math.max(REACH, (truth[0]?.from ?? 300) - 60);
  const now = useRef(begin), [t, setT] = useState(begin), [playing, setPlaying] = useState(() => !still()), [speed, setSpeed] = useState(1), [open, setOpen] = useState<string | null>(null), [part, setPart] = useState(suspect), [real, setReal] = useState(true);
  const [tab, setTab] = useState(0), shown = parts[part], place = useRef<HTMLDivElement>(null), [seen, setSeen] = useState(true);
  useEffect(() => { const watch = new IntersectionObserver(([e]) => setSeen(e.isIntersecting)); watch.observe(place.current!); return () => watch.disconnect(); }, []);
  const go = (to: number) => { now.current = Math.max(0, Math.min(T - 1, to)); setT(Math.floor(now.current)); };
  const running = playing && seen && !waiting;
  useEffect(() => {
    if (!running) return;
    let before = performance.now(), id = requestAnimationFrame(function next(at) {
      now.current = Math.min(T - 1, now.current + (Math.max(0, Math.min(100, at - before)) / 1000) * SPEEDS[speed][1]); before = at;
      setT(Math.floor(now.current));
      if (now.current >= T - 1) setPlaying(false); else id = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(id);
  }, [running, speed]);

  // pictures that do not change while time runs
  const strips = useMemo(() => {
    const lines = parts.map((p) => readings(k.pack, p.name, p.server ? "cpu_usage_ratio" : "disk_io_time_seconds"));
    const top = [true, false].map((server) => Math.max(...lines.filter((_, i) => parts[i].server === server).map((l) => high(Array.from(l, (v) => v || 0)))));
    return lines.map((l, i) => l.map((v) => v / top[parts[i].server ? 0 : 1]));
  }, [k]);
  const heats = useMemo(() => parts.map((p) => picture(p.score.map((v) => v / limit / 1.35), 1, T, heat)), [k]);
  const maps = useMemo(() => [picture(shown.input.map((v) => v / 4), shown.channels, T, both), ...shown.maps.map((m) => { const top = high(m); return picture(m.map((v) => v / top), FEATURES, T, blue); })], [k, part]);

  const paint = (g: CanvasRenderingContext2D, seconds: number) => {
    const at = Math.floor(now.current), beat = running ? seconds * 0.45 : 0.3, moving = running;
    const inX = CARD.x, outX = CARD.x + CARD.w;
    ORDER.forEach((p, row) => {
      const y = TOPS[row], h = TALL[row], mid = MIDS[row], me = parts[p], on = p === part, x0 = STRIP.x, bad = me.score[at] > limit, same = me.server === shown.server;
      if (on) box(g, 158, y - 3, VIEWS + 22 - 158, h + 6, 6, "#fff8d1", MARKER, 1.5);
      box(g, x0, y, STRIP.w, h, 3, PAPER);
      g.strokeStyle = LINES; g.lineWidth = 1; g.beginPath(); for (let i = 1; i < 6; i++) { const x = x0 + STRIP.w - ((at % 20) + i * 20 - 20) * (STRIP.w / 100); if (x > x0) { g.moveTo(x, y); g.lineTo(x, y + h); } } g.stroke();
      g.beginPath(); let pen = false;
      for (let i = 0; i <= 100; i++) { const v = strips[p][at - 100 + i]; if (v === undefined || Number.isNaN(v)) { pen = false; continue; } const x = x0 + i * (STRIP.w / 100), yy = y + h - 3 - Math.min(1, v) * (h - 6); pen ? g.lineTo(x, yy) : g.moveTo(x, yy); pen = true; }
      g.strokeStyle = bad ? HOT : PEN; g.lineWidth = 1.3; g.stroke();
      if (Number.isNaN(strips[p][at])) word(g, "silent", x0 + STRIP.w - 5, mid + 4, { size: 11.5, colour: HOT, align: "right", weight: 650 });
      // the three views
      for (let v = 0; v < 3; v++) { const strong = Math.min(1, me.views[v * T + at] / 2.5); g.globalAlpha = 0.18 + 0.82 * strong; box(g, VIEWS, y + (v * h) / 3, 14, h / 3 - 1, 1.5, VIEW_COLOURS[v]); g.globalAlpha = 1; }
      pipe(g, [x0 + STRIP.w, mid, VIEWS, mid], 2, bad ? HOT : "#a9bccb");
      // into the reader
      const index = me.server ? p : p - 3, to = same ? MAPS[0] + 4 + (index + 0.5) * ((MAP.h - 8) / (me.server ? 3 : 12)) : SMALL.y + 6 + (index + 0.5) * ((SMALL.h - 12) / (me.server ? 3 : 12)), into: Pipe = [VIEWS + 14, mid, inX, to];
      ribbon(g, into, h * 0.9, on ? 9 : 3, on ? css([29, 87, 196], 0.24) : css([90, 120, 150], 0.1));
      if (on) for (let v = 0; v < 3; v++) { const s = me.views[v * T + at]; pipe(g, [VIEWS + 14, y + ((v + 0.5) * h) / 3, inX, to - 3 + v * 3], 0.8 + Math.min(4, s * 1.4), VIEW_COLOURS[v]); }
      if (moving) drops(g, into, beat + row * 0.13, bad ? HOT : on ? PEN : "#7f9ab2", on ? 2.8 : 1.6, on ? 4 : 2);
      // out of the reader
      const from = same ? ENDS[1] + 14 : SMALL.y + SMALL.h / 2, out: Pipe = [outX, from, GRID.x - 4, mid], level = Math.max(0, me.score[at] / limit);
      pipe(g, out, on ? 3 + Math.min(7, level * 5) : 1 + Math.min(6, level * 5), bad ? css([200, 32, 47], 0.75) : on ? css([29, 87, 196], 0.5) : css([90, 120, 150], 0.22));
      if (moving && (on || level > 0.6)) drops(g, out, beat + row * 0.09, bad ? HOT : PEN, 2.6, 3);
      // the grid of scores
      const w = GRID.w, xx = GRID.x + (at / (T - 1)) * w;
      box(g, GRID.x, y, w, h, 2, "#f3f6f7");
      g.imageSmoothingEnabled = false; g.drawImage(heats[p], 0, 0, at + 1, 1, GRID.x, y, xx - GRID.x, h); g.imageSmoothingEnabled = true;
      if (on) box(g, GRID.x - 1.5, y - 1.5, w + 3, h + 3, 3, undefined, INK, 1.5);
    });
    if (real) for (const f of truth) { const row = ORDER.indexOf(f.part), x = GRID.x + (f.from / (T - 1)) * GRID.w, w = Math.max(3, ((f.to - f.from) / (T - 1)) * GRID.w); if (at >= f.from) { g.setLineDash([3, 2]); box(g, x - 2, TOPS[row] - 4, w + 4, TALL[row] + 8, 3, undefined, INK, 1.6); g.setLineDash([]); } }
    const px = GRID.x + (at / (T - 1)) * GRID.w; g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(px, 72); g.lineTo(px, TOPS[14] + 32); g.stroke();

    // the open reader. The sheets behind it: the same reader for every part of its kind
    for (let s = 2; s >= 0; s--) box(g, CARD.x + s * 5, CARD.y - s * 5, CARD.w - 10, CARD.h, 8, "#fff", s ? "#c9d5dd" : "#8fa5b7", 1.2);
    const from = at - SHOWN + 1, right = MAP.x + MAP.w, by = MAP.w / SHOWN;
    MAPS.forEach((y, m) => {
      box(g, MAP.x, y, MAP.w, MAP.h, 2, "#f3f6f7");
      const s = Math.max(0, from), n = at - s + 1; g.imageSmoothingEnabled = false; g.drawImage(maps[m], s, 0, n, maps[m].height, right - n * by, y, n * by, MAP.h); g.imageSmoothingEnabled = true;
      box(g, MAP.x, y, MAP.w, MAP.h, 2, undefined, "#8fa5b7", 1);
      if (m === 0) { const next = MAPS[1]; g.beginPath(); g.moveTo(right - 2, y + MAP.h); g.lineTo(right + 1, y + MAP.h); g.lineTo(right + 1, next); g.lineTo(right - 2, next); g.fillStyle = css([20, 40, 60], 0.5); g.fill(); }
      else if (m < 4) [...KERNELS].reverse().forEach((K, i) => { const back = (K - 1) * GAPS[m - 1] * by, c = FILTER_COLOURS[2 - i], y1 = y + MAP.h, y2 = MAPS[m + 1];
        g.beginPath(); g.moveTo(right - back, y1 + 2); g.lineTo(right, y1 + 2); g.lineTo(right, y2 - 1); g.lineTo(right - 3, y2 - 1); g.closePath(); g.globalAlpha = 0.2; g.fillStyle = c; g.fill(); g.globalAlpha = 1; g.strokeStyle = c; g.lineWidth = 1.1; g.stroke();
        g.fillStyle = c; for (let q = 0; q < K; q++) g.fillRect(right - q * GAPS[m - 1] * by - 1.2, y1 + 1 + (2 - i) * 2.4, 1.6, 2.2);
        if (moving) { const f = (beat * 1.6 + m * 0.2) % 1; g.beginPath(); g.arc(right - back + (back - 2) * f, y1 + 2 + (y2 - y1 - 3) * f, 2, 0, 7); g.fill(); } });
      g.fillStyle = MARKER; g.fillRect(right - 1.5, y, 3, MAP.h); g.strokeStyle = INK; g.lineWidth = 0.7; g.strokeRect(right - 1.5, y, 3, MAP.h);
      // the shortcut around each block
      if (m > 0 && m < 4) { const x = right + 4, y1 = y + MAP.h - 5, y2 = MAPS[m + 1] + 5; g.beginPath(); g.moveTo(x, y1); g.bezierCurveTo(x + 15, y1, x + 15, y2, x, y2); g.strokeStyle = SOFT; g.lineWidth = 1.4; g.stroke(); if (moving) { const f = (beat + m * 0.3) % 1; g.beginPath(); g.arc(x + 11 * Math.sin(Math.PI * f), y1 + (y2 - y1) * f, 2.2, 0, 7); g.fillStyle = PEN; g.fill(); } }
      word(g, m === 0 ? "All sensors" : m === 1 ? "Start" : `Block ${m - 1}`, CARD.x + 12, y + 20, { size: 13, weight: 700 });
      word(g, m === 0 ? `${shown.channels} rows` : m === 1 ? `${FEATURES} features` : `up to ${(KERNELS[2] - 1) * GAPS[m - 2]} min back`, CARD.x + 12, y + 36, { size: 11.5, colour: SOFT });
    });
    ([[shown.gate, "Gate", "0 to 1", PEN, 1], [shown.judge, "Suspicion", "", HOT, Math.max(limit * 1.5, high(shown.judge))]] as const).forEach(([line, name, note, colour, top], i) => {
      const y = ENDS[i], h = 26; box(g, MAP.x, y, MAP.w, h, 2, PAPER); g.beginPath();
      for (let q = 0; q < SHOWN; q++) { const v = line[from + q]; if (v === undefined) continue; const x = MAP.x + (q + 0.5) * by, yy = y + h - 2 - Math.max(0, Math.min(1, v / top)) * (h - 4); q && line[from + q - 1] !== undefined ? g.lineTo(x, yy) : g.moveTo(x, yy); }
      g.strokeStyle = colour; g.lineWidth = 1.4; g.stroke(); word(g, name, CARD.x + 12, y + 17, { size: 13, weight: 700 }); if (note) word(g, note, MAP.x - 6, y + 17, { size: 11, colour: SOFT, align: "right" });
    });
    word(g, "×", right + 21, ENDS[1] + 20, { size: 17, weight: 700, align: "center" });
    // the other reader stays closed
    box(g, CARD.x + 5, SMALL.y - 4, CARD.w - 10, SMALL.h, 8, "#fff", "#c9d5dd"); box(g, CARD.x, SMALL.y, CARD.w - 10, SMALL.h, 8, "#fff", "#8fa5b7", 1.2);
    word(g, shown.server ? "Disk reader" : "Server reader", CARD.x + 14, SMALL.y + 21, { size: 13, weight: 700 });
    word(g, `Same design, own weights. Used for ${shown.server ? parts.length - 3 : 3} ${shown.server ? "disks" : "servers"}.`, CARD.x + 14, SMALL.y + 38, { size: 11.5, colour: SOFT });
  };

  const highest = parts.reduce((a, p, i) => (p.alarm[t] > parts[a].alarm[t] ? i : a), 0), level = parts[highest].alarm[t], on = k.alarm >= 0 && t >= k.alarm, problems = k.pack.info.problems, loud = parts.flatMap((p, i) => (p.alarm[t] > limit ? [i] : [])), at = clock(k.time[t]);
  // blame each problem of the report once, and only when the live alarm has already named its part
  const named = problems.filter((p) => loud.includes(PARTS.indexOf(p.part))), missed = truth.filter((f) => !f.found && t >= f.to);
  const stations: Station[] = [
    { id: "parts", name: "Readings", sub: "processor and disk", x: 160, w: 150 }, { id: "views", name: "3 views", x: 346, w: 120, more: "Open the three views" },
    { id: "reader", name: shown.server ? "Server reader" : "Disk reader", x: CARD.x, w: 330 },
    { id: "scores", name: "Scores", sub: "15 parts, every minute", x: GRID.x, w: 150 }, { id: "answer", name: "Answer", x: 1050, w: 150, more: "Open how the alarm decides" }];
  const props = { thought: k, part: shown, t };
  const say = on ? `${loud.length > 1 ? `${loud.length} parts are` : `${partName(PARTS[highest])} is`} over the limit.` : t > (truth[0]?.from ?? T) && level > limit * 0.4 ? "Something changes, but it is not enough for an alarm yet." : missed.length ? "The failure is over, and no alarm came. We missed it." : "All parts look like their twins.";
  return (
    <div className="scene-main" ref={place} aria-busy={waiting}>
      <Stage label={`The way of a recording through the network, at ${at}. ${say}`} paint={paint} moving={running} stations={stations} open={open} onOpen={setOpen}
        detail={open === "views" ? <Views {...props} /> : open === "answer" ? <Answer {...props} /> : open === "judge" ? <Judge {...props} /> : <Blocks {...props} tab={tab} onTab={setTab} />}>
        {ORDER.map((p, row) => <button key={p} type="button" className={row % 5 ? "row-name disk" : "row-name"} aria-pressed={p === part} aria-label={`Follow ${partName(PARTS[p])}`} title="Follow this one" style={{ top: TOPS[row] - 2, height: TALL[row] + 4 }} onClick={() => setPart(p)}>{row % 5 ? `Disk ${row % 5}` : `Server ${row / 5 + 1}`}</button>)}
        {MAPS.slice(1).map((y, i) => <button key={y} type="button" className="plus on-map" style={{ left: MAP.x + MAP.w + 9, top: y + 11 }} aria-label={i ? `Open block ${i}` : "Open the start"} title={i ? `Open block ${i}` : "Open the start"} onClick={() => { setTab(i); setOpen("reader"); }}><Plus /></button>)}
        <button type="button" className="plus on-map" style={{ left: MAP.x + MAP.w + 9, top: ENDS[0] + 1 }} aria-label="Open the score" title="Open the score" onClick={() => setOpen("judge")}><Plus /></button>
        <div className="answers">
          <div className={on ? "meter hot" : "meter"}><span>Alarm level</span><i><b style={{ height: `${Math.min(100, (Math.max(0, level) / limit / 1.6) * 100)}%` }} /><em style={{ bottom: `${100 / 1.6}%` }}>limit</em></i></div>
          <dl><div className={on ? "yes" : ""}><dt>When?</dt><dd>{on ? `Alarm at ${clock(k.time[k.alarm])}` : "No alarm"}</dd></div>
            <div className={on ? "yes" : ""}><dt>Where?</dt><dd>{on ? (loud.length > 1 ? loud.map((p) => partName(PARTS[p])).slice(0, 4).join("; ") : partName(PARTS[highest])) : "Nothing to blame"}</dd></div>
            <div className={named.length ? "yes" : ""}><dt>What?</dt><dd>{named.length ? [...new Set(named.map((p) => KINDS[p.kind]))].join(", ") : on ? "Not clear yet" : "Nothing"}</dd></div></dl>
          {missed.length > 0 && <p className="miss">Missed: {partName(PARTS[missed[0].part])}, {KINDS[missed[0].kind].toLowerCase()}</p>}
        </div>
      </Stage>
      <p className="scene-say" ><strong>{at}</strong> {say}</p>
      <Player playing={playing} onPlay={() => { if (!playing && t >= T - 1) go(begin); setPlaying(!playing); }} onStep={(d) => { setPlaying(false); go(t + d); }}>
        <label className="player-time"><span className="sr">Minute</span><input type="range" min={0} max={T - 1} value={t} aria-valuetext={at} onChange={(e) => go(+e.target.value)} />
          {k.alarm >= 0 && <i className="player-alarm" style={{ left: `${(k.alarm / (T - 1)) * 100}%` }} title="First alarm" />}</label>
        <span className="player-speed" role="group" aria-label="Speed">{SPEEDS.map(([name], i) => <button key={name} type="button" aria-pressed={i === speed} onClick={() => setSpeed(i)}>{name}</button>)}</span>
        <label className="check"><input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} />Show the true failure</label>
      </Player>
      <details className="key"><summary><Icon name="help" />How to read it</summary><div><ul className="legend"><li><i style={{ background: VIEW_COLOURS[0] }} />against its twins</li><li><i style={{ background: VIEW_COLOURS[1] }} />against its own past</li><li><i style={{ background: VIEW_COLOURS[2] }} />missing readings</li><li><i className="legend-heat" />calm to suspicious</li><li><i className="legend-now" />this minute</li></ul><small>Choose a row to follow another server or disk. An alarm needs the average of the {TOP} highest minutes. The network answers when and where. Fixed rules say what kind of failure it is.</small></div></details>
    </div>
  );
}

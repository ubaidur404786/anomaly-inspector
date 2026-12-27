/** Scene 1: five seconds of heartbeat at a time run through the finished SEA-Net. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLoad } from "../../../../data";
import type { Table } from "../../../../data/source";
import { FEATURES, GAPS, LENGTH, REACH, SECONDS, places } from "../../../../engine/seanet";
import { Icon } from "../../../../ui/Icons";
import { FILTER_COLOURS, HOT, INK, LINES, MARKER, PAPER, PEN, SOFT, blue, both, box, css, drops, heat, high, picture, pipe, word, type Pipe } from "../paint";
import { Player, Plus, Stage, still, type Station } from "../Stage";
import { Blocks, Cut, Judge, Pick } from "./Details";
import { VERDICTS, meet, nextOf, seconds, type Person, type Verdict } from "./think";

const PEOPLE = [["patient_good", "Works for this person", 4], ["patient_bad", "Fails for this person", 0]] as const;
export const PHASES = [["Cut", "Five seconds, brought to the same size."], ["Look", "Four blocks look for shapes, wider each time."], ["Judge", "Every moment gets its own score."], ["Pick", "Only the highest tenth counts."], ["Answer", "Is their average over the limit?"]] as const;
const SPEEDS = [["Slow", 0.3], ["Normal", 0.6], ["Fast", 2.4]] as const;
/** All rows of the network share one axis: the same five seconds. */
const X = 330, W = 480, RIGHT = X + W, SIGNAL = { y: 134, h: 72 }, MAPS = [228, 286, 344, 402, 460], H = 34, LINES2 = [512, 542], ROW = 26, SCORE = { y: 580, h: 58 }, STRIP = { x: 160, y: 58, w: 1030, h: 22 }, BARS = { x: 880, y: 430, w: 138, h: 190 };
const px = (t: number) => X + ((t + 0.5) / LENGTH) * W, clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function InUse({ people, first }: { people: Table; first?: string }) {
  const [name, setName] = useState<string>((PEOPLE.find((p) => p[0] === first) ?? PEOPLE[0])[0]), { value, error, busy } = useLoad(() => meet(name).then((person) => ({ name, person })), [name]);
  const [wanted, setWanted] = useState<{ k: number; n: number } | null>(null), at = useRef(0), ready = value?.name === name && !busy;
  const count = (v: Verdict) => (ready ? value.person.verdicts.filter((x) => x === v).length : 0);
  return (
    <div className="scene">
      <div className="tray" role="group" aria-label="Choose a person">
        <h3>New persons</h3>
        <ul>{PEOPLE.map(([id, text]) => <li key={id}><button type="button" aria-pressed={id === name} onClick={() => { setName(id); setWanted(null); }}><span>{text}</span></button></li>)}</ul>
        <h3>Jump to</h3>
        <ul>{(Object.keys(VERDICTS) as Verdict[]).map((v) => <li key={v}><button type="button" className={`jump ${v}`} disabled={!count(v)} onClick={() => setWanted((w) => ({ k: nextOf(value!.person.verdicts, v, at.current), n: (w?.n ?? 0) + 1 }))}><span>{VERDICTS[v]}</span><b>{ready ? count(v) : "…"}</b></button></li>)}</ul>
      </div>
      {value ? <Running key={value.name} person={value.person} first={PEOPLE.find((p) => p[0] === value.name)![2]} wanted={wanted} at={at} waiting={!ready} table={people} /> : <p className={error ? "warn" : "scene-wait"}>{error ?? "Loading the network…"}</p>}
      {value && error && <p className="warn">{error}</p>}
    </div>
  );
}

function Running({ person: p, first, wanted, at, waiting, table }: { person: Person; first: number; wanted: { k: number; n: number } | null; at: React.RefObject<number>; waiting: boolean; table: Table }) {
  const [k, setK] = useState(first), piece = useMemo(() => p.piece(k), [p, k]), END = PHASES.length;
  const now = useRef(still() ? END - 0.01 : 0), [phase, setPhase] = useState(Math.floor(now.current)), [playing, setPlaying] = useState(() => !still()), [speed, setSpeed] = useState(1), [open, setOpen] = useState<string | null>(null), [tab, setTab] = useState(0), [real, setReal] = useState(true), [chosen, setChosen] = useState<number | null>(null), [seen, setSeen] = useState(true), place = useRef<HTMLDivElement>(null);
  const m = chosen ?? piece.top[0];
  at.current = k;
  useEffect(() => { const watch = new IntersectionObserver(([e]) => setSeen(e.isIntersecting)); watch.observe(place.current!); return () => watch.disconnect(); }, []);
  const go = (to: number, step = playing ? 0 : END - 0.01) => { setK(Math.max(0, Math.min(p.count - 1, to))); setChosen(null); now.current = step; setPhase(Math.floor(step)); };
  useEffect(() => { if (wanted && wanted.k >= 0) { setPlaying(false); go(wanted.k, END - 0.01); } }, [wanted?.n]);
  const running = playing && seen && !waiting && !open;
  useEffect(() => {
    if (!running) return;
    let before = performance.now(), id = requestAnimationFrame(function next(time) {
      now.current += (Math.max(0, Math.min(100, time - before)) / 1000) * SPEEDS[speed][1]; before = time;
      if (now.current >= END) { if (k >= p.count - 1) { now.current = END - 0.01; setPlaying(false); } else { now.current = 0; setK(k + 1); setChosen(null); setPhase(0); } return; }
      setPhase(Math.floor(now.current)); id = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(id);
  }, [running, speed, k]);

  // pictures that do not change while the piece runs
  const strip = useMemo(() => picture(Array.from(p.scores, (s) => 0.5 + (s - p.limit) / 22), 1, p.count, heat), [p]);
  const maps = useMemo(() => piece.maps.map((map, i) => { const top = high(map); return picture(map.map((v) => v / top), FEATURES, LENGTH, i ? blue : both); }), [piece]);
  const groups = useMemo(() => places(piece.top), [piece]), hit = piece.score > p.limit;

  const paint = (g: CanvasRenderingContext2D, time: number) => {
    const f = now.current, beat = running ? time * 0.5 : 0.3, done = (from: number, length = 1) => Math.max(0, Math.min(1, (f - from) / length));
    // the whole recording
    const cell = STRIP.w / p.count, sx = STRIP.x + k * cell;
    g.imageSmoothingEnabled = false; g.drawImage(strip, STRIP.x, STRIP.y, STRIP.w, STRIP.h); g.imageSmoothingEnabled = true;
    box(g, STRIP.x, STRIP.y, STRIP.w, STRIP.h, 2, undefined, "#8fa5b7", 1);
    if (real) { g.fillStyle = INK; p.verdicts.forEach((v, i) => { if (v === "found" || v === "missed") g.fillRect(STRIP.x + i * cell, STRIP.y + STRIP.h + 3, Math.max(1, cell - 0.6), 3); }); }
    // the piece is taken out
    const pull = done(0, 0.6);
    g.beginPath(); g.moveTo(sx, STRIP.y + STRIP.h); g.lineTo(sx + cell, STRIP.y + STRIP.h); g.lineTo(sx + cell + (RIGHT - sx - cell) * pull, STRIP.y + STRIP.h + (SIGNAL.y - STRIP.y - STRIP.h) * pull); g.lineTo(sx + (X - sx) * pull, STRIP.y + STRIP.h + (SIGNAL.y - STRIP.y - STRIP.h) * pull); g.closePath(); g.fillStyle = css([255, 225, 74], 0.35); g.fill();
    box(g, sx - 2, STRIP.y - 4, cell + 4, STRIP.h + 8, 2, undefined, INK, 1.8);
    // the network, and behind it what the chosen moment can see
    box(g, 312, 214, 552, 430, 8, "#fff", "#8fa5b7", 1.2);
    // the signal. It starts in its own height and is brought to the usual one
    box(g, X, SIGNAL.y, W, SIGNAL.h, 3, PAPER);
    g.strokeStyle = LINES; g.lineWidth = 1; g.beginPath(); for (let s = 1; s < SECONDS; s++) { const x = X + (s / SECONDS) * W; g.moveTo(x, SIGNAL.y); g.lineTo(x, SIGNAL.y + SIGNAL.h); } g.stroke();
    if (f >= 4) for (const [a, b] of groups) { g.fillStyle = hit ? css([200, 32, 47], 0.2) : css([120, 140, 158], 0.25); g.fillRect(px(a) - 2, SIGNAL.y, px(b) - px(a) + 4, SIGNAL.h); }
    const low = Math.max(-3, Math.min(...piece.input)), top = Math.min(9, Math.max(...piece.input)), size = 0.45 + 0.55 * done(0.4, 0.5), sy = (v: number) => SIGNAL.y + SIGNAL.h / 2 - (((Math.max(low, Math.min(top, v)) - low) / (top - low || 1)) - 0.5) * (SIGNAL.h - 10) * size;
    g.beginPath(); for (let t = 0, end = LENGTH * done(0, 0.5); t < end; t++) t ? g.lineTo(px(t), sy(piece.input[t])) : g.moveTo(px(t), sy(piece.input[t])); g.strokeStyle = PEN; g.lineWidth = 1.5; g.lineJoin = "round"; g.stroke();
    if (real && f >= 4) for (const s of piece.strange) { const x = X + (s / SECONDS) * W; g.setLineDash([3, 2]); box(g, x - 15, SIGNAL.y + 3, 30, SIGNAL.h - 6, 4, undefined, INK, 1.6); g.setLineDash([]); }
    // the layers, one after another
    const deep = f >= 2 ? 6 : done(1, 0.95) * 6; // how many rows are ready
    MAPS.forEach((y, i) => {
      const ready = Math.max(0, Math.min(1, deep - i)), wide = W * ready;
      box(g, X, y, W, H, 2, "#f3f6f7");
      if (ready > 0) { g.imageSmoothingEnabled = false; g.drawImage(maps[i], 0, 0, LENGTH * ready, FEATURES, X, y, wide, H); g.imageSmoothingEnabled = true; if (ready < 1) { g.fillStyle = MARKER; g.fillRect(X + wide - 2, y - 2, 4, H + 4); } }
      box(g, X, y, W, H, 2, undefined, "#8fa5b7", 1);
      word(g, i ? `Block ${i}` : "Start", 160, y + 15, { size: 13, weight: 700 }); word(g, i ? `gap ${GAPS[i - 1]}, sees ${((SIGHT[i] * 2 + 1) / (LENGTH / SECONDS)).toFixed(1)} s` : `${FEATURES} features`, 160, y + 30, { size: 11.5, colour: SOFT });
    });
    // the cone of the chosen moment: from one point in block 4 to a wide part of the signal
    if (f >= 1) {
      const levels = [...MAPS].reverse(), edge = (r: number, side: number) => Math.max(X, Math.min(RIGHT, px(m + side * r)));
      g.save(); g.globalAlpha = Math.min(1, deep / 5);
      const outline = (side: number) => { const pts: [number, number][] = [[edge(0, side), levels[0] + H]]; levels.forEach((y, i) => { pts.push([edge(REACH[i], side), y]); pts.push([edge(REACH[i + 1], side), i < 4 ? levels[i + 1] + H : SIGNAL.y + SIGNAL.h]); }); return pts; };
      const a = outline(-1), b = outline(1).reverse(); g.beginPath(); [...a, ...b].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = css([255, 225, 74], 0.2); g.fill(); g.strokeStyle = "#a07c00"; g.lineWidth = 1.2; g.stroke(); g.restore();
      // the three filters, to both sides
      levels.slice(0, 4).forEach((y, i) => { const gap = GAPS[3 - i], from = levels[i + 1] + H; [11, 5, 2].forEach((half, q) => { for (const side of [-1, 1]) { const x = edge(half * gap, side); g.strokeStyle = FILTER_COLOURS[2 - q]; g.lineWidth = 1.3; g.beginPath(); g.moveTo(px(m), y); g.lineTo(x, from); g.stroke(); if (running && f < 2.2) { const s = (beat * 2 + q * 0.2 + i * 0.1) % 1; g.fillStyle = FILTER_COLOURS[2 - q]; g.beginPath(); g.arc(x + (px(m) - x) * s, from + (y - from) * s, 2, 0, 7); g.fill(); } } }); });
    }
    // the shortcut around each block
    MAPS.slice(0, 4).forEach((y, i) => { const x = RIGHT + 3, y1 = y + H - 6, y2 = MAPS[i + 1] + 6; g.beginPath(); g.moveTo(x, y1); g.bezierCurveTo(x + 13, y1, x + 13, y2, x, y2); g.strokeStyle = SOFT; g.lineWidth = 1.4; g.stroke(); if (running) { const s = (beat + i * 0.3) % 1; g.beginPath(); g.arc(x + 9.5 * Math.sin(Math.PI * s), y1 + (y2 - y1) * s, 2.1, 0, 7); g.fillStyle = PEN; g.fill(); } });
    // gate x suspicion = score
    const judged = LENGTH * done(2, 0.9), far = Math.max(high(piece.judge), 1);
    ([[piece.gate, "Gate", "0 to 1", PEN, 0, 1], [piece.judge, "Suspicion", "", HOT, -far, far]] as const).forEach(([line, name, note, colour, lo, hi], i) => {
      const y = LINES2[i], yy = (v: number) => y + ROW - 2 - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (ROW - 4); box(g, X, y, W, ROW, 2, PAPER); if (lo < 0) { g.fillStyle = "#b9cfc2"; g.fillRect(X, yy(0), W, 1); }
      g.beginPath(); for (let t = 0; t < judged; t++) t ? g.lineTo(px(t), yy(line[t])) : g.moveTo(px(t), yy(line[t])); g.strokeStyle = colour; g.lineWidth = 1.4; g.stroke(); word(g, name, 160, y + 17, { size: 13, weight: 700 }); if (note) word(g, note, X - 24, y + 17, { size: 11, colour: SOFT, align: "right" });
    });
    word(g, "×", RIGHT + 21, LINES2[1] + 3, { size: 17, weight: 700, align: "center" });
    // the score of each moment, and the highest tenth
    const all = Math.max(p.limit * 1.4, high(piece.moments, 1)), ym = (v: number) => SCORE.y + SCORE.h / 2 - Math.max(-1, Math.min(1, v / all)) * (SCORE.h / 2 - 3), picked = done(3, 0.35), base = ym(0);
    box(g, X, SCORE.y, W, SCORE.h, 2, PAPER); g.fillStyle = "#b9cfc2"; g.fillRect(X, base, W, 1);
    const inTop = new Set(piece.top);
    for (let t = 0; t < judged; t++) { const on = picked > 0 && inTop.has(t), v = ym(piece.moments[t]); g.fillStyle = on ? (hit ? HOT : INK) : css([96, 132, 170], picked > 0 ? 0.28 : 0.75); g.fillRect(px(t) - 0.3, Math.min(base, v), 0.75, Math.max(0.8, Math.abs(v - base))); }
    word(g, "Moment scores", 160, SCORE.y + 20, { size: 13, weight: 700 }); word(g, `${LENGTH} in this piece`, 160, SCORE.y + 36, { size: 11.5, colour: SOFT });
    // the chosen moment, through all rows
    const cx = px(m); g.fillStyle = MARKER; g.fillRect(cx - 1.5, SIGNAL.y, 3, SCORE.y + SCORE.h - SIGNAL.y); g.strokeStyle = INK; g.lineWidth = 0.7; g.strokeRect(cx - 1.5, SIGNAL.y, 3, SCORE.y + SCORE.h - SIGNAL.y);
    // the highest tenth, sorted, and their average
    const move = done(3, 0.85), lo = Math.min(0, piece.moments[piece.top.at(-1)!], piece.score), hi = Math.max(p.limit * 1.5, piece.moments[piece.top[0]]), yb = (v: number) => BARS.y + BARS.h - ((v - lo) / (hi - lo)) * BARS.h, step = BARS.w / piece.top.length, colour = hit ? HOT : INK;
    box(g, BARS.x - 6, BARS.y - 8, BARS.w + 12, BARS.h + 16, 4, PAPER);
    const way: Pipe = [RIGHT + 4, SCORE.y + SCORE.h / 2, BARS.x - 6, BARS.y + BARS.h * 0.6]; pipe(g, way, f >= 3 ? 7 : 4, f >= 3 ? (hit ? "#f0b7ae" : "#b7c6d4") : "#e4ecf2"); if (running && f >= 3 && f < 4) drops(g, way, beat * 2.4, colour, 3, 4);
    piece.top.forEach((t, i) => { const s = Math.max(0, Math.min(1, move * 1.7 - (i / piece.top.length) * 0.7)); if (s <= 0) return; const v = piece.moments[t], y0 = ym(v), x = px(t) + (BARS.x + i * step - px(t)) * s, y = y0 + (yb(v) - y0) * s; g.fillStyle = colour; g.globalAlpha = 0.85; g.fillRect(x, s < 1 ? y - 2 : Math.min(yb(v), yb(0)), Math.max(1, step - 0.3), s < 1 ? 4 : Math.max(1, Math.abs(yb(v) - yb(0)))); g.globalAlpha = 1; });
    g.setLineDash([6, 4]); g.strokeStyle = HOT; g.lineWidth = 1.5; g.beginPath(); g.moveTo(BARS.x - 6, yb(p.limit)); g.lineTo(BARS.x + BARS.w + 6, yb(p.limit)); g.stroke(); g.setLineDash([]);
    if (f >= 3.8) { g.strokeStyle = INK; g.lineWidth = 2.4; g.beginPath(); g.moveTo(BARS.x - 6, yb(piece.score)); g.lineTo(BARS.x + BARS.w + 6, yb(piece.score)); g.stroke(); word(g, "average", BARS.x + BARS.w + 2, yb(piece.score) - 5, { size: 12, weight: 700, align: "right" }); }
    const labelY = yb(p.limit) + (f >= 3.8 && Math.abs(yb(piece.score) - yb(p.limit)) < 16 && piece.score < p.limit ? -5 : 13); box(g, BARS.x, labelY - 11, 32, 15, 3, "#fff"); word(g, "limit", BARS.x + 3, labelY, { size: 12, colour: HOT });
    // the way back: the same moments say where
    if (f >= 4 && hit) { const x = 868; g.beginPath(); g.moveTo(BARS.x + BARS.w / 2, BARS.y - 8); g.bezierCurveTo(BARS.x + BARS.w / 2, 300, x + 60, SIGNAL.y + 36, RIGHT + 6, SIGNAL.y + 36); g.strokeStyle = "#f0b7ae"; g.lineWidth = 6; g.stroke(); g.lineWidth = 2; g.strokeStyle = HOT; g.beginPath(); g.moveTo(RIGHT + 16, SIGNAL.y + 29); g.lineTo(RIGHT + 6, SIGNAL.y + 36); g.lineTo(RIGHT + 16, SIGNAL.y + 43); g.stroke(); word(g, "marks the place", x + 8, SIGNAL.y + 24, { size: 12, colour: HOT, weight: 650 }); }
  };

  const answered = phase >= 4, stations: Station[] = [
    { id: "all", name: "The whole recording", sub: `cut into ${p.count} pieces`, x: 160, w: 400 }, { id: "cut", name: "One piece", sub: `${clock(piece.start)}, five seconds`, x: 160, y: 124, w: 160, more: "Open how a piece is cut and scaled" },
    { id: "net", name: "SEA-Net", x: 160, y: 200, w: 150 }, { id: "pick", name: "Highest tenth", sub: `${piece.top.length} of ${LENGTH}`, x: 880, y: 372, w: 160, more: "Open how the highest moments decide" }, { id: "answer", name: "Answer", x: 1056, y: 318, w: 140 }];
  const props = { person: p, piece, m, onMoment: setChosen };
  const say = !answered ? `${PHASES[phase][0]}: ${PHASES[phase][1]}` : { found: "Found. The piece holds a strange beat, and the score is over the limit.", missed: "Missed. There is a strange beat, but the score stays under the limit.", false: "False alarm. Both doctors marked every beat here as normal.", calm: "Calm. No strange beat, and no alarm." }[piece.verdict];
  return (
    <div className="scene-main seanet" ref={place} aria-busy={waiting}>
      <Stage label={`Five seconds of a heart recording on their way through SEA-Net. ${say}`} paint={paint} moving={running} stations={stations} open={open} onOpen={setOpen}
        detail={open === "cut" ? <Cut {...props} /> : open === "pick" ? <Pick {...props} table={table} /> : open === "judge" ? <Judge {...props} /> : <Blocks {...props} tab={tab} onTab={setTab} />}>
        <label className="moment" style={{ left: X - 8, top: 110, width: W + 16 }}><span className="sr">Choose a moment</span><input type="range" min={0} max={LENGTH - 1} value={m} aria-valuetext={`${seconds(m)} seconds`} title="Choose a moment" onChange={(e) => { setPlaying(false); if (now.current < 2) { now.current = END - 0.01; setPhase(END - 1); } setChosen(+e.target.value); }} /></label>
        {MAPS.map((y, i) => <button key={y} type="button" className="plus on-map" style={{ left: RIGHT + 21, top: y + 5 }} aria-label={i ? `Open block ${i}` : "Open the start"} title={i ? `Open block ${i}` : "Open the start"} onClick={() => { setTab(i); setOpen("net"); }}><Plus /></button>)}
        <button type="button" className="plus on-map" style={{ left: RIGHT + 21, top: SCORE.y + 2 }} aria-label="Open the score of a moment" title="Open the score of a moment" onClick={() => setOpen("judge")}><Plus /></button>
        <div className="answers"><dl>
          <div className={answered && hit ? "yes" : ""}><dt>Problem?</dt><dd>{answered ? (hit ? "Yes" : "No") : "…"}</dd></div>
          <div className={answered && hit ? "yes" : ""}><dt>Where?</dt><dd>{!answered ? "…" : hit ? groups.slice(0, 3).map(([a, b]) => `${seconds((a + b) / 2)} s`).join(", ") : "Nothing to mark"}</dd></div>
          <div><dt>What kind?</dt><dd>It cannot say</dd></div></dl>
          <p className="tally">Score <b>{phase >= 3 ? piece.score.toFixed(1).replace("-", "−") : "…"}</b><small>limit {p.limit.toFixed(1)}</small></p>
          {answered && real && <p className={`verdict ${piece.verdict}`}>{VERDICTS[piece.verdict]}</p>}
        </div>
      </Stage>
      <ol className="phases-row five">{PHASES.map(([name, text], i) => <li key={name} className={i === phase ? "on" : undefined}><button type="button" onClick={() => { setPlaying(false); now.current = i + 0.99; setPhase(i); }}><strong>{name}</strong><span>{text}</span></button></li>)}</ol>
      <p className="scene-say"><strong>{clock(piece.start)}</strong> {say}</p>
      <Player playing={playing} onPlay={() => { if (!playing && now.current >= END - 0.02) go(k < p.count - 1 ? k + 1 : first, 0); setPlaying(!playing); }} onStep={(d) => { setPlaying(false); go(k + d, END - 0.01); }}>
        <label className="player-time"><span className="sr">Piece</span><input type="range" min={0} max={p.count - 1} value={k} aria-valuetext={`Piece ${k + 1}, at ${clock(piece.start)}`} onChange={(e) => go(+e.target.value)} /></label>
        <span className="player-speed" role="group" aria-label="Speed">{SPEEDS.map(([name], i) => <button key={name} type="button" aria-pressed={i === speed} onClick={() => setSpeed(i)}>{name}</button>)}</span>
        <label className="check"><input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} />Show the doctors’ marks</label>
      </Player>
      <details className="key"><summary><Icon name="help" />How to read it</summary><div><ul className="legend"><li><i className="legend-heat" />low to high score</li><li><i style={{ background: "#fff3b0", outline: "1px solid #a07c00" }} />what the chosen moment can see</li><li><i className="legend-now" />the chosen moment</li><li><i style={{ outline: `1.5px dashed ${INK}` }} />strange beat, marked by doctors</li></ul><small>All rows show the same five seconds. Move the slider above the signal to choose a moment. This is no medical tool.</small></div></details>
    </div>
  );
}
/** How far one moment sees to each side, after the start and after each block. */
const SIGHT = GAPS.reduce<number[]>((far, gap) => [...far, far.at(-1)! + 22 * gap], [3]);

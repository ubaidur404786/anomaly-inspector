/** Scene 2: how the network learned. A practice run, played again with the same start, with a picture after every round. */
import { Icon } from "../../../../ui/Icons";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Fact } from "../../../../data/source";
import { KERNELS } from "../../../../engine/reader";
import { PARTS, ROWS } from "../../../../engine/storage";
import { FILTER_COLOURS, HOT, INK, LINES, PAPER, PEN, SOFT, box, drops, heat, picture, pipe, word, type Pipe } from "../paint";
import { Player, Stage, still, type Station } from "../Stage";
import { Term } from "../Terms";
import type { Training } from "./think";

/** The settings of the training, as in senior/grid.py. */
export const LEARN = { batch: 8, healthy: 5, cut: 1, rate: 0.002 };
const PHASES = [["Guess", "Eight recordings go through the network."], ["Compare", "Each guess is compared with the true answer."], ["Push back", "The mistake flows back. Every weight learns its share."], ["Change", "All weights move a little. Then it starts again."]] as const;
const LAYERS = [["start", "Start"], ["blocks.0", "Block 1"], ["blocks.1", "Block 2"], ["blocks.2", "Block 3"], ["gate", "Gate"], ["score", "Score"]] as const;
const ORDER = ROWS.map((r) => PARTS.indexOf(r)), ROUND = 3.2, NET = { x: 262, gap: 66, w: 40, top: 96, h: 190 }, GUESS = { x: 742, w: 180, y: 96, h: 210 }, TRUE = { x: 1000, w: 180 }, CURVE = { x: 742, y: 398, w: 438, h: 196 }, FILTERS = { x: 262, y: 398, w: 390, h: 196 };

export function Learning({ training: k, numbers }: { training: Training; numbers: Record<string, Fact> }) {
  const last = k.rounds.length - 1, now = useRef(still() ? last : 0), [clock, setClock] = useState(now.current), [playing, setPlaying] = useState(() => !still()), [open, setOpen] = useState<string | null>(null), [which, setWhich] = useState<"seen" | "unseen">("seen"), [seen, setSeen] = useState(true), place = useRef<HTMLDivElement>(null);
  useEffect(() => { const watch = new IntersectionObserver(([e]) => setSeen(e.isIntersecting)); watch.observe(place.current!); return () => watch.disconnect(); }, []);
  const running = playing && seen, go = (to: number) => { now.current = Math.max(0, Math.min(last, to)); setClock(now.current); };
  useEffect(() => {
    if (!running) return;
    let before = performance.now(), id = requestAnimationFrame(function next(at) {
      now.current = Math.min(last, now.current + Math.max(0, Math.min(100, at - before)) / 1000 / ROUND); before = at;
      const quarter = Math.floor(now.current * 4) / 4; setClock((c) => (c === quarter ? c : quarter));
      if (now.current >= last) { setPlaying(false); setClock(last); } else id = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(id);
  }, [running]);
  const round = Math.floor(clock), phase = round === last ? 3 : Math.floor((clock % 1) * 4), r = k.rounds[round];
  const pictures = useMemo(() => (["seen", "unseen"] as const).map((w) => ({ guess: k.rounds.map((one) => ORDER.map((p) => picture(one[w][p].map((v) => v / 255), 1, k.columns, heat))), real: ORDER.map((p) => picture(k.truth[w][p], 1, k.columns, heat)) })), [k]);
  const strongest = useMemo(() => Math.max(...k.rounds.flatMap((x) => Object.values(x.push))), [k]), big = useMemo(() => Math.max(...k.rounds.flatMap((x) => x.filters.flat().map(Math.abs))), [k]), high = useMemo(() => Math.max(...k.rounds.map((x) => Math.max(x.loss ?? 0, x.new))) * 1.05, [k]);

  const paint = (g: CanvasRenderingContext2D, seconds: number) => {
    const at = now.current, n = Math.floor(at), f = running ? at % 1 : (phase + 0.5) / 4, stage = n === last && !running ? 3 : Math.floor(f * 4), inside = (f * 4) % 1, beat = running ? seconds * 0.7 : 0.4, next = k.rounds[Math.min(last, n + 1)], here = k.rounds[n];
    const mid = NET.top + NET.h / 2, x = (i: number) => NET.x + i * NET.gap, on = (s: number) => stage === s;
    // the piles of recordings
    ([[92, 6, PEN], [292, 4, "#0f7f86"], [452, 4, SOFT]] as const).forEach(([y, count, colour], pile) => { for (let i = count; i >= 0; i--) { box(g, 16 + i * 5, y + 74 - i * 6, 104, 46, 4, "#fff", pile === 2 ? "#aab7c2" : colour, 1.2); } g.strokeStyle = pile === 2 ? "#aab7c2" : colour; g.lineWidth = 1.5; g.beginPath(); for (let q = 0; q < 20; q++) { const px = 22 + q * 4.8, py = y + 97 + Math.sin(q * 1.7 + pile) * 8 * (q > 10 && q < 14 ? 1.6 : 0.6); q ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); });
    // forward pipes on top, back pipes below
    for (let i = 0; i < LEARN.batch; i++) { const p: Pipe = [122, 172 + i * 5, NET.x, mid - 74 + i * 11]; pipe(g, p, on(0) ? 2.2 : 1.2, on(0) ? PEN : "#b8c8d6"); if (on(0) && running) drops(g, p, beat + i * 0.12, PEN, 2.6, 2); }
    LAYERS.forEach(([id, name], i) => {
      const tall = NET.h - (i === 0 ? 0 : i < 4 ? 30 : 96), y = mid - tall / 2, push = Math.sqrt(next.push[id] / strongest);
      if (i < 5) {
        const to = x(i + 1), a = x(i) + NET.w;
        const fore: Pipe = [a, mid - 26, to, mid - 26], back: Pipe = [to, mid + 26, a, mid + 26], strong = Math.sqrt(next.push[LAYERS[i + 1][0]] / strongest);
        pipe(g, fore, on(0) ? 11 : 7, on(0) ? "#c4d6f4" : "#e4ecf2"); if (on(0) && running) drops(g, fore, beat * 2 + i * 0.2, PEN, 3, 2);
        pipe(g, back, 2 + strong * 13, on(2) ? "#f3b9ad" : "#f1e6e3"); if (on(2) && running) drops(g, back, beat * 2 + (5 - i) * 0.2, HOT, 3, 2);
      }
      const lit = on(0) && inside * 6 > i, hurt = on(2) && inside * 6 > 5 - i, changed = on(3);
      box(g, x(i), y, NET.w, tall, 6, "#fff", lit ? PEN : hurt ? HOT : changed ? INK : "#8fa5b7", lit || hurt || changed ? 2.2 : 1.2);
      const cells = i < 4 ? 16 : 6; for (let c = 0; c < cells; c++) { const h = (tall - 14) / cells; box(g, x(i) + 7, y + 7 + c * h, 26, h - 2, 1.5, hurt ? `rgba(200,32,47,${0.1 + push * 0.65})` : `rgba(29,87,196,${lit ? 0.6 : 0.16})`); }
      word(g, name, x(i) + NET.w / 2, NET.top - 8, { size: 12.5, weight: 700, align: "center" });
      word(g, next.push[id].toFixed(2), x(i) + NET.w / 2, NET.top + NET.h + 18, { size: 11.5, colour: on(2) ? HOT : SOFT, align: "center", weight: on(2) ? 700 : 400 });
    });
    word(g, "push", NET.x - 8, NET.top + NET.h + 18, { size: 11.5, colour: on(2) ? HOT : SOFT, align: "right" });
    // the guess and the answer
    const out: Pipe = [x(5) + NET.w, mid - 26, GUESS.x - 46, mid - 26], home: Pipe = [GUESS.x - 46, mid + 26, x(5) + NET.w, mid + 26];
    pipe(g, out, on(0) ? 9 : 6, on(0) ? "#c4d6f4" : "#e4ecf2"); pipe(g, home, 10, on(2) ? "#f3b9ad" : "#f1e6e3"); if (running && on(0)) drops(g, out, beat * 1.6, PEN, 3, 2); if (running && on(2)) drops(g, home, beat * 1.6, HOT, 3, 2);
    const set = pictures[which === "seen" ? 0 : 1], rh = GUESS.h / 15;
    g.imageSmoothingEnabled = false; ORDER.forEach((_, i) => { const y = GUESS.y + i * rh + (Math.floor(i / 5) - 1) * 3; g.drawImage(set.guess[n][i], GUESS.x, y, GUESS.w, rh - 1.2); g.drawImage(set.real[i], TRUE.x, y, TRUE.w, rh - 1.2); if (i % 5 === 0) word(g, `Server ${i / 5 + 1}`, GUESS.x - 6, y + 12, { size: 11, colour: SOFT, align: "right" }); }); g.imageSmoothingEnabled = true;
    for (const w of [GUESS, TRUE]) box(g, w.x - 3, GUESS.y - 6, GUESS.w + 6, GUESS.h + 12, 4, undefined, on(1) ? INK : "#b9c7d2", on(1) ? 2 : 1);
    const gap = (GUESS.x + GUESS.w + TRUE.x) / 2; g.beginPath(); g.arc(gap, GUESS.y + GUESS.h / 2, 22, 0, 7); g.fillStyle = on(1) ? INK : "#fff"; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.4; g.stroke(); word(g, "=?", gap, GUESS.y + GUESS.h / 2 + 6, { size: 17, weight: 700, align: "center", colour: on(1) ? "#fff" : INK });
    // three real filters, before and now
    box(g, FILTERS.x, FILTERS.y, FILTERS.w, FILTERS.h, 4, PAPER);
    KERNELS.forEach((K, i) => { const y = FILTERS.y + 36 + i * 62, step = 340 / KERNELS[2]; word(g, String(K), FILTERS.x + 12, y + 5, { size: 15, weight: 700, colour: FILTER_COLOURS[i] }); g.strokeStyle = LINES; g.lineWidth = 1; g.beginPath(); g.moveTo(FILTERS.x + 40, y); g.lineTo(FILTERS.x + 382, y); g.stroke();
      const s = on(3) && n < last ? inside : 0; for (let q = 0; q < K; q++) { const old = k.rounds[0].filters[i][q] / big, v = (here.filters[i][q] + (next.filters[i][q] - here.filters[i][q]) * s) / big, px = FILTERS.x + 40 + (KERNELS[2] - K + q) * step; g.fillStyle = FILTER_COLOURS[i]; g.globalAlpha = 0.85; g.fillRect(px + 1, Math.min(y, y - v * 28), step - 3, Math.max(1, Math.abs(v) * 28)); g.globalAlpha = 1; g.fillStyle = INK; g.fillRect(px, y - old * 28 - 0.8, step - 1, 1.6); } });
    // the way down
    box(g, CURVE.x, CURVE.y, CURVE.w, CURVE.h, 4, PAPER); const cx = (i: number) => CURVE.x + 14 + (i / last) * (CURVE.w - 28), cy = (v: number) => CURVE.y + CURVE.h - 10 - (v / high) * (CURVE.h - 22);
    ([["loss", PEN], ["new", HOT]] as const).forEach(([key, colour]) => { const line = (to: number) => { g.beginPath(); let pen = false; for (let i = 0; i <= to; i++) { const v = k.rounds[i][key]; if (v === null) continue; pen ? g.lineTo(cx(i), cy(v)) : g.moveTo(cx(i), cy(v)); pen = true; } }; g.lineJoin = "round"; line(last); g.strokeStyle = "#b9cfc2"; g.lineWidth = 1.5; g.stroke(); line(n); g.strokeStyle = colour; g.lineWidth = 2.6; g.stroke(); const v = here[key]; if (v !== null) { g.beginPath(); g.arc(cx(n), cy(v), 5, 0, 7); g.fillStyle = colour; g.fill(); } });
  };
  const best = k.rounds.reduce((a, x, i) => (x.new < k.rounds[a].new ? i : a), 0);
  const stations: Station[] = [{ id: "data", name: "Recordings", x: 14, w: 180, more: "Open how the recordings are divided" }, { id: "net", name: "The network", sub: "blue: forward, red: back", x: NET.x, w: 390, more: "Open the push back" }, { id: "compare", name: "Guess", x: GUESS.x, w: 180, more: "Open how a mistake is counted" }, { id: "truth", name: "True answer", x: TRUE.x, w: 180 }];
  return (
    <div className="scene learn"><div className="scene-main" ref={place}>
      <Stage label={`Round ${round} of ${last}. ${PHASES[phase][0]}: ${PHASES[phase][1]}`} paint={paint} moving={running} stations={stations} open={open} onOpen={setOpen} detail={open === "data" ? <Divided k={k} numbers={numbers} /> : open === "compare" ? <Mistake /> : <Push k={k} round={Math.max(1, Math.min(last, round + 1))} />}>
        <p className="note" style={{ left: 14, top: 218, width: 170 }}><b>{k.learned}</b> to learn from</p><p className="note" style={{ left: 14, top: 418, width: 170 }}><b>{k.held}</b> kept back, to practise the test</p><p className="note" style={{ left: 14, top: 578, width: 170 }}><b>{numbers.storage_locked.text}</b> locked until the end</p>
        <div className="switch" style={{ left: GUESS.x, top: 316 }} role="group" aria-label="Which recording to look at">{([["seen", "It learns from this one"], ["unseen", "It never saw this one"]] as const).map(([w, name]) => <button key={w} type="button" aria-pressed={which === w} onClick={() => setWhich(w)}>{name}</button>)}</div>
        <p className="note" style={{ left: FILTERS.x, top: 356, width: 390 }}><b>Three real filters of block 1</b><br />Black lines: before the first round.</p>
        <p className="note" style={{ left: CURVE.x, top: 356, width: 440 }}><b>Size of the mistake</b><br /><span className="learned">recordings it learns from</span> <span className="fresh">recordings it never saw</span></p>
      </Stage>
      <ol className="phases-row">{PHASES.map(([name, text], i) => <li key={name} className={i === phase ? "on" : undefined}><button type="button" onClick={() => { setPlaying(false); go(Math.min(last, round) + (round === last ? -1 : 0) + i / 4 + 0.01); }}><strong>{name}</strong><span>{text}</span></button></li>)}</ol>
      <Player playing={playing} onPlay={() => { if (!playing && now.current >= last) go(0); setPlaying(!playing); }} onStep={(d) => { setPlaying(false); go(round + d); }}>
        <label className="player-time"><span className="sr">Round</span><input type="range" min={0} max={last} value={round} aria-valuetext={`Round ${round}`} onChange={(e) => { setPlaying(false); go(+e.target.value); }} /></label>
        <strong className="player-round">Round {round} of {last}</strong>
      </Player>
      <p className="scene-say">{round === 0 ? "Before the first round, the weights are random. The guess is “maybe” everywhere." : round < best ? "Both lines fall. The guess moves towards the true answer." : "The red line stops falling: more rounds help with known recordings, not with new ones."}{r.loss !== null && <> Mistake now: <strong>{r.loss.toFixed(2)}</strong>, on new recordings <strong>{r.new.toFixed(2)}</strong>.</>}</p>
      <details className="key"><summary><Icon name="help" />A repeated practice run</summary><div><small>This is one of five practice runs, trained again with the same start, because the first training saved no pictures. The network of the app learned later from all {numbers.storage_learned.text} open recordings, with the same settings.</small></div></details>
    </div></div>
  );
}

function Divided({ k, numbers }: { k: Training; numbers: Record<string, Fact> }) {
  const open = k.learned + k.held;
  return <><h2>Who may learn from what?</h2><p>A network can learn answers by heart. Only recordings it never saw show what it can do.</p>
    <svg className="plot" viewBox="0 0 560 150" role="img" aria-label="Five practice runs. Each keeps another fifth back.">{[0, 1, 2, 3, 4].map((run) => <g key={run}><text x="0" y={run * 24 + 17}>Practice {run + 1}</text>{[0, 1, 2, 3, 4].map((f) => <rect key={f} x={80 + f * 72} y={run * 24 + 4} width="68" height="18" rx="3" className={f === run ? "held" : "used"} />)}</g>)}<rect x="450" y="4" width="106" height="114" rx="4" className="locked" /><path d="M494 62v-9a9 9 0 0 1 18 0v9M489 62h28v20h-28z" className="lock" /><text x="503" y="136" textAnchor="middle">locked</text><text x="80" y="140">{open} open recordings</text></svg>
    <p className="keys"><span><i className="used" />learns</span><span><i className="held" />tests</span></p>
    <ol><li>Five practice runs. Each keeps another part back. Here we choose the settings and the limit.</li><li>One last training with all {open} open recordings.</li><li>The {numbers.storage_locked.text} locked ones are opened once. {numbers.storage_found.text} of {numbers.storage_failures.text} failures found, {numbers.storage_false.text} false alarms in {numbers.storage_normal.text} normal recordings.</li></ol></>;
}

function Mistake() {
  const [chance, setChance] = useState(20), [broken, setBroken] = useState(true), p = chance / 100, plain = -Math.log(broken ? p : 1 - p), loss = plain * (broken ? 1 : LEARN.healthy);
  return <><h2>How wrong is a guess?</h2><p>For each part and each minute, the network gives a chance from 0 to 100% that it is broken. Try it.</p>
    <div className="sheet-tabs" role="group" aria-label="True answer"><button type="button" aria-pressed={broken} onClick={() => setBroken(true)}>It is broken</button><button type="button" aria-pressed={!broken} onClick={() => setBroken(false)}>It is healthy</button></div>
    <label className="pick wide">The network says {chance}% <input type="range" min="1" max="99" value={chance} onChange={(e) => setChance(+e.target.value)} /></label>
    <svg className="plot" viewBox="0 0 560 140" role="img" aria-label={`The mistake is ${loss.toFixed(2)}`}><rect width="560" height="120" rx="4" className="paper" /><path d={`M${Array.from({ length: 99 }, (_, i) => { const q = (i + 1) / 100; return `${(q * 560).toFixed(0)} ${(116 - Math.min(4.7, -Math.log(broken ? q : 1 - q)) * 23).toFixed(1)}`; }).join("L")}`} className="this" /><circle cx={p * 560} cy={116 - plain * 23} r="7" className="node on" /><text x="4" y="136">says healthy</text><text x="556" y="136" textAnchor="end">says broken</text></svg>
    <p className="sum">{!broken && <><Term v={plain.toFixed(2)} name="mistake" /><span className="op-sign">×</span><Term v={String(LEARN.healthy)} name="healthy counts more" /><span className="op-sign">=</span></>}<Term v={loss.toFixed(2)} name="counted mistake" strong /></p>
    <p className="hint">Sure and wrong costs most. Healthy minutes count {LEARN.healthy} times, because a false alarm wakes somebody up. The broken and the healthy minutes are averaged apart, so the few broken ones are not lost.</p></>;
}
function Push({ k, round }: { k: Training; round: number }) {
  const push = k.rounds[round].push, top = Math.max(...Object.values(push)), old = k.rounds[round - 1].filters[2], next = k.rounds[round].filters[2], big = Math.max(...old.map(Math.abs), ...next.map(Math.abs));
  return <><h2>From one mistake to better weights</h2><p>For every weight we ask: if it grows a little, does the mistake grow or shrink? Then it moves the other way.</p>
    <h3>How strong the push was, round {round}</h3>
    <ul className="pushes">{[...LAYERS].reverse().map(([id, name]) => <li key={id}><span>{name}</span><i style={{ width: `${(push[id] / top) * 60}%` }} /><b>{push[id].toFixed(2)}</b></li>)}</ul>
    <p className="hint">Server reader, last step of the round. The mistake starts at the score and travels to the start.</p>
    <h3>What it changed: the long filter</h3>
    <svg className="plot" viewBox="0 0 560 96" role="img" aria-label={`The ${KERNELS[2]} weights before and after round ${round}`}><rect width="560" height="96" rx="4" className="paper" />{next.map((v, q) => { const x = 8 + q * 23.8, a = 48 - (old[q] / big) * 42, b = 48 - (v / big) * 42; return <g key={q}><rect x={x} width="18" y={Math.min(48, b)} height={Math.max(1, Math.abs(48 - b))} rx="1.5" className="bar" /><path d={`M${x - 1} ${a}h20`} className="was" /></g>; })}</svg>
    <p className="keys"><span><i className="this" />after the round</span><span><i className="was" />before it</span></p>
    <details><summary>The settings</summary><dl className="who"><div><dt>Method</dt><dd>AdamW</dd></div><div><dt>Step size</dt><dd>grows to {LEARN.rate}, then shrinks to almost nothing</dd></div><div><dt>Safety</dt><dd>one push is never longer than {LEARN.cut}</dd></div><div><dt>Against learning by heart</dt><dd>some sensors and features are hidden at random</dd></div></dl></details></>;
}

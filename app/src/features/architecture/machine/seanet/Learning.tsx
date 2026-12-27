/** Scene 2: how SEA-Net learned to find a place that nobody ever told it. The same training, played again. */
import { useEffect, useMemo, useRef, useState } from "react";
import { FEATURES, KERNELS, LENGTH, SECONDS, TOP } from "../../../../engine/seanet";
import { Icon } from "../../../../ui/Icons";
import { FILTER_COLOURS, HOT, INK, LINES, MARKER, PAPER, PEN, SOFT, box, css, drops, heat, picture, pipe, word, type Pipe } from "../paint";
import { Player, Stage, still, type Station } from "../Stage";
import { Term } from "../Terms";
import { chance, type Training, type Which } from "./think";

/** The settings of the training, as in src/patients.py. */
const LEARN = { batch: 64, pieces: 360, cut: 1, rate: 0.001 };
const PHASES = [["Guess", "The network gives every moment a score."], ["Compare", "Only one question: is there a strange beat, yes or no?"], ["Push back", "The mistake goes back, but only through the highest tenth."], ["Change", "All weights move a little. Then it starts again."]] as const;
const LAYERS = [["stem", "Start"], ["blocks.0", "Block 1"], ["blocks.1", "Block 2"], ["blocks.2", "Block 3"], ["blocks.3", "Block 4"]] as const, HEADS = [["attention_head", "Gate"], ["instance_classifier", "Suspicion"]] as const;
const WHICH = [["seen", "From training"], ["unseen", "A new person"], ["calm", "A calm piece"]] as const;
const ROUND = 3.2, NET = { x: 222, gap: 60, w: 36, top: 96, h: 210 }, HEAD = { x: 528, w: 84, y: [122, 222], h: 58 }, P = { x: 730, w: 456, y: 134, h: 74 }, MAP = { y: 222, row: 5 }, FILTERS = { x: 222, y: 424, w: 390, h: 196 }, CURVE = { x: 730, y: 452, w: 456, h: 168 }, HEART = "M0 -3C-3 -8 -10 -6 -9 0C-8 5 -3 7 0 10C3 7 8 5 9 0C10 -6 3 -8 0 -3Z";

export function Learning({ training: k }: { training: Training }) {
  const last = k.rounds.length - 1, now = useRef(still() ? last : 0), [clock, setClock] = useState(now.current), [playing, setPlaying] = useState(() => !still()), [open, setOpen] = useState<string | null>(null), [which, setWhich] = useState<Which>("unseen"), [seen, setSeen] = useState(true), place = useRef<HTMLDivElement>(null);
  useEffect(() => { const watch = new IntersectionObserver(([e]) => setSeen(e.isIntersecting)); watch.observe(place.current!); return () => watch.disconnect(); }, []);
  const running = playing && seen && !open, go = (to: number) => { now.current = Math.max(0, Math.min(last, to)); setClock(now.current); };
  useEffect(() => {
    if (!running) return;
    let before = performance.now(), id = requestAnimationFrame(function next(at) {
      now.current = Math.min(last, now.current + Math.max(0, Math.min(100, at - before)) / 1000 / ROUND); before = at;
      const quarter = Math.floor(now.current * 4) / 4; setClock((c) => (c === quarter ? c : quarter));
      if (now.current >= last) { setPlaying(false); setClock(last); } else id = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(id);
  }, [running]);
  const round = Math.floor(clock), phase = round === last ? 3 : Math.floor((clock % 1) * 4), r = k.rounds[round], strange = k.pieces[which].strange.length > 0, says = chance(r.pieces[which].score);
  const N = k.pieces.seen.signal.length, grown = useMemo(() => Object.fromEntries(WHICH.map(([w]) => [w, picture(k.rounds.flatMap((x) => x.pieces[w].moments.map(chance)), last + 1, N, heat)])), [k]);
  const strongest = useMemo(() => Math.max(...k.rounds.flatMap((x) => Object.values(x.push))), [k]), big = useMemo(() => Math.max(...k.rounds.flatMap((x) => x.filters.flat().map(Math.abs))), [k]), high = useMemo(() => Math.max(...k.rounds.map((x) => Math.max(x.loss ?? 0, x.new))) * 1.05, [k]);

  const paint = (g: CanvasRenderingContext2D, seconds: number) => {
    const at = now.current, n = Math.floor(at), f = running ? at % 1 : (phase + 0.5) / 4, stage = n === last && !running ? 3 : Math.floor(f * 4), inside = (f * 4) % 1, beat = running ? seconds * 0.7 : 0.4, next = k.rounds[Math.min(last, n + 1)], here = k.rounds[n], mid = NET.top + NET.h / 2, x = (i: number) => NET.x + i * NET.gap, on = (s: number) => stage === s;
    // the people, one heart for each
    const hearts = new Path2D(HEART);
    ([[78, k.learn, PEN], [262, k.choose, "#0f7f86"], [424, k.test, "#aab7c2"]] as const).forEach(([y, count, colour]) => { for (let i = 0; i < count; i++) { g.save(); g.translate(28 + (i % 6) * 25, y + Math.floor(i / 6) * 25); if (running && on(0) && colour === PEN) { const s = 1 + 0.16 * Math.max(0, Math.sin(seconds * 6 + i)); g.scale(s, s); } g.fillStyle = colour; g.fill(hearts); g.restore(); } });
    // into the network
    for (let i = 0; i < 6; i++) { const p: Pipe = [172, 84 + i * 13, NET.x, mid - 60 + i * 24]; pipe(g, p, on(0) ? 2.2 : 1.2, on(0) ? PEN : "#b8c8d6"); if (on(0) && running) drops(g, p, beat + i * 0.14, PEN, 2.6, 2); }
    const both = (fore: Pipe, back: Pipe, layer: string, i: number) => { const strong = Math.sqrt(next.push[layer] / strongest); pipe(g, fore, on(0) ? 10 : 6, on(0) ? "#c4d6f4" : "#e4ecf2"); if (on(0) && running) drops(g, fore, beat * 2 + i * 0.2, PEN, 3, 2); pipe(g, back, 2 + strong * 11, on(2) ? "#f3b9ad" : "#f1e6e3"); if (on(2) && running) drops(g, back, beat * 2 + (6 - i) * 0.2, HOT, 3, 2); };
    LAYERS.forEach((_, i) => { if (i < 4) both([x(i) + NET.w, mid - 24, x(i + 1), mid - 24], [x(i + 1), mid + 24, x(i) + NET.w, mid + 24], LAYERS[i + 1][0], i); });
    HEAD.y.forEach((y, i) => both([x(4) + NET.w, mid - 24 + i * 34, HEAD.x, y + 18], [HEAD.x, y + 40, x(4) + NET.w, mid - 12 + i * 34], HEADS[i][0], 5));
    const node = (nx: number, y: number, w: number, h: number, cells: number, id: string, i: number) => { const push = Math.sqrt(next.push[id] / strongest), lit = on(0) && inside * 7 > i, hurt = on(2) && inside * 7 > 6 - i, changed = on(3); box(g, nx, y, w, h, 6, "#fff", lit ? PEN : hurt ? HOT : changed ? INK : "#8fa5b7", lit || hurt || changed ? 2.2 : 1.2); for (let c = 0; c < cells; c++) { const s = (h - 12) / cells; box(g, nx + 6, y + 6 + c * s, w - 12, s - 2, 1.5, hurt ? css([200, 32, 47], 0.1 + push * 0.65) : css([29, 87, 196], lit ? 0.6 : 0.16)); } };
    LAYERS.forEach(([id, name], i) => { const h = NET.h - (i ? 26 : 0); node(x(i), mid - h / 2, NET.w, h, 16, id, i); word(g, name, x(i) + NET.w / 2, NET.top - 8, { size: 12, weight: 700, align: "center" }); word(g, next.push[id].toFixed(2), x(i) + NET.w / 2, NET.top + NET.h + 18, { size: 11.5, colour: on(2) ? HOT : SOFT, align: "center", weight: on(2) ? 700 : 400 }); });
    HEADS.forEach(([id, name], i) => { node(HEAD.x, HEAD.y[i], HEAD.w, HEAD.h, 4, id, 5); word(g, name, HEAD.x + HEAD.w / 2, HEAD.y[i] - 7, { size: 12, weight: 700, align: "center" }); word(g, next.push[id].toFixed(2), HEAD.x + HEAD.w / 2, HEAD.y[i] + HEAD.h + 15, { size: 11.5, colour: on(2) ? HOT : SOFT, align: "center", weight: on(2) ? 700 : 400 }); });
    word(g, "push", NET.x - 8, NET.top + NET.h + 18, { size: 11.5, colour: on(2) ? HOT : SOFT, align: "right" });
    word(g, "×", HEAD.x + HEAD.w + 16, mid + 6, { size: 18, weight: 700, align: "center" });
    // the piece, and its moment scores after every round
    const sample = k.pieces[which], mine = here.pieces[which], px = (t: number) => P.x + ((t + 0.5) / N) * P.w, low = Math.min(...sample.signal), top = Math.max(...sample.signal), rowY = MAP.y + n * MAP.row, tall = (last + 1) * MAP.row;
    box(g, P.x, P.y, P.w, P.h, 3, PAPER); g.strokeStyle = LINES; g.lineWidth = 1; g.beginPath(); for (let s = 1; s < SECONDS; s++) { g.moveTo(P.x + (s / SECONDS) * P.w, P.y); g.lineTo(P.x + (s / SECONDS) * P.w, P.y + P.h); } g.stroke();
    for (const t of mine.top) { g.fillStyle = on(2) ? css([200, 32, 47], 0.35) : css([255, 200, 40], 0.4); g.fillRect(px(t) - 0.8, P.y, 1.7, P.h); }
    g.beginPath(); sample.signal.forEach((v, t) => { const y = P.y + P.h - 6 - ((v - low) / (top - low)) * (P.h - 12); t ? g.lineTo(px(t), y) : g.moveTo(px(t), y); }); g.strokeStyle = PEN; g.lineWidth = 1.5; g.lineJoin = "round"; g.stroke();
    box(g, P.x, MAP.y, P.w, tall, 2, "#f3f6f7"); g.imageSmoothingEnabled = false; g.drawImage(grown[which], 0, 0, N, n + 1, P.x, MAP.y, P.w, (n + 1) * MAP.row); g.imageSmoothingEnabled = true;
    box(g, P.x - 2, rowY - 1, P.w + 4, MAP.row + 2, 1.5, undefined, INK, 1.6);
    for (const s of sample.strange) { const sx = P.x + (s / SECONDS) * P.w; g.setLineDash([3, 2]); box(g, sx - 16, P.y - 4, 32, MAP.y + tall - P.y + 8, 5, undefined, INK, 1.4); g.setLineDash([]); }
    // forward: all moments. Back: only through the highest tenth
    const out: Pipe = [HEAD.x + HEAD.w + 26, mid - 6, P.x - 4, rowY + 2]; pipe(g, out, on(0) ? 9 : 5, on(0) ? "#c4d6f4" : "#e4ecf2"); if (on(0) && running) drops(g, out, beat * 1.6, PEN, 3, 3);
    if (on(2)) for (let i = 0; i < mine.top.length; i += 3) { const t = mine.top[i], q: Pipe = [px(t), rowY + 3, HEAD.x + HEAD.w + 26, mid + 10]; pipe(g, q, 1, css([200, 32, 47], 0.3)); if (running) drops(g, q, beat * 1.3 + i * 0.017, HOT, 2, 1); }
    // three real filters, before and now
    box(g, FILTERS.x, FILTERS.y, FILTERS.w, FILTERS.h, 4, PAPER);
    KERNELS.forEach((K, i) => { const y = FILTERS.y + 36 + i * 62, step = 340 / KERNELS[2], left = FILTERS.x + 40 + ((KERNELS[2] - K) / 2) * step; word(g, String(K), FILTERS.x + 12, y + 5, { size: 15, weight: 700, colour: FILTER_COLOURS[i] }); g.strokeStyle = LINES; g.lineWidth = 1; g.beginPath(); g.moveTo(FILTERS.x + 40, y); g.lineTo(FILTERS.x + 382, y); g.stroke();
      const s = on(3) && n < last ? inside : 0; for (let q = 0; q < K; q++) { const old = k.rounds[0].filters[i][q] / big, v = (here.filters[i][q] + (next.filters[i][q] - here.filters[i][q]) * s) / big, fx = left + q * step; g.fillStyle = FILTER_COLOURS[i]; g.globalAlpha = 0.85; g.fillRect(fx + 1, Math.min(y, y - v * 28), step - 3, Math.max(1, Math.abs(v) * 28)); g.globalAlpha = 1; g.fillStyle = INK; g.fillRect(fx, y - old * 28 - 0.8, step - 1, 1.6); } });
    // the mistake of each round, and the round that is kept
    box(g, CURVE.x, CURVE.y, CURVE.w, CURVE.h, 4, PAPER); const cx = (i: number) => CURVE.x + 14 + (i / last) * (CURVE.w - 28), cy = (v: number) => CURVE.y + CURVE.h - 10 - (v / high) * (CURVE.h - 22);
    if (n >= k.kept) { g.fillStyle = MARKER; g.fillRect(cx(k.kept) - 3, CURVE.y, 6, CURVE.h); word(g, "kept", cx(k.kept) - 7, CURVE.y + 16, { size: 12, weight: 700, align: "right" }); }
    ([["loss", PEN], ["new", HOT]] as const).forEach(([key, colour]) => { const line = (to: number) => { g.beginPath(); let pen = false; for (let i = 0; i <= to; i++) { const v = k.rounds[i][key]; if (v === null) continue; pen ? g.lineTo(cx(i), cy(v)) : g.moveTo(cx(i), cy(v)); pen = true; } }; g.lineJoin = "round"; line(last); g.strokeStyle = "#b9cfc2"; g.lineWidth = 1.5; g.stroke(); line(n); g.strokeStyle = colour; g.lineWidth = 2.6; g.stroke(); const v = here[key]; if (v !== null) { g.beginPath(); g.arc(cx(n), cy(v), 5, 0, 7); g.fillStyle = colour; g.fill(); } });
  };
  const stations: Station[] = [{ id: "people", name: "People", x: 14, w: 180, more: "Open how the people are divided" }, { id: "net", name: "SEA-Net", sub: "blue: forward, red: back", x: NET.x, w: 390, more: "Open the push back" }, { id: "piece", name: "One piece", sub: "What is it told? Only yes or no.", x: P.x, w: 300, more: "Open how it finds the place" }];
  return (
    <div className="scene learn seanet"><div className="scene-main" ref={place}>
      <Stage label={`Round ${round} of ${last}. ${PHASES[phase][0]}: ${PHASES[phase][1]}`} paint={paint} moving={running} stations={stations} open={open} onOpen={setOpen} detail={open === "people" ? <Divided k={k} round={round} /> : open === "piece" ? <Hint /> : <Push k={k} round={Math.max(1, Math.min(last, round + 1))} />}>
        <p className="note" style={{ left: 14, top: 150, width: 170 }}><b>{k.learn}</b> to learn from</p><p className="note" style={{ left: 14, top: 282, width: 170 }}><b>{k.choose}</b> new to the network, to choose the best round and the limit</p><p className="note" style={{ left: 14, top: 516, width: 170 }}><b>{k.test}</b> only for the test, not used here</p>
        <div className="told" style={{ left: P.x, top: 64, width: P.w }}><span>True answer <b>{strange ? "Strange" : "Normal"}</b></span><span>The guess <b>{Math.round(says * 100)}% strange</b><i><em style={{ width: `${says * 100}%` }} /></i></span></div>
        <div className="switch" style={{ left: P.x, top: 364 }} role="group" aria-label="Which piece to look at">{WHICH.map(([w, name]) => <button key={w} type="button" aria-pressed={which === w} onClick={() => setWhich(w)}>{name}</button>)}</div>
        <p className="note" style={{ left: P.x + 346, top: 367, width: 112, textAlign: "right" }}>1 line = 1 round</p>
        <p className="note" style={{ left: FILTERS.x, top: 382, width: 390 }}><b>Three real filters of block 1</b><br />Black lines: before the first round.</p>
        <p className="note" style={{ left: CURVE.x, top: 410, width: 456 }}><b>Size of the mistake</b><br /><span className="learned">people it learns from</span> <span className="fresh">new people</span></p>
      </Stage>
      <ol className="phases-row">{PHASES.map(([name, text], i) => <li key={name} className={i === phase ? "on" : undefined}><button type="button" onClick={() => { setPlaying(false); go(Math.min(last, round) + (round === last ? -1 : 0) + i / 4 + 0.01); }}><strong>{name}</strong><span>{text}</span></button></li>)}</ol>
      <Player playing={playing} onPlay={() => { if (!playing && now.current >= last) go(0); setPlaying(!playing); }} onStep={(d) => { setPlaying(false); go(round + d); }}>
        <label className="player-time"><span className="sr">Round</span><input type="range" min={0} max={last} value={round} aria-valuetext={`Round ${round}`} onChange={(e) => { setPlaying(false); go(+e.target.value); }} /></label>
        <strong className="player-round">Round {round} of {last}</strong>
      </Player>
      <p className="scene-say">{round === 0 ? "Before the first round, the weights are random." : which === "calm" ? "Nothing is strange here. The scores should stay low." : "The dashed frame is the strange beat. Nobody tells the network about it."}{r.loss !== null && <> Mistake now: <strong>{r.loss.toFixed(2)}</strong>, on new people <strong>{r.new.toFixed(2)}</strong>.</>}</p>
      <details className="key"><summary><Icon name="help" />A repeated training</summary><div><small>The first training saved no pictures. So we trained again with the same settings and the same start. A graphics card never repeats it exactly, so single rounds can differ clearly. Both trainings end with about the same mistake. The network of the app is the one from the first training.</small></div></details>
    </div></div>
  );
}

function Divided({ k, round }: { k: Training; round: number }) {
  const some = k.rounds[round].some, half = some.length / 2, y = (i: number) => 18 + ((i * 7) % half) * (60 / half);
  return <><h2>New people decide what is good</h2><p>A heart shape belongs to one person. So we divide people, not pieces. Otherwise the network could simply remember the person.</p>
    <ol><li>{k.learn} people: the network learns from their pieces.</li><li>{k.choose} other people: after each round we test on them. We keep the round that sorts strange and normal pieces best. That is not always the one with the smallest mistake. They also set the limit.</li><li>{k.test} more people: the final test.</li></ol>
    <h3>{some.length} pieces of the {k.choose} people, round {round}</h3>
    <svg className="plot" viewBox="0 0 560 196" role="img" aria-label={`Strange pieces: ${some.slice(0, half).filter((v) => v > 0).length} of ${half} above 50%. Normal pieces: ${some.slice(half).filter((v) => v > 0).length} of ${half} above 50%.`}>{[0, 1].map((g) => <g key={g} transform={`translate(0 ${g * 88})`}><rect width="560" height="82" rx="4" className="paper" /><text x="6" y="14">{g ? "Normal pieces" : "Strange pieces"}</text>{some.slice(g * half, (g + 1) * half).map((v, i) => <circle key={i} cx={10 + chance(v) * 540} cy={y(i)} r="6" className={g ? "few" : "strange"} />)}</g>)}<text x="4" y="190">0% strange</text><text x="556" y="190" textAnchor="end">100% strange</text></svg>
    <p className="hint">Good means: red on the right, blue on the left. The pieces were drawn at random.</p></>;
}

function Hint() {
  return <><h2>How can it find a place nobody told it?</h2>
    <ol><li>It hears only: this piece holds a strange beat, or it does not.</li><li>The score of a piece is the average of its {TOP} highest moments, a tenth of {LENGTH}.</li><li>In a normal piece no moment may be high. So everything that normal pieces also have is pushed down.</li><li>What stays high is only seen in strange pieces: the strange beat itself.</li></ol>
    <svg className="plot" viewBox="0 0 560 150" role="img" aria-label="In a strange piece the highest moments are pushed up, in a normal piece they are pushed down">{[["Told: strange", -1], ["Told: normal", 1]].map(([name, d], g) => <g key={name} transform={`translate(${g * 286} 0)`}><rect width="274" height="150" rx="4" className="paper" /><text x="8" y="18">{name}</text>{Array.from({ length: 30 }, (_, i) => { const top = i > 13 && i < 17, h = top ? 62 : 14 + ((i * 7) % 11); return <g key={i}><rect x={8 + i * 8.7} width="6.5" y={138 - h} height={h} rx="1" className={top ? "bar hot" : "pale"} />{top && <path d={`M${11 + i * 8.7} ${d === -1 ? 66 : 50}v${d === -1 ? -16 : 16}m-3 ${d === -1 ? 4 : -4}l3 ${d === -1 ? -4 : 4}l3 ${d === -1 ? 4 : -4}`} className="arrow" />}</g>; })}</g>)}</svg>
    <p className="hint">A drawing with invented bars. The real scores are in the picture behind this card.</p>
    <p>The idea comes from the paper SEA-Net (<a href="https://arxiv.org/abs/2610.17939">arXiv 2610.17939</a>).</p></>;
}

function Push({ k, round }: { k: Training; round: number }) {
  const push = k.rounds[round].push, all = [...LAYERS, ...HEADS], top = Math.max(...Object.values(push)), old = k.rounds[round - 1].filters[2], next = k.rounds[round].filters[2], big = Math.max(...old.map(Math.abs), ...next.map(Math.abs)), [said, setSaid] = useState(20), [strange, setStrange] = useState(true), cost = -Math.log(strange ? said / 100 : 1 - said / 100);
  return <><h2>From one mistake to better weights</h2><p>Sure and wrong costs most. Then every weight moves so that the mistake gets smaller.</p>
    <div className="sheet-tabs" role="group" aria-label="True answer"><button type="button" aria-pressed={strange} onClick={() => setStrange(true)}>It is strange</button><button type="button" aria-pressed={!strange} onClick={() => setStrange(false)}>It is normal</button></div>
    <label className="pick wide">The network says {said}% strange <input type="range" min="1" max="99" value={said} onChange={(e) => setSaid(+e.target.value)} /></label>
    <p className="sum"><Term v={cost.toFixed(2)} name="mistake" strong /></p>
    <h3>How strong the push was, round {round}</h3>
    <ul className="pushes">{[...all].reverse().map(([id, name]) => <li key={id}><span>{name}</span><i style={{ width: `${(push[id] / top) * 60}%` }} /><b>{push[id].toFixed(2)}</b></li>)}</ul>
    <p className="hint">Last step of the round.</p>
    <h3>What the round changed: one long filter</h3>
    <svg className="plot" viewBox="0 0 560 96" role="img" aria-label={`The ${KERNELS[2]} weights before and after round ${round}`}><rect width="560" height="96" rx="4" className="paper" />{next.map((v, q) => { const x = 8 + q * 23.8, a = 48 - (old[q] / big) * 42, b = 48 - (v / big) * 42; return <g key={q}><rect x={x} width="18" y={Math.min(48, b)} height={Math.max(1, Math.abs(48 - b))} rx="1.5" className="bar" /><path d={`M${x - 1} ${a}h20`} className="was" /></g>; })}</svg>
    <p className="keys"><span><i className="this" />after the round</span><span><i className="was" />before it</span></p>
    <details><summary>The settings</summary><dl className="who"><div><dt>Method</dt><dd>AdamW</dd></div><div><dt>Step size</dt><dd>starts at {LEARN.rate}, then shrinks to almost nothing</dd></div><div><dt>In one step</dt><dd>{LEARN.batch} pieces</dd></div><div><dt>In one round</dt><dd>up to {LEARN.pieces} new random pieces of each person</dd></div><div><dt>Safety</dt><dd>one push is never longer than {LEARN.cut}</dd></div><div><dt>Against learning by heart</dt><dd>some of the {FEATURES} features are hidden at random</dd></div></dl></details></>;
}

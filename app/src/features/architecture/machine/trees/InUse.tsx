/** One short signal becomes 51 numbers. 200 trees ask about them, and every answer moves the chance a little. */
import { useMemo, useState } from "react";
import { Icon } from "../../../../ui/Icons";
import { HOT, INK, MARKER, PAPER, PEN, SOFT, both, box, css, drops, pipe, word, type Pipe } from "../paint";
import { Player, Stage, type Station } from "../Stage";
import { Op, Term, n2, path } from "../Terms";
import { SPEED_NAMES, part, useRun } from "../useRun";
import { Questions } from "../checks/Details";
import { dot, line, range } from "../checks/evidence";
import { FIELDS, chance, plain, sums, type Example, type Flow } from "./think";

const SIGNAL = { x: 160, y: 156, w: 250, h: 130 }, FACTS = { x: 160, y: 392, across: 10, cell: 25 }, TREES = { x: 500, y: 116, across: 20, dx: 25, dy: 25 }, SUM = { x: 500, y: 442, w: 500, h: 150 }, PHASES = [["Take", "One short signal, without dates."], ["Measure", "51 numbers describe its shape."], ["Ask", "200 trees ask questions, one after the other."], ["Compare", "Is the chance over the limit?"], ["Answer", "Problem, or not, and what kind."]] as const;
const SPEEDS = [0.2, 0.45, 1.4], /** 97.7% must not look like the limit of 98%. */ pct = (v: number) => `${v > 0.95 && v < 0.995 && v !== 0.98 ? (v * 100).toFixed(1) : Math.round(v * 100)}%`, squash = (v: number) => v / (1 + Math.abs(v));

export function InUse({ t, first }: { t: Flow; first?: string }) {
  const run = useRun({ count: FIELDS.length, first: Math.max(0, FIELDS.findIndex(([id]) => id === first)), end: PHASES.length, speeds: SPEEDS }), { k, phase } = run, [id, name, what] = FIELDS[k], e = t.examples[id], total = useMemo(() => sums(t.start, e.each), [e]), most = useMemo(() => Math.max(...e.each.map(Math.abs)), [e]), hit = e.chance > t.limit;
  const treeAt = (i: number) => [TREES.x + 12 + (i % TREES.across) * TREES.dx, TREES.y + 12 + Math.floor(i / TREES.across) * TREES.dy] as const;
  const paint = (g: CanvasRenderingContext2D, time: number) => {
    const f = run.now.current, done = part(f, 2, 1) * e.each.length, count = Math.floor(done), frame = range(e.signal);
    box(g, SIGNAL.x, SIGNAL.y, SIGNAL.w, SIGNAL.h, 4, PAPER); line(g, e.signal, frame, SIGNAL.x, SIGNAL.y, SIGNAL.w, SIGNAL.h, PEN, 2, part(f, 0, 0.7));
    const look = part(f, 1, 0.9), down: Pipe = [SIGNAL.x + SIGNAL.w / 2, SIGNAL.y + SIGNAL.h, SIGNAL.x + SIGNAL.w / 2, FACTS.y - 48]; pipe(g, down, 7, f >= 1 ? "#c4d6ef" : "#e4ecf2"); if (run.running && f >= 1 && f < 2) drops(g, down, time, PEN, 3, 2);
    if (look > 0 && look < 1) { g.fillStyle = css([255, 225, 74], 0.6); g.fillRect(SIGNAL.x + look * SIGNAL.w - 8, SIGNAL.y, 16, SIGNAL.h); }
    e.features.forEach((v, i) => { const x = FACTS.x + (i % FACTS.across) * FACTS.cell, y = FACTS.y + Math.floor(i / FACTS.across) * FACTS.cell; box(g, x, y, FACTS.cell - 3, FACTS.cell - 3, 3, i < look * e.features.length ? css(both(squash(v))) : "#eef2f5", "#b9c8d4", 0.8); });
    const into: Pipe = [FACTS.x + 250, FACTS.y + 60, TREES.x - 14, TREES.y + 125]; pipe(g, into, 9, f >= 2 ? "#c4d6ef" : "#e4ecf2"); if (run.running && f >= 1.9 && f < 3) drops(g, into, time, PEN, 3.2, 4);
    // the trees. Red speaks for a problem, blue against it
    e.each.forEach((v, i) => { const [x, y] = treeAt(i), on = i < done, force = Math.abs(v) / most; g.fillStyle = on ? css(v > 0 ? [200, 32, 47] : [29, 87, 196], 0.18 + 0.82 * Math.sqrt(force)) : "#dde5ea"; g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 8, y + 5); g.lineTo(x - 8, y + 5); g.fill(); g.fillRect(x - 1.5, y + 5, 3, 4); if (i === count && f >= 2 && f < 3) { g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(x - 11, y - 11, 22, 22); } });
    // the chance after every tree
    const sx = (i: number) => SUM.x + (i / e.each.length) * SUM.w, sy = (v: number) => SUM.y + SUM.h - 5 - v * (SUM.h - 10); box(g, SUM.x, SUM.y, SUM.w, SUM.h, 4, PAPER);
    g.strokeStyle = "#a9b8c6"; g.lineWidth = 1; g.beginPath(); g.moveTo(SUM.x, sy(0.5)); g.lineTo(SUM.x + SUM.w, sy(0.5)); g.stroke(); word(g, "50%: no idea", SUM.x + 6, sy(0.5) + 14, { size: 11.5, colour: SOFT });
    g.setLineDash([6, 4]); g.strokeStyle = HOT; g.lineWidth = 1.6; g.beginPath(); g.moveTo(SUM.x, sy(t.limit)); g.lineTo(SUM.x + SUM.w, sy(t.limit)); g.stroke(); g.setLineDash([]); word(g, `limit ${pct(t.limit)}`, SUM.x + 6, sy(t.limit) + 15, { size: 12, weight: 650, colour: HOT });
    if (f >= 2) { g.beginPath(); for (let i = 0; i <= count; i++) i ? g.lineTo(sx(i), sy(chance(total[i]))) : g.moveTo(sx(0), sy(chance(total[0]))); g.strokeStyle = INK; g.lineWidth = 2.2; g.stroke(); const now = chance(total[count]), tall = Math.max(SUM.y + 32, Math.min(SUM.y + SUM.h - 12, sy(now) + (now > 0.75 ? 30 : -10))); dot(g, sx(count), sy(now), 5, INK); dot(g, sx(count), sy(now), 3.4, MARKER); word(g, pct(now), Math.max(SUM.x + 60, Math.min(sx(count) + 10, SUM.x + SUM.w - 8)), tall, { size: 19, weight: 700, align: sx(count) > SUM.x + SUM.w - 60 ? "right" : "left" }); }
    const out: Pipe = [SUM.x + SUM.w, SUM.y + 60, 1052, 400]; pipe(g, out, 6, f >= 3 ? (hit ? "#f0b7ae" : "#b7c6d4") : "#e4ecf2"); if (run.running && f >= 3) drops(g, out, time, hit ? HOT : INK, 3, 3);
  };
  const top = e.types.map((p, i) => ({ p, name: t.types[i] })).sort((a, b) => b.p - a.p).slice(0, 3), answered = phase >= 4;
  const stations: Station[] = [{ id: "signal", name: name, sub: `${e.signal.length} values: ${what}`, x: 160, y: 112, w: 250 }, { id: "facts", name: `${e.features.length} numbers`, sub: "blue: above zero, orange: below", x: 160, y: 348, w: 250, more: "Open all numbers of this signal" },
    { id: "trees", name: `${e.each.length} decision trees`, sub: "red: speaks for a problem, blue: against it", x: 500, y: 68, w: 380, more: "Open the questions of a tree" }, { id: "sum", name: "All answers together", sub: "the chance of a problem, after every tree", x: 500, y: 396, w: 380, more: "Open the sum" }, { id: "answer", name: "Answer", x: 1056, y: 318, w: 140 }];
  const say = answered ? (hit ? "A problem." : `Missed. The dataset calls this signal strange, but ${pct(e.chance)} is under the limit.`) : `${PHASES[phase][0]}: ${PHASES[phase][1]}`;
  return (
    <div className="scene">
      <div className="tray" role="group" aria-label="Choose a signal"><h3>Signals</h3><ul>{FIELDS.map(([id, name], i) => { const s = t.examples[id].signal, [lo, hi] = range(s); return <li key={id}><button type="button" aria-pressed={i === k} onClick={() => run.go(i)}><span>{name}</span><svg viewBox="0 0 100 16" preserveAspectRatio="none" aria-hidden="true"><path d={path(s, 0, s.length, (v) => 15 - ((v - lo) / (hi - lo || 1)) * 14, 0, 100)} /></svg></button></li>; })}</ul></div>
      <div className="scene-main votes-scene" ref={run.place}>
        <Stage label={`${name}: ${say}`} paint={paint} moving={run.running} stations={stations} open={run.open} onOpen={run.setOpen} detail={run.open === "facts" ? <Facts t={t} e={e} /> : run.open === "sum" ? <Sum t={t} e={e} total={total.at(-1)!} /> : <Tree t={t} e={e} />}>
          <div className="answers"><dl><div className={answered && hit ? "yes" : ""}><dt>Problem?</dt><dd>{answered ? (hit ? "Yes" : "No") : "…"}</dd></div><div><dt>If yes, what kind?</dt><dd>{answered ? top.map((x) => <span key={x.name} style={{ display: "block" }}>{x.name} {pct(x.p)}</span>) : "…"}</dd></div></dl>{answered && !hit && <p className="verdict missed">Missed</p>}</div>
        </Stage>
        <ol className="phases-row five">{PHASES.map(([name, text], i) => <li key={name} className={i === phase ? "on" : undefined}><button type="button" onClick={() => run.stop(i + 0.99)}><strong>{name}</strong><span>{text}</span></button></li>)}</ol>
        <p className="scene-say"><strong>{name}</strong> {say}</p>
        <Player playing={run.playing} onPlay={run.toggle} onStep={(d) => { run.setPlaying(false); run.go(k + d, run.last); }}>
          <label className="player-time"><span className="sr">Signal</span><input type="range" min={0} max={FIELDS.length - 1} value={k} aria-valuetext={name} onChange={(e) => run.go(+e.target.value)} /></label>
          <span className="player-speed" role="group" aria-label="Speed">{SPEED_NAMES.map((name, i) => <button key={name} type="button" aria-pressed={i === run.speed} onClick={() => run.setSpeed(i)}>{name}</button>)}</span>
        </Player>
        <details className="key"><summary><Icon name="help" />How to read it</summary><div><small>A strong colour means that this tree moved the chance a lot. The kind of problem comes from a second group of trees, one part for each kind. It is only a guess when the first answer is “no”.</small></div></details>
      </div>
    </div>
  );
}
function Facts({ t, e }: { t: Flow; e: Example }) {
  const order = t.names.map((name, i) => ({ name, i })).sort((a, b) => t.used[b.i] - t.used[a.i]), most = t.used[order[0].i];
  return <><h2>{t.names.length} numbers for one signal</h2><p>First the signal is brought to a common scale. Then it is measured. The numbers that the trees ask for most often come first.</p>
    <div className="scroll"><table className="mix"><thead><tr><th>Number</th><th>This signal</th><th>Asked for</th></tr></thead><tbody>{order.map(({ name, i }) => <tr key={name}><th>{plain(name).replace(/^./, (c) => c.toUpperCase())}</th><td>{n2(e.features[i])}</td><td><i className="used" style={{ width: `${(t.used[i] / most) * 60}px` }} />{t.used[i]}×</td></tr>)}</tbody></table></div></>;
}
function Tree({ t, e }: { t: Flow; e: Example }) {
  const strongest = useMemo(() => e.each.reduce((a, v, i) => (Math.abs(v) > Math.abs(e.each[a]) ? i : a), 0), [e]), [i, setI] = useState(strongest), v = e.each[i];
  return <><h2>The questions of one tree</h2><p>Every answer decides which question comes next. At the end stands a small number.</p>
    <label className="pick wide">Tree {i + 1} of {e.each.length} <input type="range" min={0} max={e.each.length - 1} value={i} onChange={(x) => setI(+x.target.value)} /></label>
    <Questions asked={e.ways[i].map(([fact, limit, yes]) => ({ fact, limit, value: e.features[fact], yes: !!yes }))} names={t.names.map(plain)} word="below" end={`Its answer: ${v > 0 ? "+" : ""}${n2(v)}, ${v > 0 ? "for a problem" : v < 0 ? "against a problem" : "no opinion"}`} />
    <p className="hint">Tree {strongest + 1} moved this signal the most. The first trees ask the big questions, later ones only correct them.</p></>;
}
function Sum({ t, e, total }: { t: Flow; e: Example; total: number }) {
  const yes = e.each.filter((v) => v > 0), no = e.each.filter((v) => v < 0), add = (l: number[]) => l.reduce((a, v) => a + v, 0);
  return <><h2>From 200 answers to one chance</h2><p className="sum"><Term v={`+${n2(add(yes))}`} name={`${yes.length} trees for a problem`} /><Op>+</Op><Term v={n2(add(no))} name={`${no.length} trees against it`} /><Op>=</Op><Term v={n2(total)} name="sum" strong /></p>
    <p className="sum"><Op>1 ÷ (1 + e to the power of −</Op><Term v={n2(total)} name="sum" /><Op>) =</Op><Term v={pct(e.chance)} name="chance" strong /></p>
    <p>A sum of zero means 50%. The limit is {pct(t.limit)}, because the trees say “problem” too easily with signals from other fields. It was chosen on server data.</p></>;
}

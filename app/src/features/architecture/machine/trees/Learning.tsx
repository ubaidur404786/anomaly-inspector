/** How the 200 trees were made: each new one works on the mistakes that the others leave. */
import { useMemo } from "react";
import { HOT, INK, MARKER, PAPER, PEN, SOFT, box, css, word } from "../paint";
import { Player, Stage, type Station } from "../Stage";
import { part, useRun } from "../useRun";
import { dot } from "../checks/evidence";
import { plain, type Flow } from "./think";

const DOTS = { x: 14, y: 150, w: 560, h: 400 }, TREES = { x: 650, y: 150, across: 20, d: 26.8 }, LOSS = { x: 650, y: 480, w: 536, h: 120 }, HOLD = 25;
const PHASES = [["Start", "Every signal gets 50%. No idea yet."], ["First trees", "The big questions come first."], ["More trees", "Each one corrects what is still wrong."], ["Ready", "200 trees. Now they stay as they are."]] as const;

export function Learning({ t }: { t: Flow }) {
  const { learn } = t, N = learn.loss.length - 1, run = useRun({ count: 1, first: 0, end: N + HOLD, speeds: [14, 14] }), trees = Math.min(N, run.phase), phase = trees === 0 ? 0 : trees <= 20 ? 1 : trees < N ? 2 : 3, top = Math.max(...learn.loss, ...learn.newLoss);
  const rows = useMemo(() => [learn.some.strange, learn.some.normal], [t]), wrong = rows[0].filter((r) => r[trees] < 0.5).length + rows[1].filter((r) => r[trees] >= 0.5).length, all = rows[0].length + rows[1].length;
  const paint = (g: CanvasRenderingContext2D) => {
    const f = Math.min(N, run.now.current), a = Math.floor(f), b = Math.min(N, a + 1), u = f - a;
    box(g, DOTS.x, DOTS.y, DOTS.w, DOTS.h, 4, PAPER); const x = (p: number) => DOTS.x + 12 + p * (DOTS.w - 24), half = DOTS.h / 2;
    g.fillStyle = css([200, 32, 47], 0.07); g.fillRect(x(0.5), DOTS.y, DOTS.x + DOTS.w - x(0.5), DOTS.h); g.strokeStyle = "#8fa5b7"; g.lineWidth = 1; g.beginPath(); g.moveTo(DOTS.x, DOTS.y + half); g.lineTo(DOTS.x + DOTS.w, DOTS.y + half); g.moveTo(x(0.5), DOTS.y); g.lineTo(x(0.5), DOTS.y + DOTS.h); g.stroke();
    rows.forEach((group, k) => group.forEach((r, i) => dot(g, x(r[a] + (r[b] - r[a]) * u), DOTS.y + k * half + 34 + (((i * 37) % group.length) / group.length) * (half - 46), 4.4, k ? css([29, 87, 196], 0.65) : css([200, 32, 47], 0.65))));
    word(g, "Signals with a problem", DOTS.x + 10, DOTS.y + 19, { size: 13.5, weight: 650, colour: HOT }); word(g, "Normal signals", DOTS.x + 10, DOTS.y + half + 19, { size: 13.5, weight: 650, colour: PEN });
    [0, 0.5, 1].forEach((p) => word(g, `${p * 100}%`, x(p), DOTS.y + DOTS.h + 18, { size: 12.5, colour: SOFT, align: p === 0 ? "left" : p === 1 ? "right" : "center" })); word(g, "chance of a problem, says the model", x(0.5), DOTS.y + DOTS.h + 37, { size: 12.5, colour: SOFT, align: "center" });
    for (let i = 0; i < N; i++) { const tx = TREES.x + 12 + (i % TREES.across) * TREES.d, ty = TREES.y + 13 + Math.floor(i / TREES.across) * TREES.d, grow = part(run.now.current, i, 1); g.fillStyle = grow ? "#1f7a4d" : "#e3eaee"; const s = grow ? 0.4 + 0.6 * grow : 1; g.beginPath(); g.moveTo(tx, ty - 10 * s); g.lineTo(tx + 9 * s, ty + 5 * s); g.lineTo(tx - 9 * s, ty + 5 * s); g.fill(); g.fillRect(tx - 1.5, ty + 5 * s, 3, 4 * s); }
    box(g, LOSS.x, LOSS.y, LOSS.w, LOSS.h, 4, PAPER); const lx = (i: number) => LOSS.x + 6 + (i / N) * (LOSS.w - 12), ly = (v: number) => LOSS.y + LOSS.h - 6 - (v / top) * (LOSS.h - 14);
    [[learn.loss, PEN], [learn.newLoss, "#b4620a"]].forEach(([values, colour]) => { const v = values as number[]; g.beginPath(); for (let i = 0; i <= a; i++) i ? g.lineTo(lx(i), ly(v[i])) : g.moveTo(lx(0), ly(v[0])); g.strokeStyle = colour as string; g.lineWidth = 2.2; g.stroke(); dot(g, lx(a), ly(v[a]), 4.5, INK); dot(g, lx(a), ly(v[a]), 3, MARKER); });
  };
  const stations: Station[] = [{ id: "dots", name: `${all} signals it does not learn from`, sub: "each dot is one signal. Good: red to the right, blue to the left", x: 14, y: 104, w: 480 }, { id: "trees", name: "Tree after tree", sub: "each one asks at most five questions", x: 650, y: 104, w: 400, more: "Open how a tree is made" }, { id: "loss", name: "The mistake", sub: "lower is better", x: 650, y: 434, w: 300 }];
  const say = [`It learns from ${learn.signals.toLocaleString("en-GB")} signals of servers and machines.`, "Most dots already move to their side.", "Smaller and smaller corrections.", "New signals from servers and machines work well. Other fields are another story: see “In use”."][phase];
  return (
    <div className="scene learn"><div className="scene-main" ref={run.place}>
      <Stage label={`${trees} trees. ${say}`} paint={paint} moving={run.running} stations={stations} open={run.open} onOpen={run.setOpen} detail={<Made t={t} />}>
        <p className="note" style={{ left: 14, top: 60, width: 560 }}><b style={{ fontSize: 16 }}>{trees} {trees === 1 ? "tree" : "trees"}</b>, {wrong} of {all} dots on the wrong side</p>
        <p className="note" style={{ left: 860, top: 456, width: 326, textAlign: "right" }}><b style={{ color: PEN }}>signals it learns from</b>, <b style={{ color: "#b4620a" }}>new signals</b></p>
      </Stage>
      <ol className="phases-row">{PHASES.map(([name, text], i) => <li key={name} className={i === phase ? "on" : undefined}><button type="button" onClick={() => run.stop([0, 10, 100, N][i])}><strong>{name}</strong><span>{text}</span></button></li>)}</ol>
      <Player playing={run.playing} onPlay={() => { if (!run.playing && run.now.current >= run.last - 0.01) run.go(0, 0); run.setPlaying(!run.playing); }} onStep={(d) => run.stop(trees + d)}>
        <label className="player-time"><span className="sr">Trees</span><input type="range" min={0} max={N} value={trees} aria-valuetext={`${trees} trees`} onChange={(e) => run.stop(+e.target.value)} /></label><strong className="player-round">{trees} of {N} trees</strong>
      </Player>
      <p className="scene-say">{say}</p>
    </div></div>
  );
}
function Made({ t }: { t: Flow }) {
  const best = t.names.map((n, i) => ({ n, u: t.used[i] })).sort((a, b) => b.u - a.u).slice(0, 5), c = t.learn;
  return <><h2>How a tree is made</h2><ol><li>Look which signals are still judged wrong.</li><li>Try many questions about the {t.names.length} numbers.</li><li>Keep the question that separates them best. Then ask the next one, up to five times.</li><li>Every end of the tree gets a small number that corrects the mistake a little.</li></ol>
    <h3>Asked for most often</h3><ul className="bare">{best.map((b) => <li key={b.n}>{plain(b.n).replace(/^./, (x) => x.toUpperCase())}: {b.u} times</li>)}</ul>
    <p>{c.bad.toLocaleString("en-GB")} of the {c.signals.toLocaleString("en-GB")} signals have a problem. So a normal one counts more, and both kinds weigh the same.</p><p className="hint">This method is called gradient boosting. We used XGBoost.</p></>;
}

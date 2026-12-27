/** Scene 2: how the five checks learn what is normal, and how each one gets its limit. */
import { useMemo, useState } from "react";
import { CHECKS } from "../../../../data/packs";
import type { Architecture } from "../../../../data/source";
import { Icon } from "../../../../ui/Icons";
import { HOT, INK, MARKER, PAPER, PEN, RULE, box, css, word } from "../paint";
import { Player, Stage, type Station } from "../Stage";
import { part, useRun } from "../useRun";
import { dot, evidence, line, range } from "./evidence";
import { NAMES, NEEDED, closestOf, type Subject } from "./think";

const BAR = { x: 14, y: 60, w: 1172, h: 26 }, ONCE = { x: 14, w: 250, y: 182, h: 104, step: 154 }, NET = { x: 320, w: 400, y: 184, h: 118, step: 156 }, CURVE = { x: 320, y: 516, w: 400, h: 104 }, SET = { x: 850, w: 336, y: 176, h: 58, step: 92 };
const TEAL = "#0f7f86", MORE = 4;

export function Learning({ s, numbers }: { s: Subject; numbers: Architecture["numbers"] }) {
  const { flow } = s, beat = s.kind === "beat", rounds = flow.rounds, last = rounds.length - 1, END = last + MORE, nets = (["L4", "L5"] as const).map((c) => flow.training[c]), [which, setWhich] = useState("normal");
  const run = useRun({ count: 1, first: 0, end: END, speeds: [5, 5] }), step = Math.min(last, run.phase), round = rounds[step], final = rounds[last], phase = run.phase < 1 ? 0 : run.phase < last ? 1 : run.phase < last + 1 ? 2 : 3;
  const PHASES = [["Divide", "First part to learn, second for the limits, third for the test."], ["Practise", "The two networks try again and again."], ["Keep the best", "The round with the smallest mistake on new examples."], ["Set the limits", beat ? "Find strange beats, with almost no false alarm." : "Just above the strangest calm moment."]] as const;
  const shares = useMemo(() => (s.kind === "beat" ? [0.4, 0.2, 0.4] : [s.pack.info.fitEnd, s.pack.info.testStart - s.pack.info.fitEnd, s.pack.get("value").length - s.pack.info.testStart].map((v, _, a) => v / a.reduce((x, y) => x + y, 0))), [s]);
  /** Scores of the second part, divided by the limit that came out. */
  const tried = useMemo(() => CHECKS.map((c, i) => { const by = (l: ArrayLike<number>) => Array.from(l, (v) => v / s.limits[i]); return { calm: by(flow.tried ? flow.tried[c].calm : s.pack.get(`normal_${c}`)), strange: by(flow.tried ? flow.tried[c].strange : []) }; }), [s]);
  const example = useMemo(() => evidence(s, Math.max(0, s.items.findIndex((i) => i.verdict === "calm"))), [s]), normals = useMemo(() => (s.kind === "beat" ? s.items.filter((_, i) => i % Math.ceil(s.items.length / 40) === 0).map((i) => closestOf(s, i.row)) : []), [s]);
  const lost = useMemo(() => { const all = nets.flatMap((n) => n.new).filter((v) => v > 0); return [Math.log(Math.min(...all)), Math.log(Math.max(...all))] as const; }, [s]);
  const real = flow.real[which], frame = useMemo(() => range(real, ...nets.map((n) => n.drawn[which][last])), [which, s]);

  const paint = (g: CanvasRenderingContext2D, time: number) => {
    const f = run.now.current, t = Math.min(last, f), cutIn = part(f, 0, 0.9), flow1 = run.running ? time : 0;
    let x = BAR.x; shares.forEach((v, i) => { const w = v * BAR.w * cutIn; box(g, x, BAR.y, Math.max(1, w - 4), BAR.h, 4, [PEN, TEAL, "#dfe6ea"][i]); x += v * BAR.w; });
    // the part that is learned from flows into the first two columns, the second part into the limits
    const learnEnd = BAR.x + shares[0] * BAR.w, setEnd = learnEnd + shares[1] * BAR.w, fall = (x1: number, x2: number, to: number, w: number, colour: string) => { g.beginPath(); g.moveTo(x1, BAR.y + BAR.h); g.lineTo(x2, BAR.y + BAR.h); g.bezierCurveTo(x2, 125, to + w, 110, to + w, 142); g.lineTo(to, 142); g.bezierCurveTo(to, 110, x1, 125, x1, BAR.y + BAR.h); g.fillStyle = colour; g.fill(); };
    if (cutIn >= 1) { fall(BAR.x, learnEnd - 4, ONCE.x, NET.x + NET.w - ONCE.x, css([29, 87, 196], phase < 3 ? 0.13 : 0.06)); fall(learnEnd, setEnd - 4, SET.x, SET.w, css([15, 127, 134], phase === 3 ? 0.2 : 0.07)); }
    // three checks need no rounds
    for (let i = 0; i < 3; i++) { const y = ONCE.y + i * ONCE.step, d = part(f, 0.4 + i * 0.4, 1.6); if (i === 1 && normals.length) { box(g, ONCE.x, y, ONCE.w, ONCE.h, 3, PAPER); const r = range(...normals); normals.slice(0, Math.ceil(normals.length * d)).forEach((n) => line(g, n, r, ONCE.x, y, ONCE.w, ONCE.h, css([29, 87, 196], 0.22), 1.2)); } else example.minis[i](g, ONCE.x, y, ONCE.w, ONCE.h, d); }
    // the two networks, round after round
    nets.forEach((n, i) => {
      const y = NET.y + i * NET.step, a = n.drawn[which][Math.floor(t)], b = n.drawn[which][Math.min(last, Math.floor(t) + 1)], u = t % 1, now = a.map((v, j) => v + (b[j] - v) * u);
      box(g, NET.x, y, NET.w, NET.h, 4, PAPER); line(g, real, frame, NET.x, y, NET.w, NET.h, "#7d8f9e", 4); line(g, now, frame, NET.x, y, NET.w, NET.h, i ? "#b4620a" : PEN, 2);
      if (run.running && f > 1 && f < last) { const s = (flow1 * 1.4 + i * 0.4) % 1, side = NET.x + NET.w + 14; g.strokeStyle = RULE; g.lineWidth = 5; g.beginPath(); g.moveTo(side - 10, y + 14); g.bezierCurveTo(side + 14, y + 14, side + 14, y + NET.h - 14, side - 10, y + NET.h - 14); g.stroke(); dot(g, side - 10 + 18 * Math.sin(Math.PI * s), y + 14 + (NET.h - 28) * (1 - s), 4, HOT); }
    });
    box(g, CURVE.x, CURVE.y, CURVE.w, CURVE.h, 4, PAPER);
    const cx = (r: number) => CURVE.x + 6 + (r / final) * (CURVE.w - 12), cy = (v: number) => CURVE.y + CURVE.h - 8 - ((Math.log(Math.max(1e-9, v)) - lost[0]) / (lost[1] - lost[0] || 1)) * (CURVE.h - 18), at = rounds[Math.floor(t)] + ((rounds[Math.min(last, Math.floor(t) + 1)] - rounds[Math.floor(t)]) * (t % 1));
    nets.forEach((n, i) => { const c = i ? "#b4620a" : PEN; g.beginPath(); n.new.forEach((v, r) => { if (r + 1 > at) return; r ? g.lineTo(cx(r + 1), cy(v)) : g.moveTo(cx(1), cy(v)); }); g.strokeStyle = c; g.lineWidth = 2; g.stroke(); if (phase >= 2) { dot(g, cx(n.kept), cy(n.new[n.kept - 1]), 7, INK); dot(g, cx(n.kept), cy(n.new[n.kept - 1]), 5, MARKER); } });
    // the limits
    const go = part(f, last + 1, 2.2), scale = (r: number) => SET.x + 6 + (r <= 1 ? r * 0.62 : 0.62 + 0.38 * (1 - 1 / r)) * (SET.w - 12);
    tried.forEach((row, i) => {
      const y = SET.y + i * SET.step, on = part(go, i * 0.12, 0.45); box(g, SET.x, y, SET.w, SET.h, 4, PAPER); if (go <= 0) return;
      const each = Math.max(1, Math.floor(row.calm.length / 260)); row.calm.forEach((r, j) => { if ((j % each && j < row.calm.length - 12) || !Number.isFinite(r)) return; dot(g, scale(r * on), y + 9 + ((j * 7) % 19) * ((beat ? 0.42 : 1) * (SET.h - 18)) / 19, 1.9, css([29, 87, 196], 0.5)); });
      row.strange.forEach((r, j) => dot(g, scale(r * on), y + SET.h - 7 - ((j * 7) % 19) * (0.38 * (SET.h - 16)) / 19, 1.9, css([200, 32, 47], 0.6)));
      const slide = part(go, 0.45 + i * 0.1, 0.15); if (slide > 0) { const lx = SET.x + SET.w - (SET.x + SET.w - scale(1)) * slide; g.fillStyle = INK; g.fillRect(lx - 1, y - 4, 2.4, SET.h + 8); if (slide >= 1) word(g, "limit", lx + 5, y - 3, { size: 11.5, weight: 650 }); }
    });
  };

  const c = flow.count, stations: Station[] = [
    { id: "time", name: "One recording, divided by time", x: 14, w: 300, sub: beat ? "learn, set the limits, test" : "learn, set the limits, test. Labelled problems are left out while it learns" }, { id: "once", name: "Three checks learn at once", x: 14, y: 128, w: 260 },
    { id: "nets", name: "Two networks practise", x: 320, y: 128, w: 300, more: "Open how a network practises" }, { id: "limits", name: "Every check gets a limit", x: 850, y: 128, w: 280, more: "Open how the limits are set" }];
  const say = [`Only normal examples are used to learn: ${c.learn} of them.`, `Round ${round}. The coloured line comes closer to the real one.`, `The best rounds were ${nets[0].kept} and ${nets[1].kept}. Those weights are kept.`, beat ? "Blue: normal beats. Red: strange ones. The limit goes between them, as well as it can." : "Every dot is a calm moment. The limit is the highest one."][phase];
  const learnt = beat ? ["What is a usual height, width and time?", `Keeps all ${c.learn} normal beats`, "How do normal beats lie together?"] : ["What is the usual range?", "The same time on the last 7 days", "How fast does a moment stand alone?"];
  const jump = (to: number) => run.stop([0.95, 1, last + 0.5, END - 0.01][to]);
  return (
    <div className="scene learn"><div className="scene-main" ref={run.place}>
      <Stage label={`${PHASES[phase][0]}: ${PHASES[phase][1]} ${say}`} paint={paint} moving={run.running} stations={stations} open={run.open} onOpen={run.setOpen} detail={run.open === "nets" ? <Practise s={s} numbers={numbers} /> : <Limits s={s} />}>
        {[0, 1, 2].map((i) => <p key={i} className="note" style={{ left: ONCE.x, top: ONCE.y - 32 + i * ONCE.step, width: 262 }}><b style={{ fontSize: 13.5 }}>{NAMES[i]}</b><br />{learnt[i]}</p>)}
        {[3, 4].map((k, i) => <p key={k} className="note" style={{ left: NET.x, top: NET.y - 32 + i * NET.step, width: 400 }}><b style={{ fontSize: 13.5, color: i ? "#b4620a" : PEN }}>{NAMES[k]}</b><br />{beat ? "draws the beat again" : "says the next value"}, grey is real</p>)}
        <p className="note" style={{ left: CURVE.x, top: CURVE.y - 34, width: 400 }}><b style={{ fontSize: 13.5 }}>Mistake on new examples</b><br />lower is better, one step for each round</p>
        {beat && <div className="switch" style={{ left: 530, top: 128 }} role="group" aria-label="Which beat to draw">{[["normal", "Normal beat"], ["strange", "Strange beat"]].map(([id, name]) => <button key={id} type="button" aria-pressed={which === id} onClick={() => setWhich(id)}>{name}</button>)}</div>}
        {NAMES.map((n, i) => <p key={n} className="note" style={{ left: SET.x, top: SET.y - 21 + i * SET.step, width: 200 }}><b style={{ fontSize: 13.5 }}>{n}</b></p>)}
      </Stage>
      <ol className="phases-row">{PHASES.map(([name, text], i) => <li key={name} className={i === phase ? "on" : undefined}><button type="button" onClick={() => jump(i)}><strong>{name}</strong><span>{text}</span></button></li>)}</ol>
      <Player playing={run.playing} onPlay={() => { if (!run.playing && run.now.current >= run.last - 0.01) run.go(0, 0); run.setPlaying(!run.playing); }} onStep={(d) => run.stop(run.phase + d)}>
        <label className="player-time"><span className="sr">Step of the training</span><input type="range" min={0} max={END - 1} value={run.phase} aria-valuetext={phase === 3 ? "Setting the limits" : `Round ${round}`} onChange={(e) => run.stop(+e.target.value + (+e.target.value === END - 1 ? 0.99 : 0))} /></label>
        <strong className="player-round">{phase === 3 ? "Limits" : `Round ${round} of ${final}`}</strong>
      </Player>
      <p className="scene-say">{which === "strange" && phase < 3 ? "It never practised with strange beats. So this drawing stays wrong, and that is the point." : say}</p>
      <details className="key"><summary><Icon name="help" />A repeated training</summary><div><small>The first training saved no pictures. So we trained the two networks again, with the same settings and the same start. The results are almost the same. The app uses the networks of the first training.{beat && " Between the first rounds and the last ones, some rounds are skipped here."}</small></div></details>
    </div></div>
  );
}

function Practise({ s, numbers }: { s: Subject; numbers: Architecture["numbers"] }) {
  const beat = s.kind === "beat", c = s.flow.count, n = (k: string) => numbers[k]?.text ?? "";
  return <><h2>One round of practice</h2><ol><li>{beat ? "The network gets a normal beat and must draw it again, through only 8 numbers." : "The network gets 127 values and must say the next one."}</li><li>The gap between its answer and the real one is the mistake.</li><li>Every weight moves a little, so that the mistake gets smaller.</li><li>After all examples, one round is over. It is then tried on normal examples it did not learn from.</li></ol>
    <dl className="who"><div><dt>Simple network</dt><dd>{n(beat ? "size_beat_dense" : "size_dense")} weights</dd></div><div><dt>Pattern network</dt><dd>{n(beat ? "size_beat_cnn" : "size_tcn")} weights</dd></div>{!beat && <><div><dt>To learn from</dt><dd>{c.learn.toLocaleString("en-GB")} moments</dd></div><div><dt>To choose the round</dt><dd>{c.check.toLocaleString("en-GB")} moments</dd></div></>}{beat && <div><dt>Left out</dt><dd>{c.leftOut} strange beats of the first part</dd></div>}<div><dt>Method</dt><dd>Adam, {s.flow.rounds.at(-1)} rounds</dd></div></dl>
    <p>{beat ? "It never sees a strange beat. That is why strange beats come out wrong later." : "It only sees calm times. That is why a problem surprises it later."}</p></>;
}
function Limits({ s }: { s: Subject }) {
  const c = s.flow.count;
  return <><h2>Where the limits come from</h2>{s.kind === "beat"
    ? <><p>The second part of the recording has {c.calm} normal and {c.strange} strange beats. Every check gives each of them a score.</p><ol><li>Try every possible limit.</li><li>Allow at most one false alarm for 200 normal beats.</li><li>Take the limit that finds the strange beats best.</li></ol><p className="hint">So for heartbeats the doctors’ marks help to set the limits. The networks never see them.</p></>
    : <><p>The second part has {c.calm.toLocaleString("en-GB")} calm moments. Every check gives each of them a score. The highest one becomes the limit.</p><p className="hint">No labelled problem helps here. So it would work in the same way for a new machine where nothing ever broke.</p></>}
    <p>Each check has its own scale. That is why each one needs its own limit. Later, {NEEDED} of 5 must be over it.</p></>;
}

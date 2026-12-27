/** Scene 1: one beat, or one place in a series, goes to five checks. Two of them must agree. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLoad } from "../../../../data";
import { BEAT, BEFORE } from "../../../../engine/score";
import { clock, day, hour, pointTime } from "../../../../engine/alerts";
import { Icon } from "../../../../ui/Icons";
import { HOT, INK, LINES, MARKER, PAPER, PEN, SOFT, box, css, drops, heat, picture, pipe, word, type Pipe } from "../paint";
import { Player, Plus, Stage, type Station } from "../Stage";
import { SPEED_NAMES, part, useRun } from "../useRun";
import { VERDICTS, nextOf, type Verdict } from "../seanet/think";
import { Detail } from "./Details";
import { evidence, line, range } from "./evidence";
import { NAMES, NEEDED, SHOWN, meet, modelOf, type Subject } from "./think";

const SPEEDS = [0.35, 0.8, 2.6], STRIP = { x: 160, y: 58, w: 1030, h: 22 }, NEAR = { x: 160, y: 158, w: 250, h: 118 }, ONE = { x: 160, y: 364, w: 250, h: 176 };
const LANE = { x: 474, y: 112, w: 398, h: 100, step: 107 }, MINI = { x: 484, w: 204, h: 58, dy: 34 }, METER = { x: 704, w: 156, dy: 52 }, TUBE = { x: 930, y: 226, w: 58, h: 300 };
/** The bar reaches the middle at the limit. Above it the scale gets smaller and smaller, so that every score fits. */
const bar = (r: number) => (r <= 1 ? r / 2 : 1 - 0.5 / r);
export const rate = (r: number) => (r >= 10 ? Math.round(r) : r.toFixed(r > 0.95 && r < 1.05 ? 2 : 1));

export interface Choice { id: string; text: string }
export function InUse({ choices }: { choices: Choice[] }) {
  const [name, setName] = useState(choices[Math.min(1, choices.length - 1)].id), { value, error, busy } = useLoad(() => meet(name).then((subject) => ({ name, subject })), [name]);
  const ready = value?.name === name && !busy, at = useRef(0), [wanted, setWanted] = useState<{ k: number; n: number } | null>(null), verdicts = value?.subject.items.map((i) => i.verdict) ?? [];
  const count = (v: Verdict) => (ready ? verdicts.filter((x) => x === v).length : 0);
  return (
    <div className="scene">
      <div className="tray" role="group" aria-label="Choose what to watch">
        {choices.length > 1 && <><h3>Known persons</h3><ul>{choices.map((c) => <li key={c.id}><button type="button" aria-pressed={c.id === name} onClick={() => { setName(c.id); setWanted(null); }}><span>{c.text}</span></button></li>)}</ul></>}
        <h3>Jump to</h3>
        <ul>{(Object.keys(VERDICTS) as Verdict[]).map((v) => <li key={v}><button type="button" className={`jump ${v}`} disabled={!count(v)} onClick={() => setWanted((w) => ({ k: nextOf(verdicts, v, at.current), n: (w?.n ?? 0) + 1 }))}><span>{VERDICTS[v]}</span><b>{ready ? count(v) : "…"}</b></button></li>)}</ul>
      </div>
      {value ? <Running key={value.name} s={value.subject} wanted={wanted} at={at} waiting={!ready} /> : <p className={error ? "warn" : "scene-wait"}>{error ?? "Loading the checks…"}</p>}
      {value && error && <p className="warn">{error}</p>}
    </div>
  );
}

function Running({ s, wanted, at, waiting }: { s: Subject; wanted: { k: number; n: number } | null; at: React.RefObject<number>; waiting: boolean }) {
  const beat = s.kind === "beat", thing = beat ? "beat" : "moment", first = useMemo(() => Math.max(0, s.items.findIndex((i) => i.verdict === "found") - 1), [s]);
  const PHASES = [["Take", beat ? "One beat is cut out." : "One moment, and what came before."], ["Look", "Five checks look, each in its own way."], ["Score", "Is the score over the limit?"], ["Vote", "Two checks must agree."], ["Answer", beat ? "Strange beat, or not." : "Problem, or not."]] as const;
  const run = useRun({ count: s.items.length, first, end: PHASES.length, speeds: SPEEDS, waiting }), { k, phase, open } = run, item = s.items[k], seen = useMemo(() => evidence(s, k), [s, k]), [real, setReal] = useState(true);
  at.current = k;
  useEffect(() => { if (wanted && wanted.k >= 0) { run.setPlaying(false); run.go(wanted.k, run.last); } }, [wanted?.n]);
  const strip = useMemo(() => { const cells = Math.min(1030, s.strip.length), v = new Float32Array(cells); s.strip.forEach((r, i) => { const c = Math.floor((i / s.strip.length) * cells); v[c] = Math.max(v[c], r); }); return picture(v.map((r) => bar(r)), 1, cells, heat); }, [s]);
  const start = s.kind === "point" ? s.pack.info.testStart : 0, total = s.strip.length, sx = (row: number) => STRIP.x + ((row - start) / total) * STRIP.w;
  const spot = (row: number) => (s.kind === "beat" ? clock(s.pack.get<Int32Array>("sample")[row] / s.pack.info.rate) : `${day(pointTime(s.pack.info, row))}, ${hour(pointTime(s.pack.info, row))}`);
  /** The neighbours: three seconds, or six times the part below. */
  const near = useMemo(() => {
    if (s.kind === "beat") { const all = s.pack.get<Int16Array>("signal"), mid = s.pack.get<Int32Array>("sample")[item.row], from = Math.max(0, Math.min(all.length - 1260, mid - 630)); return { line: Float32Array.from(all.subarray(from, from + 1260)), a: (mid - BEFORE - from) / 1260, b: (mid - BEFORE + BEAT - from) / 1260 }; }
    const v = s.pack.get("value"), n = SHOWN * 6, from = Math.max(0, Math.min(v.length - n, item.row - Math.round(n * 0.7))); return { line: v.slice(from, from + n), a: (item.row - SHOWN - from) / n, b: (item.row + 1 - from) / n };
  }, [s, k]);
  const hit = item.votes >= NEEDED, hot = item.ratio.map((r) => r > 1), order = item.ratio.map((_, i) => hot.slice(0, i).filter(Boolean).length);

  const paint = (g: CanvasRenderingContext2D, time: number) => {
    const f = run.now.current, flow = run.running ? time : 0.3;
    g.imageSmoothingEnabled = false; g.drawImage(strip, STRIP.x, STRIP.y, STRIP.w, STRIP.h); g.imageSmoothingEnabled = true; box(g, STRIP.x, STRIP.y, STRIP.w, STRIP.h, 2, undefined, "#8fa5b7");
    if (real) { g.fillStyle = INK; if (s.kind === "beat") s.items.forEach((i) => { if (i.verdict === "found" || i.verdict === "missed") g.fillRect(sx(i.row), STRIP.y + STRIP.h + 3, 1.2, 3); }); else for (const [a, b] of s.pack.info.windows) if (b >= start) g.fillRect(sx(Math.max(a, start)), STRIP.y + STRIP.h + 3, Math.max(2, sx(b) - sx(Math.max(a, start))), 3); }
    const mx = sx(item.row + 0.5), pull = part(f, 0, 0.35);
    // out of the recording, then out of its neighbours
    const funnel = (x1: number, x2: number, y: number, to: { x: number; y: number; w: number }, by: number) => { g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.lineTo(x2 + (to.x + to.w - x2) * by, y + (to.y - y) * by); g.lineTo(x1 + (to.x - x1) * by, y + (to.y - y) * by); g.closePath(); g.fillStyle = css([255, 225, 74], 0.32); g.fill(); };
    funnel(mx - 2, mx + 2, STRIP.y + STRIP.h, NEAR, pull); box(g, mx - 3, STRIP.y - 4, 6, STRIP.h + 8, 2, undefined, INK, 1.8);
    box(g, NEAR.x, NEAR.y, NEAR.w, NEAR.h, 3, PAPER);
    const wa = NEAR.x + Math.max(0, near.a) * NEAR.w, wb = NEAR.x + Math.min(1, near.b) * NEAR.w;
    line(g, near.line, range(near.line), NEAR.x, NEAR.y, NEAR.w, NEAR.h, PEN, 1.2, part(f, 0.05, 0.4));
    if (f > 0.4) { g.fillStyle = css([255, 225, 74], 0.4); g.fillRect(wa, NEAR.y, wb - wa, NEAR.h); g.strokeStyle = INK; g.lineWidth = 1.4; g.strokeRect(wa, NEAR.y, wb - wa, NEAR.h); funnel(wa, wb, NEAR.y + NEAR.h, ONE, part(f, 0.45, 0.3)); }
    box(g, ONE.x, ONE.y, ONE.w, ONE.h, 4, PAPER, f > 0.7 ? "#8fa5b7" : undefined, 1.2);
    if (beat) { g.fillStyle = LINES; g.fillRect(ONE.x + (BEFORE / BEAT) * ONE.w, ONE.y, 1, ONE.h); }
    line(g, seen.line, range(seen.line), ONE.x, ONE.y, ONE.w, ONE.h, PEN, 2, part(f, 0.6, 0.38));
    if (!beat && f > 0.95) { g.fillStyle = MARKER; g.fillRect(ONE.x + ONE.w - 4, ONE.y, 4, ONE.h); g.strokeStyle = INK; g.lineWidth = 0.8; g.strokeRect(ONE.x + ONE.w - 4, ONE.y, 4, ONE.h); }
    // to the five checks
    item.ratio.forEach((r, i) => {
      const y = LANE.y + i * LANE.step, way: Pipe = [ONE.x + ONE.w, ONE.y + ONE.h / 2, LANE.x, y + LANE.h / 2], go = f >= 0.9, look = part(f, 1.05 + i * 0.08, 0.55), full = part(f, 2.02 + i * 0.1, 0.45), red = hot[i] && full >= 1;
      pipe(g, way, go ? 6 : 4, go ? "#c4d6ef" : "#e4ecf2"); if (run.running && f >= 0.9 && f < 2) drops(g, way, flow * 0.8 + i * 0.13, PEN, 2.8, 4);
      box(g, LANE.x, y, LANE.w, LANE.h, 8, "#fff", red ? HOT : "#8fa5b7", red ? 2 : 1.2);
      seen.minis[i](g, MINI.x, y + MINI.dy, MINI.w, MINI.h, look);
      // score against limit
      const my = y + METER.dy, mid = METER.x + METER.w / 2;
      box(g, METER.x, my, METER.w, 13, 4, "#e8eef2"); if (full > 0) box(g, METER.x, my, Math.max(3, bar(r) * METER.w * full), 13, 4, r * full > 1 ? HOT : PEN);
      g.fillStyle = INK; g.fillRect(mid - 1, my - 5, 2, 23); word(g, "limit", mid, my - 9, { size: 11, colour: SOFT, align: "center" });
      if (full >= 1) word(g, `${rate(r)} × the limit`, METER.x, my + 31, { size: 12.5, weight: 650, colour: red ? HOT : INK });
      // the vote
      const out: Pipe = [LANE.x + LANE.w, y + LANE.h / 2, TUBE.x, TUBE.y + TUBE.h - 30 - order[i] * 58]; pipe(g, out, red && f >= 3 ? 6 : 3, red && f >= 3 ? "#f0b7ae" : "#e4ecf2");
      const fly = part(f, 3 + order[i] * 0.12, 0.45);
      if (hot[i] && f >= 3) { const t = fly * fly * (3 - 2 * fly), [x1, y1, x2, y2] = out, u = 1 - t, m = (x1 + x2) / 2, bx = u ** 3 * x1 + 3 * u * u * t * m + 3 * u * t * t * m + t ** 3 * (x2 + TUBE.w / 2), by = u ** 3 * y1 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y2; g.beginPath(); g.arc(bx, by, 21, 0, 7); g.fillStyle = HOT; g.fill(); word(g, "Yes", bx, by + 5, { size: 14, weight: 700, colour: "#fff", align: "center" }); }
    });
    // the tube of votes
    g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(TUBE.x, TUBE.y - 6); g.lineTo(TUBE.x, TUBE.y + TUBE.h - 12); g.arcTo(TUBE.x, TUBE.y + TUBE.h, TUBE.x + 14, TUBE.y + TUBE.h, 14); g.lineTo(TUBE.x + TUBE.w - 14, TUBE.y + TUBE.h); g.arcTo(TUBE.x + TUBE.w, TUBE.y + TUBE.h, TUBE.x + TUBE.w, TUBE.y + TUBE.h - 14, 14); g.lineTo(TUBE.x + TUBE.w, TUBE.y - 6); g.stroke();
    const need = TUBE.y + TUBE.h - 1 - NEEDED * 58; g.setLineDash([6, 4]); g.strokeStyle = HOT; g.beginPath(); g.moveTo(TUBE.x - 10, need); g.lineTo(TUBE.x + TUBE.w + 10, need); g.stroke(); g.setLineDash([]);
    const last: Pipe = [TUBE.x + TUBE.w + 2, need + 30, 1052, 390]; pipe(g, last, f >= 4 ? 7 : 4, f >= 4 ? (hit ? "#f0b7ae" : "#b7c6d4") : "#e4ecf2"); if (run.running && f >= 3.8) drops(g, last, flow * 1.2, hit ? HOT : INK, 3, 3);
  };

  const answered = phase >= 4, who = NAMES.filter((_, i) => hot[i]), stations: Station[] = [
    { id: "all", name: beat ? "The last part of the recording" : "The part for the test", sub: beat ? `${s.items.length} beats. The checks never learned from them` : "The checks never learned from it", x: 160, w: 420 },
    { id: "near", name: beat ? `At ${spot(item.row)}` : spot(item.row), sub: beat ? "with its neighbours" : "with the days or hours around it", x: 160, y: 118, w: 260 },
    { id: "one", name: beat ? "One beat" : "One moment", sub: beat ? "0.8 seconds" : `after the ${SHOWN - 1} readings before it`, x: 160, y: 324, w: 250, more: `Open how a ${thing} is prepared` },
    { id: "checks", name: "Five checks", x: LANE.x, y: 88, w: 200 }, { id: "votes", name: "Votes", sub: `${NEEDED} are needed`, x: TUBE.x - 6, y: 176, w: 100, more: "Open why two must agree" }, { id: "answer", name: "Answer", x: 1056, y: 318, w: 140 }];
  const say = !answered ? `${PHASES[phase][0]}: ${PHASES[phase][1]}` : { found: `Found. ${item.votes} of 5 checks agree.`, missed: item.votes ? `Missed. Only ${who[0]} noticed it, and one vote is not enough.` : "Missed. No check noticed it.", false: `False alarm. ${item.votes} checks agree, but nothing is marked here.`, calm: item.votes ? `Calm. ${who[0]} alone was over its limit. One vote is not enough.` : "Calm. No score is over its limit." }[item.verdict];
  return (
    <div className="scene-main votes-scene" ref={run.place} aria-busy={waiting}>
      <Stage label={`One ${thing} on its way through five checks. ${say}`} paint={paint} moving={run.running} stations={stations} open={open} onOpen={run.setOpen} detail={open ? <Detail id={open} s={s} k={k} seen={seen} /> : null}>
        {NAMES.map((name, i) => <div key={name} className="lane-name" style={{ left: LANE.x + 10, top: LANE.y + 5 + i * LANE.step, width: LANE.w - 16 }}><strong>{name}</strong><span>{modelOf(i, s.kind)}</span><button type="button" className="plus" aria-label={`Open the check “${name}”`} title={`Open the check “${name}”`} onClick={() => run.setOpen(`check${i}`)}><Plus /></button></div>)}
        {NAMES.map((_, i) => <p key={i} className="note" style={{ left: MINI.x, top: LANE.y + i * LANE.step + MINI.dy - 11, width: 210, fontSize: 10.5, lineHeight: 1 }}>{seen.notes[i]}</p>)}
        <div className="answers"><dl>
          <div className={answered && hit ? "yes" : ""}><dt>Problem?</dt><dd>{answered ? (hit ? "Yes" : "No") : "…"}</dd></div>
          <div className={answered && hit ? "yes" : ""}><dt>{beat ? "Which beat?" : "When?"}</dt><dd>{!answered ? "…" : hit ? (item.from === item.to ? spot(item.row) : `${spot(item.from)} to ${spot(item.to)}`) : "Nothing to mark"}</dd></div>
          <div><dt>Who says so?</dt><dd>{!answered ? "…" : who.length === 5 ? "All five" : who.join(", ") || "Nobody"}</dd></div></dl>
          {answered && real && <p className={`verdict ${item.verdict}`}>{VERDICTS[item.verdict]}</p>}
        </div>
      </Stage>
      <ol className="phases-row five">{PHASES.map(([name, text], i) => <li key={name} className={i === phase ? "on" : undefined}><button type="button" onClick={() => run.stop(i + 0.99)}><strong>{name}</strong><span>{text}</span></button></li>)}</ol>
      <p className="scene-say"><strong>{spot(item.row)}</strong> {say}</p>
      <Player playing={run.playing} onPlay={run.toggle} onStep={(d) => { run.setPlaying(false); run.go(k + d, run.last); }}>
        <label className="player-time"><span className="sr">{beat ? "Beat" : "Place"}</span><input type="range" min={0} max={s.items.length - 1} value={k} aria-valuetext={`${thing} ${k + 1} of ${s.items.length}, ${spot(item.row)}`} onChange={(e) => run.go(+e.target.value)} /></label>
        <span className="player-speed" role="group" aria-label="Speed">{SPEED_NAMES.map((name, i) => <button key={name} type="button" aria-pressed={i === run.speed} onClick={() => run.setSpeed(i)}>{name}</button>)}</span>
        <label className="check"><input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} />{beat ? "Show the doctors’ marks" : "Show the true answers"}</label>
      </Player>
      <details className="key"><summary><Icon name="help" />How to read it</summary><div><ul className="legend"><li><i className="legend-heat" />low to high score</li><li><i style={{ background: MARKER, outline: `1px solid ${INK}` }} />the {thing} we look at</li><li><i style={{ background: PEN }} />under the limit</li><li><i style={{ background: HOT }} />over the limit</li></ul><small>{beat ? "Black marks under the top strip: strange beats, marked by two heart doctors. This is no medical tool." : "Black marks under the top strip: problems marked by people. The player goes to every place where a check spoke up, to every marked problem, and to some calm moments. Moments close together count as one place."} The top strip shows the second highest score, because two checks must agree. A bar in the middle is exactly at the limit.</small></div></details>
    </div>
  );
}

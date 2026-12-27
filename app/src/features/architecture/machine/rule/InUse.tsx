/** The compressor film: motor, share of the last hour, limit, clock, warning. */
import { useMemo, useState } from "react";
import { day, hour } from "../../../../engine/alerts";
import { Icon } from "../../../../ui/Icons";
import { HOT, INK, MARKER, PAPER, PEN, RULE, SOFT, box, css, drops, heat, picture, pipe, word, type Pipe } from "../paint";
import { Player, Stage, type Station } from "../Stage";
import { Op, Term } from "../Terms";
import { SPEED_NAMES, useRun } from "../useRun";
import { HOUR, inReport, type Found } from "./think";

const STRIP = { x: 160, y: 58, w: 1030, h: 22 }, MOTOR = { x: 160, y: 156, w: 270, h: 150 }, RING = { x: 590, y: 232, r: 76 }, CLOCK = { x: 850, y: 232, r: 58 }, PAST = { x: 160, y: 402, w: 850, h: 210 }, DAYS = 2;
const SPEEDS = [3, 9, 40];

export function InUse({ r }: { r: Found }) {
  const { time, value } = r, near = (t: number) => { const i = time.findIndex((v) => v >= t); return i < 0 ? time.length - 1 : i; }, leak = r.warnings.find((w) => inReport(r, w))!, calm = near(Date.UTC(2020, 3, 8, 12));
  const run = useRun({ count: time.length, first: near(leak.since - 5 * HOUR), end: 1, speeds: SPEEDS }), { k } = run, [real, setReal] = useState(true);
  const now = time[k], share = value[k], over = r.over[k], warning = over >= r.hours ? r.warnings.find((w) => now >= w.raised && now <= w.until) : undefined, reported = now >= r.report.start && now <= r.report.end;
  const strip = useMemo(() => { const n = 1030, v = new Float32Array(n), t0 = time[0], all = time.at(-1)! - t0; time.forEach((t, i) => { const c = Math.min(n - 1, Math.floor(((t - t0) / all) * n)); v[c] = Math.max(v[c], value[i]); }); return picture(v.map((x) => x / 100), 1, n, heat); }, [r]);
  const sx = (t: number) => STRIP.x + ((t - time[0]) / (time.at(-1)! - time[0])) * STRIP.w;
  const motor = useMemo(() => { const { start, step, low, high } = r.motor, end = Math.floor((now - start) / step), n = Math.round(HOUR / step); return Array.from({ length: n }, (_, i) => [low[end - n + 1 + i], high[end - n + 1 + i]]); }, [k]), strongest = useMemo(() => r.motor.high.reduce((a, b) => (b > a ? b : a), 0), [r]);

  const paint = (g: CanvasRenderingContext2D, clock: number) => {
    g.imageSmoothingEnabled = false; g.drawImage(strip, STRIP.x, STRIP.y, STRIP.w, STRIP.h); g.imageSmoothingEnabled = true; box(g, STRIP.x, STRIP.y, STRIP.w, STRIP.h, 2, undefined, "#8fa5b7");
    if (real) { g.fillStyle = INK; g.fillRect(sx(r.report.start), STRIP.y + STRIP.h + 3, sx(r.report.end) - sx(r.report.start), 4); }
    for (const w of r.warnings) { g.fillStyle = HOT; g.beginPath(); g.moveTo(sx(w.raised), STRIP.y - 2); g.lineTo(sx(w.raised) - 5, STRIP.y - 10); g.lineTo(sx(w.raised) + 5, STRIP.y - 10); g.fill(); }
    box(g, sx(now) - 2, STRIP.y - 4, 4, STRIP.h + 8, 1, MARKER, INK, 1);
    // the motor
    box(g, MOTOR.x, MOTOR.y, MOTOR.w, MOTOR.h, 4, PAPER); const step = MOTOR.w / motor.length;
    motor.forEach(([a, b], i) => { if (!Number.isFinite(b)) return; const y = (v: number) => MOTOR.y + MOTOR.h - 6 - (v / strongest) * (MOTOR.h - 14); g.fillStyle = PEN; g.fillRect(MOTOR.x + i * step + 1, y(b), step - 2, Math.max(2, y(a) - y(b))); });
    // the pipes
    const hot = share > r.limit, p1: Pipe = [MOTOR.x + MOTOR.w, RING.y, RING.x - RING.r - 14, RING.y], p2: Pipe = [RING.x + RING.r + 14, RING.y, CLOCK.x - CLOCK.r - 12, CLOCK.y], p3: Pipe = [CLOCK.x + CLOCK.r + 12, CLOCK.y, 1050, 392];
    pipe(g, p1, 7, "#c4d6ef"); pipe(g, p2, 7, hot ? "#f0b7ae" : "#e4ecf2"); pipe(g, p3, 7, warning ? "#f0b7ae" : "#e4ecf2");
    if (run.running) { drops(g, p1, clock * 0.8, PEN, 3, 3); if (hot) drops(g, p2, clock * 0.8, HOT, 3, 3); if (warning) drops(g, p3, clock * 0.8, HOT, 3, 4); }
    // the share of the hour, as a clock face
    const arc = (x: number, y: number, rad: number, part: number, wide: number, colour: string) => { g.beginPath(); g.arc(x, y, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.0001, part)); g.strokeStyle = colour; g.lineWidth = wide; g.stroke(); };
    arc(RING.x, RING.y, RING.r, 1, 20, "#e8eef2"); arc(RING.x, RING.y, RING.r, share / 100, 20, hot ? HOT : PEN);
    const a = -Math.PI / 2 + (Math.PI * 2 * r.limit) / 100; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(RING.x + Math.cos(a) * (RING.r - 15), RING.y + Math.sin(a) * (RING.r - 15)); g.lineTo(RING.x + Math.cos(a) * (RING.r + 17), RING.y + Math.sin(a) * (RING.r + 17)); g.stroke(); word(g, `limit ${r.limit}%`, RING.x + Math.cos(a) * (RING.r + 22) + 4, RING.y + Math.sin(a) * (RING.r + 22) + 14, { size: 12.5, weight: 650 });
    word(g, `${Math.round(share)}%`, RING.x, RING.y + 8, { size: 32, weight: 700, align: "center", colour: hot ? HOT : INK }); word(g, "at work", RING.x, RING.y + 27, { size: 12, colour: SOFT, align: "center" });
    // for how long
    arc(CLOCK.x, CLOCK.y, CLOCK.r, 1, 13, "#e8eef2"); if (over >= 0) arc(CLOCK.x, CLOCK.y, CLOCK.r, Math.min(1, over / r.hours), 13, over >= r.hours ? HOT : "#e26826");
    word(g, over < 0 ? "0 min" : over < 1 ? `${Math.round(over * 60)} min` : `${over < 10 ? over.toFixed(1) : Math.round(over)} h`, CLOCK.x, CLOCK.y + 7, { size: 22, weight: 700, align: "center" });
    // the last two days
    const t0 = now - DAYS * 24 * HOUR, x = (t: number) => PAST.x + ((t - t0) / (DAYS * 24 * HOUR)) * PAST.w, y = (v: number) => PAST.y + PAST.h - 4 - (v / 100) * (PAST.h - 10);
    box(g, PAST.x, PAST.y, PAST.w, PAST.h, 4, PAPER); g.save(); g.beginPath(); g.rect(PAST.x, PAST.y, PAST.w, PAST.h); g.clip();
    if (real) { g.fillStyle = css([20, 40, 60], 0.1); g.fillRect(x(r.report.start), PAST.y, x(r.report.end) - x(r.report.start), PAST.h); if (x(r.report.end) > PAST.x && x(r.report.start) < PAST.x + PAST.w) word(g, "leak reported", Math.max(PAST.x + 6, x(r.report.start) + 6), PAST.y + 16, { size: 12, weight: 650 }); }
    g.strokeStyle = RULE; g.lineWidth = 1; for (let d = Math.ceil(t0 / (6 * HOUR)); d * 6 * HOUR < now; d++) { const at = d * 6 * HOUR; g.beginPath(); g.moveTo(x(at), PAST.y); g.lineTo(x(at), PAST.y + PAST.h); g.stroke(); }
    let i = k; while (i > 0 && time[i - 1] > t0) i--; if (i) i--;
    for (let j = i; j < k; j++) { if (time[j + 1] - time[j] > HOUR) continue; if (value[j] > r.limit && value[j + 1] > r.limit) { g.fillStyle = css([200, 32, 47], 0.25); g.beginPath(); g.moveTo(x(time[j]), y(r.limit)); g.lineTo(x(time[j]), y(value[j])); g.lineTo(x(time[j + 1]), y(value[j + 1])); g.lineTo(x(time[j + 1]), y(r.limit)); g.fill(); } g.beginPath(); g.moveTo(x(time[j]), y(value[j])); g.lineTo(x(time[j + 1]), y(value[j + 1])); g.strokeStyle = value[j + 1] > r.limit ? HOT : PEN; g.lineWidth = 2; g.stroke(); }
    g.setLineDash([6, 4]); g.strokeStyle = HOT; g.lineWidth = 1.5; g.beginPath(); g.moveTo(PAST.x, y(r.limit)); g.lineTo(PAST.x + PAST.w, y(r.limit)); g.stroke(); g.setLineDash([]); g.strokeStyle = "#1f7a4d"; g.lineWidth = 1; g.beginPath(); g.moveTo(PAST.x, y(r.usual)); g.lineTo(PAST.x + PAST.w, y(r.usual)); g.stroke(); g.restore();
    word(g, `limit ${r.limit}%`, PAST.x + 6, y(r.limit) - 6, { size: 12, colour: HOT }); box(g, PAST.x + 4, y(r.usual) - 30, 64, 16, 3, "rgba(255,255,255,0.85)"); word(g, `usual ${r.usual}%`, PAST.x + 8, y(r.usual) - 18, { size: 12, colour: "#1f7a4d" });
    for (let d = Math.ceil(t0 / (12 * HOUR)); d * 12 * HOUR < now; d++) { const at = d * 12 * HOUR; if (x(at) < PAST.x + PAST.w - 40) word(g, d % 2 ? "12:00" : day(at), x(at), PAST.y + PAST.h + 16, { size: 12, colour: SOFT, align: "center" }); }
    g.fillStyle = MARKER; g.fillRect(PAST.x + PAST.w - 4, PAST.y, 4, PAST.h); g.strokeStyle = INK; g.lineWidth = 0.8; g.strokeRect(PAST.x + PAST.w - 4, PAST.y, 4, PAST.h);
  };

  const stamp = (t: number) => `${day(t)}, ${hour(t)}`, stations: Station[] = [
    { id: "all", name: "Three months of one compressor", sub: "red marks: our warnings", x: 160, w: 420 }, { id: "motor", name: "The motor", sub: "current in the last hour", x: 160, y: 118, w: 200, more: "Open why the motor tells about a leak" },
    { id: "share", name: "How much did it work?", x: 510, y: 118, w: 200 }, { id: "clock", name: "For how long?", x: 786, y: 118, w: 160, more: "Open the rule" }, { id: "past", name: "The last two days", sub: "share of the last hour, at every moment", x: 160, y: 360, w: 330 }, { id: "answer", name: "Answer", x: 1056, y: 318, w: 140 }];
  const say = warning ? (reported ? "Warning. On this day the operator reported an air leak." : inReport(r, warning) ? "Warning. A leak was reported for these days." : "Warning. But no failure was reported here, so we count it as a false alarm.") : over >= 0 ? "Over the limit. It must stay there for one hour." : reported ? "The leak is already reported, but the rule does not see it yet, or not any more." : "Calm. The compressor rests most of the time.";
  return (
    <div className="scene">
      <div className="tray" role="group" aria-label="Jump to a moment"><h3>Jump to</h3>
        <ul><li><button type="button" className="jump calm" onClick={() => { run.go(calm); }}><span>A calm day</span></button></li>{r.warnings.map((w) => <li key={w.raised}><button type="button" className={`jump ${inReport(r, w) ? "found" : "false"}`} onClick={() => run.go(near(w.since - HOUR))}><span>{day(w.raised)}<small>{inReport(r, w) ? "Reported leak" : "No failure reported"}</small></span></button></li>)}</ul></div>
      <div className="scene-main votes-scene" ref={run.place}>
        <Stage label={`The compressor on ${stamp(now)}. It worked ${Math.round(share)} percent of the last hour. ${say}`} paint={paint} moving={run.running} stations={stations} open={run.open} onOpen={run.setOpen} detail={run.open === "motor" ? <Why r={r} /> : <Rule r={r} share={share} over={over} />}>
          <div className="answers"><dl><div className={warning ? "yes" : ""}><dt>Problem?</dt><dd>{warning ? "Yes" : over >= 0 ? "Wait" : "No"}</dd></div><div className={warning ? "yes" : ""}><dt>When?</dt><dd>{warning ? `Since ${stamp(warning.since)}` : "Nothing to mark"}</dd></div><div><dt>What kind?</dt><dd>It cannot say</dd></div></dl>{real && warning && <p className={`verdict ${inReport(r, warning) ? "found" : "false"}`}>{inReport(r, warning) ? "Real leak" : "False alarm"}</p>}</div>
        </Stage>
        <p className="scene-say"><strong>{stamp(now)}</strong> {say}</p>
        <Player playing={run.playing} onPlay={run.toggle} onStep={(d) => { run.setPlaying(false); run.go(k + d, run.last); }}>
          <label className="player-time"><span className="sr">Time</span><input type="range" min={0} max={time.length - 1} value={k} aria-valuetext={stamp(now)} onChange={(e) => run.go(+e.target.value)} /></label>
          <span className="player-speed" role="group" aria-label="Speed">{SPEED_NAMES.map((name, i) => <button key={name} type="button" aria-pressed={i === run.speed} onClick={() => run.setSpeed(i)}>{name}</button>)}</span>
          <label className="check"><input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} />Show the repair report</label>
        </Player>
        <details className="key"><summary><Icon name="help" />How to read it</summary><div><ul className="legend"><li><i style={{ background: INK }} />the operator reported a leak</li><li><i style={{ background: HOT }} />over the limit</li><li><i style={{ background: "#1f7a4d" }} />the usual share</li></ul><small>One step is about ten minutes. When readings are missing, the clock starts again. The motor is shown with its lowest and highest current in every two minutes.</small></div></details>
      </div>
    </div>
  );
}
function Why({ r }: { r: Found }) {
  return <><h2>Why the motor tells about a leak</h2><p>The compressor fills a tank with air. Then it rests, until air is needed.</p><ol><li>Usually it works {r.usual}% of an hour.</li><li>When air leaks out, the tank gets empty faster.</li><li>So the compressor must work much more.</li></ol><p>One number is enough to see that. In our comparison, it noticed the leak earlier than rules with all sensors.</p><p className="hint">A long day with many brakes and doors also needs more air. That can cause a false alarm.</p></>;
}
function Rule({ r, share, over }: { r: Found; share: number; over: number }) {
  return <><h2>The whole rule</h2><p className="sum"><Term v={`${Math.round(share)}%`} name="work in the last hour" /><Op>{share > r.limit ? ">" : "≤"}</Op><Term v={`${r.limit}%`} name="limit" /></p>
    <p className="sum"><Term v={over < 0 ? "0" : over.toFixed(1)} name="hours over the limit" /><Op>{over >= r.hours ? "≥" : "<"}</Op><Term v={`${r.hours}`} name="hour needed" /></p><p><strong>{over >= r.hours ? "Both are true: warning." : "Not both are true: no warning."}</strong></p><p>The hour of waiting keeps short peaks quiet. After a warning, a new one is counted only after a calm day.</p></>;
}

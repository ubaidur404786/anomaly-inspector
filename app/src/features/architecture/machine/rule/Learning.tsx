/** How the limit was found: February shows what is normal, then 36 settings are tried on March and April. */
import { useMemo } from "react";
import { day } from "../../../../engine/alerts";
import { HOT, INK, MARKER, PAPER, PEN, SOFT, box, css, word } from "../paint";
import { Player, Stage, type Station } from "../Stage";
import { part, useRun } from "../useRun";
import { HOUR, best, inReport, usable, warn, type Found } from "./think";

const FEB = { x: 14, y: 128, w: 500, h: 190 }, GRID = { x: 640, y: 128, w: 546, h: 190 }, TEST = { x: 14, y: 424, w: 1172, h: 180 }, START = 8, LEAVE = 5;
const PHASES = [["Learn normal", "February had no reported failure."], ["Try", "36 settings, on March and April."], ["Sort out", "Leak missed, or ringing too long: gone."], ["Keep one", "The fewest false alarms."]] as const;

export function Learning({ r }: { r: Found }) {
  const { time, value, tries, march } = r, N = tries.length, OUT = START + N, KEEP = OUT + LEAVE, run = useRun({ count: 1, first: 0, end: KEEP + 4, speeds: [5, 5] }), winner = useMemo(() => best(tries, r.mostShare), [r]);
  const phase = run.phase < START ? 0 : run.phase < OUT ? 1 : run.phase < KEEP ? 2 : 3, at = phase === 1 ? run.phase - START : phase === 0 ? 0 : winner, t = tries[at], hours = [...new Set(tries.map((x) => x.hours))], times = [...new Set(tries.map((x) => x.times))];
  const first = tries.find((x) => x.times === 1 && x.hours === r.hours)!, warnings = useMemo(() => warn(time, value, t.limit, t.hours, march), [at]), pic = useMemo(() => { const cells = (from: number, to: number, n: number) => { const out = Array.from({ length: n }, () => [Infinity, -Infinity]); for (let i = from; i < to; i++) { const c = out[Math.min(n - 1, Math.floor(((time[i] - time[from]) / (time[to - 1] - time[from])) * n))]; c[0] = Math.min(c[0], value[i]); c[1] = Math.max(c[1], value[i]); } return out; }; return { feb: cells(0, march, 250), rest: cells(march, time.length, 586) }; }, [r]);

  const paint = (g: CanvasRenderingContext2D) => {
    const f = run.now.current, chart = (P: typeof FEB, cells: number[][], top: number, done: number) => { box(g, P.x, P.y, P.w, P.h, 4, PAPER); const y = (v: number) => P.y + P.h - 4 - (Math.min(top, v) / top) * (P.h - 10); cells.forEach(([a, b], i) => { if (b < a || i > cells.length * done) return; g.fillStyle = PEN; g.fillRect(P.x + (i / cells.length) * P.w, y(b), Math.max(1, P.w / cells.length - 0.4), Math.max(1.5, y(a) - y(b))); }); return y; };
    const flat = (y: number, P: typeof FEB, colour: string, text: string, by = 1, right = false) => { g.strokeStyle = colour; g.lineWidth = 2; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(P.x, y); g.lineTo(P.x + P.w * by, y); g.stroke(); g.setLineDash([]); if (by >= 1) { g.font = "650 13px system-ui"; const w = g.measureText(text).width + 10, x = right ? P.x + P.w - w - 4 : P.x + 4; box(g, x, y - 21, w, 17, 3, "#fff"); word(g, text, x + 5, y - 8, { size: 13, weight: 650, colour }); } };
    const fy = chart(FEB, pic.feb, 40, part(f, 0, 3)); if (f > 3) flat(fy(r.usual), FEB, "#1f7a4d", `usual ${r.usual}%`, part(f, 3, 1)); if (f > 5) flat(fy(first.limit), FEB, INK, `highest level that lasted an hour: ${first.limit}%`, part(f, 5, 1), true);
    const ty = chart(TEST, pic.rest, 100, 1), a = time[march], x = (v: number) => TEST.x + ((v - a) / (time.at(-1)! - a)) * TEST.w;
    g.fillStyle = css([20, 40, 60], 0.16); g.fillRect(x(r.report.start), TEST.y, Math.max(4, x(r.report.end) - x(r.report.start)), TEST.h); word(g, "leak reported", x(r.report.start) - 6, TEST.y + 16, { size: 12.5, weight: 650, align: "right" });
    if (phase > 0) {
      for (const w of warnings) { const good = inReport(r, w); g.fillStyle = good ? css([31, 122, 77], 0.3) : css([200, 32, 47], 0.22); g.fillRect(x(w.raised), TEST.y, Math.max(3, x(w.until) - x(w.raised)), TEST.h); g.fillStyle = good ? "#1f7a4d" : HOT; g.beginPath(); g.moveTo(x(w.raised), TEST.y); g.lineTo(x(w.raised) - 6, TEST.y - 10); g.lineTo(x(w.raised) + 6, TEST.y - 10); g.fill(); }
      flat(ty(t.limit), TEST, HOT, `limit ${t.limit.toFixed(0)}%, for ${t.hours} ${t.hours === 1 ? "hour" : "hours"}`);
    }
    for (let m = Math.ceil(a / (7 * 24 * HOUR)); m * 7 * 24 * HOUR < time.at(-1)!; m++) word(g, day(m * 7 * 24 * HOUR), x(m * 7 * 24 * HOUR), TEST.y + TEST.h + 17, { size: 12, colour: SOFT, align: "center" });
    g.fillStyle = MARKER;
  };
  const cw = GRID.w / times.length, ch = GRID.h / hours.length, stations: Station[] = [
    { id: "feb", name: "February: what is normal?", sub: "share of the last hour that the compressor worked", x: 14, y: 84, w: 400 }, { id: "grid", name: `${N} settings`, sub: "false alarms of each one", x: 640, y: 66, w: 260, more: "Open how one setting was chosen" }, { id: "test", name: "March and April: tried here", sub: "green: the real leak, red: false alarms", x: 14, y: 372, w: 400 }];
  const say = phase === 0 ? "Nothing broke in February. So its levels are called normal." : phase === 1 ? `Limit ${t.limit.toFixed(0)}% for ${t.hours} h: ${t.false} false alarms, ${t.late === null ? "leak not noticed" : t.late > 0 ? `leak noticed ${t.late} h after its reported start` : `leak noticed ${-t.late} h before its reported start`}.` : phase === 2 ? `Out: every setting that missed the leak, or was under false alarm for more than ${r.mostShare}% of the time.` : `Limit ${t.limit.toFixed(0)}% for ${t.hours} hour. Still ${t.false} false alarms in two months. Of the settings with so few, it was the earliest.`;
  return (
    <div className="scene learn"><div className="scene-main" ref={run.place}>
      <Stage label={say} paint={paint} moving={run.running} stations={stations} open={run.open} onOpen={run.setOpen} detail={<Chosen r={r} />}>
        <p className="note" style={{ left: GRID.x, top: GRID.y - 20, width: GRID.w, textAlign: "right" }}>higher limit →</p>
        {hours.map((h, i) => <p key={h} className="note" style={{ left: GRID.x - 78, top: GRID.y + i * ch + ch / 2 - 9, width: 70, textAlign: "right" }}>{h} {h === 1 ? "hour" : "hours"}</p>)}
        {tries.map((x, i) => { const shown = i <= run.phase - START, gone = phase >= 2 && !usable(x, r.mostShare); return <button key={i} type="button" className={`try${i === at && phase > 0 ? " at" : ""}${gone ? " gone" : ""}`} style={{ left: GRID.x + times.indexOf(x.times) * cw + 1, top: GRID.y + hours.indexOf(x.hours) * ch + 1, width: cw - 2, height: ch - 2 }} title={`Limit ${x.limit}%, ${x.hours} h`} aria-label={`Limit ${x.limit}% for ${x.hours} hours: ${x.false} false alarms`} onClick={() => run.stop(START + i + 0.5)}>{shown ? x.false : ""}</button>; })}
      </Stage>
      <ol className="phases-row">{PHASES.map(([name, text], i) => <li key={name} className={i === phase ? "on" : undefined}><button type="button" onClick={() => run.stop([START - 0.1, START, OUT + 1, KEEP + 3.9][i])}><strong>{name}</strong><span>{text}</span></button></li>)}</ol>
      <Player playing={run.playing} onPlay={() => { if (!run.playing && run.now.current >= run.last - 0.01) run.go(0, 0); run.setPlaying(!run.playing); }} onStep={(d) => run.stop(run.phase + d + 0.5)}>
        <label className="player-time"><span className="sr">Step</span><input type="range" min={0} max={KEEP + 3} value={run.phase} aria-valuetext={say} onChange={(e) => run.stop(+e.target.value + 0.9)} /></label><strong className="player-round">{phase === 1 ? `Setting ${at + 1} of ${N}` : PHASES[phase][0]}</strong>
      </Player>
      <p className="scene-say">{say}</p>
    </div></div>
  );
}
function Chosen({ r }: { r: Found }) {
  const left = r.tries.filter((t) => usable(t, r.mostShare)).sort((a, b) => a.false - b.false || a.late! - b.late!).slice(0, 6);
  return <><h2>How one setting was chosen</h2><ol><li>It must notice the leak.</li><li>It may be under false alarm for at most {r.mostShare}% of the time.</li><li>Of those left, the fewest false alarms win. Then the earliest.</li></ol>
    <div className="scroll"><table className="mix"><thead><tr><th>Limit</th><th>Must last</th><th>False alarms</th><th>Noticed</th></tr></thead><tbody>{left.map((t, i) => <tr key={`${t.hours} ${t.times}`} style={i ? undefined : { background: "#fff8d1" }}><th>{t.limit.toFixed(0)}%</th><td>{t.hours} h</td><td>{t.false}</td><td>{t.late! > 0 ? `${t.late} h after` : `${-t.late!} h before`}</td></tr>)}</tbody></table></div>
    <p>There was only one leak to choose with. That is little. So the real test came later, on other months that nobody had looked at.</p><p className="hint">Other methods with all sensors were tried in the same way. This one noticed the leak earliest.</p></>;
}

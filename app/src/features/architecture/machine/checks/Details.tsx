/** What opens behind a "+": every sum with the real numbers of this beat or moment. */
import { useMemo, useState } from "react";
import { hour, nice, pointTime } from "../../../../engine/alerts";
import { sameTime } from "../../../../engine/score";
import { CHECKS } from "../../../../data/packs";
import { Op, Term, n2, path } from "../Terms";
import { range, type Evidence } from "./evidence";
import { FACTS, NEEDED, SHOWN, closestOf, drawnOf, modelOf, sameScale, shapeOf, treesOf, way, type Beats, type Series, type Subject } from "./think";

const show = (v: number) => (v < 0 ? "−" : "") + nice(Math.abs(v));
export function Detail({ id, s, k, seen }: { id: string; s: Subject; k: number; seen: Evidence }) {
  if (id === "one") return <Prepare s={s} seen={seen} />;
  if (id === "votes") return <Votes s={s} />;
  const i = +id.slice(-1), item = s.items[k], P = [First, Second, Forest, Net, Net][i];
  const row = item.rows[i], score = s.pack.get(`score_${CHECKS[i]}`)[row];
  return <><P s={s} row={row} i={i} />{row !== item.row && s.kind === "point" && <p className="hint">This place covers several moments. Here is the one where this check was strongest: {hour(pointTime(s.pack.info, row))}.</p>}<Against r={item.ratio[i]} score={score} limit={s.limits[i]} /></>;
}
interface Props { s: Subject; row: number; i: number }

function Against({ r, score, limit }: { r: number; score: number; limit: number }) {
  const digits = (v: number) => (v < 0.1 ? v.toPrecision(2) : v < 10 ? v.toFixed(2) : v.toFixed(1));
  return <><h3>Against the limit</h3><p className="sum"><Term v={digits(score)} name="score" /><Op>{r > 1 ? ">" : "≤"}</Op><Term v={digits(limit)} name="limit" /><Op>{r > 1 ? "votes yes" : "no vote"}</Op></p></>;
}
function Prepare({ s, seen }: { s: Subject; seen: Evidence }) {
  const [lo, hi] = range(seen.line), y = (v: number) => 128 - ((v - lo) / (hi - lo || 1)) * 116, beat = s.kind === "beat";
  return <><h2>{beat ? "How a beat is cut out" : "What a check may see"}</h2>
    <p>{beat ? "The dataset says where each beat is. We take 0.45 seconds before that place and 0.35 seconds after it. That makes 288 numbers." : "Only this moment and what came before. No check looks into the future."}</p>
    <svg className="plot" viewBox="0 0 560 140" role="img" aria-label={beat ? "The cut out beat" : "The readings up to this moment"}><rect width="560" height="140" rx="4" className="paper" />{!beat && <rect x="553" width="7" height="140" className="nowline" />}<path d={path(seen.line, 0, seen.line.length, y)} className="this" /></svg>
    <p className="hint">{beat ? "The middle of the beat is moved to zero. So a slow drift of the line does not count." : `The networks see the last ${SHOWN} readings before it. “Look back” sees the last 7 days.`}</p></>;
}
function Votes({ s }: { s: Subject }) {
  const table = [1, 2, 3, 4, 5].map((need) => { const hit = s.items.filter((i) => i.votes >= need), real = s.items.filter((i) => i.verdict === "found" || i.verdict === "missed"); return { need, found: hit.filter((i) => real.includes(i)).length, all: real.length, wrong: hit.filter((i) => !real.includes(i)).length }; });
  return <><h2>Why two must agree</h2><p>One check alone is easy to fool. If all five had to agree, real problems would be lost.</p>
    <div className="scroll"><table className="mix"><thead><tr><th>Checks that must agree</th><th>Found</th><th>False alarms</th></tr></thead><tbody>{table.map((t) => <tr key={t.need} style={t.need === NEEDED ? { background: "#fff8d1" } : undefined}><th>{t.need}{t.need === NEEDED && " (used)"}</th><td>{t.found} of {t.all}</td><td>{t.wrong}</td></tr>)}</tbody></table></div>
    <p className="hint">Counted on this one recording only.</p></>;
}

function First({ s, row }: Props) {
  if (s.kind === "point") { const v = s.pack.get("value")[row], [mid, wide] = s.pack.info.usual.L1; return <><h2>Usual range</h2><p>How far is this value from the usual one? It remembers only two numbers: the usual value and the usual distance from it.</p><p className="sum"><Term v={show(v)} name="now" /><Op>−</Op><Term v={show(mid)} name="usual value" /><Op>=</Op><Term v={show(v - mid)} name="difference" strong /></p><p className="sum"><Term v={show(Math.abs(v - mid))} name="without the sign" /><Op>÷</Op><Term v={show(wide)} name="usual distance" /><Op>=</Op><Term v={nice(Math.abs(v - mid) / wide)} name="score" strong /></p></>; }
  const f = s.pack.get("facts").subarray(row * 3, row * 3 + 3), scores = s.pack.get("factScores").subarray(row * 3, row * 3 + 3), top = scores.indexOf(Math.max(...scores)), names = [["Height", "mV"], ["Width of the values", "mV"], ["Time since the last beat", "s"]];
  return <><h2>Usual range</h2><p>Three simple facts of the beat. The strangest one counts. 1 means: as strange as the strangest normal beat it learned from.</p>
    <div className="scroll"><table className="mix"><thead><tr><th>Fact</th><th>This beat</th><th>Usual</th><th>How strange</th></tr></thead><tbody>{names.map(([name, unit], i) => <tr key={name} style={i === top ? { background: "#fff8d1" } : undefined}><th>{name}</th><td>{f[i].toFixed(2)} {unit}</td><td>{s.pack.info.usual[i].toFixed(2)} {unit}</td><td>{n2(scores[i])}</td></tr>)}</tbody></table></div>
    <p className="hint">The time counts only when it is too short. After an early beat the heart makes a long pause. That pause belongs to the beat before.</p></>;
}
function Pair({ real, other, names, label }: { real: ArrayLike<number>; other: ArrayLike<number>; names: [string, string]; label: string }) {
  const [lo, hi] = range(real, other), y = (v: number) => 158 - ((v - lo) / (hi - lo || 1)) * 146;
  return <><svg className="plot" viewBox="0 0 560 170" role="img" aria-label={label}><rect width="560" height="170" rx="4" className="paper" /><path d={path(other, 0, other.length, y)} className="twin" style={{ strokeWidth: 3 }} /><path d={path(real, 0, real.length, y)} className="this" /></svg><p className="keys"><span><i className="this" />{names[0]}</span><span><i className="twin" />{names[1]}</span></p></>;
}
function Second({ s, row }: Props) {
  if (s.kind === "beat") { const a = sameScale(shapeOf(s, row)), b = sameScale(closestOf(s, row)); return <><h2>Look back</h2><p>It keeps every normal beat it learned from: {s.flow.count.learn} of them. Now it looks for the one that is most like this beat.</p><Pair real={a} other={b} names={["this beat", "the closest normal beat"]} label="This beat and the closest normal beat" /><p>Both are brought to the same size first, so only the form counts. Then the distance is measured over all 288 numbers.</p></>; }
  const v = s.pack.get("value"), perDay = 1440 / s.pack.info.minutes, days = Array.from({ length: 7 }, (_, d) => row - (d + 1) * perDay).filter((r) => r >= 0).map((r) => [...v.subarray(Math.max(0, r - 2), r + 3)].sort((a, b) => a - b)[2]), e = sameTime(v, row, perDay), [mid, wide] = s.pack.info.usual.L2;
  return <><h2>Look back</h2><p>What was the value at the same time on the last days?</p>
    <p className="sum">{days.map((d, i) => <Term key={i} v={show(d)} name={i ? `${i + 1} days ago` : "yesterday"} />)}</p>
    <p className="sum"><Term v={show(v[row])} name="now" /><Op>−</Op><Term v={show(e)} name="middle of these days" /><Op>=</Op><Term v={show(v[row] - e)} name="difference" strong /></p>
    <p className="sum"><Op>|</Op><Term v={show(v[row] - e)} name="difference" /><Op>−</Op><Term v={show(mid)} name="usual difference" /><Op>| ÷</Op><Term v={show(wide)} name="usual distance" /><Op>=</Op><Term v={nice(Math.abs((v[row] - e - mid) / wide))} name="score" strong /></p></>;
}

/** The questions of one tree. A short way means: easy to separate from the rest. */
export function Questions({ asked, names, end, word = "up to", say = n2 }: { asked: { fact: number; value: number; limit: number; yes: boolean }[]; names: readonly string[]; end: string; word?: string; say?: (v: number) => string }) {
  return <ol className="questions">{asked.map((a, i) => <li key={i}><span>Is {names[a.fact]} {word} <b>{say(a.limit)}</b>?</span><small>it is {say(a.value)}</small><strong className={a.yes ? "yes" : "no"}>{a.yes ? "Yes" : "No"}</strong></li>)}<li className="end">{end}</li></ol>;
}
function Forest(p: Props) { return p.s.kind === "beat" ? <BeatForest s={p.s} row={p.row} /> : <PointForest s={p.s} row={p.row} />; }
function PointForest({ s, row }: { s: Series; row: number }) {
  const { facts, ways, usual } = useMemo(() => treesOf(s, row), [s, row]), [t, setT] = useState(0), mean = ways.reduce((a, w) => a + w.length, 0) / ways.length;
  return <><h2>Odd one out</h2><p>Each of {ways.length} trees asks random questions about five facts, until the moment stands alone. Something unusual stands alone early.</p>
    <p className="sum">{facts.map((f, i) => <Term key={i} v={show(f)} name={FACTS[i]} />)}</p>
    <label className="pick wide">Tree {t + 1} of {ways.length} <input type="range" min={0} max={ways.length - 1} value={t} onChange={(e) => setT(+e.target.value)} /></label>
    <Questions asked={ways[t].asked} names={FACTS} say={show} end={`Way of this tree: ${ways[t].length.toFixed(1)}`} />
    <h3>All trees together</h3><p className="sum"><Op>2 to the power of −</Op><Term v={mean.toFixed(1)} name="average way" /><Op>÷</Op><Term v={usual.toFixed(1)} name="usual way" /><Op>=</Op><Term v={(2 ** (-mean / usual)).toFixed(2)} name="score" strong /></p>
    <p className="hint">When several moments still share the last place, the tree adds an estimate for the questions that are left. So a way can have a decimal place.</p></>;
}
function BeatForest({ s, row }: { s: Beats; row: number }) {
  const known = s.flow.known!, me = s.flow.facts![row], trees = s.flow.trees!, [t, setT] = useState(0), w = way(trees[t], me), [n, setN] = useState(99), shown = Math.min(n, w.asked.length);
  const [x0, x1] = range(known.map((p) => p[0]), [me[0]]), [y0, y1] = range(known.map((p) => p[1]), [me[1]]), gx = (x1 - x0) * 0.05, gy = (y1 - y0) * 0.05, X = (v: number) => ((v - x0 + gx) / (x1 - x0 + 2 * gx)) * 560, Y = (v: number) => 240 - ((v - y0 + gy) / (y1 - y0 + 2 * gy)) * 240;
  const room = [0, 560, 0, 240], cuts = w.asked.slice(0, shown).map((a) => { const at = Math.max(0, Math.min(a.fact ? 240 : 560, a.fact ? Y(a.limit) : X(a.limit))), d = a.fact ? `M${room[0]} ${at}H${room[1]}` : `M${at} ${room[2]}V${room[3]}`; if (a.fact) a.yes ? (room[2] = at) : (room[3] = at); else a.yes ? (room[1] = at) : (room[0] = at); return d; });
  return <><h2>Odd one out</h2><p>First, two numbers of the beat. PCA knows five basic shapes of normal beats. How unusual is the mix of them, and how much is left over?</p>
    <div className="basics">{s.flow.basic!.map((b, i) => { const [lo, hi] = range(b); return <svg key={i} viewBox="0 0 100 44" className="plot" role="img" aria-label={`Basic shape ${i + 1}`}><rect width="100" height="44" rx="3" className="paper" /><path d={path(b, 0, b.length, (v) => 40 - ((v - lo) / (hi - lo)) * 36, 0, 100)} className="this" /></svg>; })}</div>
    <h3>Then a tree cuts, until the beat stands alone</h3>
    <svg className="plot" viewBox="0 0 560 240" role="img" aria-label={`${shown} cuts around this beat`}><rect width="560" height="240" rx="4" className="paper" /><rect x={room[0]} y={room[2]} width={Math.max(0, room[1] - room[0])} height={Math.max(0, room[3] - room[2])} className="band" />{known.map((p, i) => <circle key={i} cx={X(p[0])} cy={Y(p[1])} r="2.4" className="few" opacity="0.45" />)}{cuts.map((d, i) => <path key={i} d={d} className="mean" strokeWidth="1.4" />)}<circle cx={X(me[0])} cy={Y(me[1])} r="6" className="strange" stroke="#14283c" /><text x="554" y="234" textAnchor="end">mix more unusual, to the right</text><text x="6" y="14">more left over, to the top</text></svg>
    <p className="keys"><span><b className="dot red" /> this beat</span><span><b className="dot" style={{ background: "#1d57c4" }} /> normal beats it learned from</span></p>
    <label className="pick wide">Cuts: {shown} of {w.asked.length} <input type="range" min={0} max={w.asked.length} value={shown} onChange={(e) => setN(+e.target.value)} /></label>
    <label className="pick wide">Tree {t + 1} <input type="range" min={0} max={trees.length - 1} value={t} onChange={(e) => { setT(+e.target.value); setN(99); }} /></label>
    <p className="sum"><Term v={w.length.toFixed(1)} name="way of this tree" /><Op>{w.length < s.flow.usualPath! ? "<" : "≥"}</Op><Term v={s.flow.usualPath!.toFixed(1)} name="usual way" /></p>
    <p className="hint">A short way means odd. The score takes the average of all 300 trees. You can look into {trees.length} of them here.</p></>;
}

function Net({ s, row, i }: Props) {
  const check = i === 3 ? "L4" : "L5", name = modelOf(i, s.kind);
  if (s.kind === "beat") {
    const real = shapeOf(s, row).filter((_, j) => j % s.flow.step! === 0), drawn = drawnOf(s, row, check);
    return <><h2>{name}</h2><p>The whole beat must pass through only 8 numbers. Then the network draws it again. It practised with normal beats only, so it can draw only those well.</p>
      <Layers steps={i === 3 ? ["288", "64", "8", "64", "288"] : ["288", "filters", "8", "filters", "288"]} narrow={2} />
      <Pair real={real} other={drawn} names={["the real beat", "drawn again"]} label="The real beat and the redrawn one" />
      <p>The score is the average squared gap between the two lines.</p>{i === 4 && <p className="hint">This network slides small filters of 7 numbers along the beat. So it learns pieces of a shape, not single places.</p>}</>;
  }
  const v = s.pack.get("value"), e = s.pack.get(`expected_${check}`), [mid, wide] = s.pack.info.usual[check], gap = v[row] - e[row];
  return <><h2>{name}</h2><p>It reads the last {SHOWN} values and says which value should come next. Then we compare.</p>
    <Layers steps={i === 3 ? ["127", "64", "32", "1"] : ["127", "6 rows of filters", "1"]} />
    <Pair real={v.slice(row - SHOWN + 1, row + 1)} other={e.slice(row - SHOWN + 1, row + 1)} names={["real", "expected, always one step ahead"]} label="Real and expected values" />
    <p className="sum"><Term v={show(v[row])} name="real" /><Op>−</Op><Term v={show(e[row])} name="expected" /><Op>=</Op><Term v={show(gap)} name="surprise" strong /></p>
    <p className="sum"><Op>|</Op><Term v={show(gap)} name="surprise" /><Op>−</Op><Term v={show(mid)} name="usual surprise" /><Op>| ÷</Op><Term v={show(wide)} name="usual distance" /><Op>=</Op><Term v={nice(Math.abs((gap - mid) / wide))} name="score" strong /></p>
    {i === 4 && <p className="hint">Each filter sees three values. The gaps between them grow from row to row: 1, 2, 4, 8, 16, 32. So the last row sees everything.</p>}</>;
}
/** Boxes as high as the layers are wide. */
function Layers({ steps, narrow }: { steps: string[]; narrow?: number }) {
  const w = 560 / steps.length;
  return <svg className="plot" viewBox="0 0 560 92" role="img" aria-label={`Layers: ${steps.join(", ")}`}>{steps.map((s, i) => { const n = Number(s) || 100, h = Math.max(12, Math.min(66, Math.sqrt(n) * 4)), next = steps[i + 1] && Math.max(12, Math.min(66, Math.sqrt(Number(steps[i + 1]) || 100) * 4)), x = i * w + w / 2; return <g key={i}>{next && <path d={`M${x + 13} ${36 - h / 2}L${x + w - 13} ${36 - next / 2}V${36 + next / 2}L${x + 13} ${36 + h / 2}Z`} className="reach" color="#1d57c4" />}<rect x={x - 13} y={36 - h / 2} width="26" height={h} rx="3" className={i === narrow ? "strange" : "few"} /><text x={x} y="88" textAnchor="middle">{s}</text></g>; })}</svg>;
}

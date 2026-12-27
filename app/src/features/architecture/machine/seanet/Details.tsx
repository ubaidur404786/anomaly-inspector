/** What opens behind a "+" of SEA-Net: the calculation of the chosen moment, with the real numbers of the network. */
import { useMemo, useState } from "react";
import type { Table } from "../../../../data/source";
import { CUT, FEATURES, GAPS, GATE, KERNELS, LENGTH, NARROW, SHARE, START, average, block, highest, position } from "../../../../engine/seanet";
import { FILTER_COLOURS, HOT, PEN } from "../paint";
import { Op, Term, n2, path } from "../Terms";
import { seconds, type Person, type Piece } from "./think";

interface Props { person: Person; piece: Piece; m: number; onMoment: (t: number) => void }
const W = 560, at = (t: number) => ((t + 0.5) / LENGTH) * W;
const range = (l: ArrayLike<number>) => { let low = Infinity, top = -Infinity; for (let i = 0; i < l.length; i++) { low = Math.min(low, l[i]); top = Math.max(top, l[i]); } return [low, top] as const; };
const Moment = ({ m, onMoment }: { m: number; onMoment: (t: number) => void }) => <label className="pick wide">Moment: {seconds(m)} s <input type="range" min={0} max={LENGTH - 1} value={m} onChange={(e) => onMoment(+e.target.value)} /></label>;

export function Cut({ piece: p, m, onMoment }: Props) {
  const [low, top] = range(p.raw), y = (v: number) => 104 - ((v - low) / (top - low || 1)) * 92, y2 = (v: number) => 104 - ((v * p.spread + p.middle - low) / (top - low || 1)) * 92;
  return <>
    <h2>Same size for everybody</h2>
    <p>One person has a tall signal, another a flat one. The network should see the shape, not the height.</p>
    <svg className="plot" viewBox={`0 0 ${W} 128`} role="img" aria-label="The signal of this piece, with its middle and its usual spread"><rect width={W} height="110" rx="4" className="paper" /><rect width={W} y={y2(1)} height={Math.max(1, y2(-1) - y2(1))} className="band" /><path d={`M0 ${y(p.middle)}H${W}`} className="zero" /><path d={path(p.raw, 0, LENGTH, y)} className="this" /><path d={`M${at(m)} 0V110`} className="chosen" /><text x="4" y="125">0 s</text><text x={W - 4} y="125" textAnchor="end">5 s</text></svg>
    <Moment m={m} onMoment={onMoment} />
    <p className="sum"><Term v={n2(p.raw[m])} name="signal, mV" /><Op>−</Op><Term v={n2(p.middle)} name="middle" /><Op>=</Op><Term v={n2(p.raw[m] - p.middle)} name="distance" /><Op>÷</Op><Term v={n2(p.spread)} name="spread" /><Op>=</Op><Term v={n2(p.input[m])} name="goes in" strong colour={PEN} /></p>
    <details><summary>The exact steps</summary><p>Two readings become one: {LENGTH / 5} numbers for each second, so {LENGTH} for a piece. The middle is the median. The spread is the standard deviation. Nothing goes in above {CUT} or below −{CUT}.</p></details>
  </>;
}

const TABS = ["Start", ...GAPS.map((_, i) => `Block ${i + 1}`)];
export function Blocks({ person, piece: p, m, onMoment, tab, onTab }: Props & { tab: number; onTab: (k: number) => void }) {
  const out = p.maps[tab], T = LENGTH, size = (c: number) => Math.abs(out[c * T + m]), loudest = Array.from({ length: FEATURES }, (_, c) => c).sort((a, b) => size(b) - size(a)), [wanted, setWanted] = useState<number | null>(null), c = wanted ?? loudest[0], w = person.weights;
  return <>
    <h2>{tab ? `${TABS[tab]}: what is around this moment?` : "Start: small shapes"}</h2>
    <div className="sheet-tabs" role="group" aria-label="Layer">{TABS.map((name, i) => <button key={name} type="button" aria-pressed={i === tab} onClick={() => { onTab(i); setWanted(null); }}>{name}</button>)}</div>
    <p>{tab ? "Three filters look to both sides at the same time. A short one sees sharp edges, a long one sees a whole beat." : `${FEATURES} filters slide over the signal. Each looks for its own small shape.`}</p>
    <div className="cells sixty" role="group" aria-label={`The ${FEATURES} features at this moment`}>{Array.from({ length: FEATURES }, (_, i) => <button key={i} type="button" aria-pressed={i === c} aria-label={`Feature ${i + 1}: ${n2(out[i * T + m])}`} onClick={() => setWanted(i)}><i style={{ height: `${(size(i) / (size(loudest[0]) || 1)) * 100}%` }} /></button>)}</div>
    <p className="hint">Feature {c + 1} of {FEATURES}{wanted === null ? ", the strongest at this moment" : ""}. Choose a bar for another one.</p>
    <Moment m={m} onMoment={onMoment} />
    {tab ? <Filters key={tab} {...{ w, p, m, c, b: tab - 1 }} /> : <First {...{ w, p, m, c }} />}
  </>;
}

/** A signal around the chosen moment, and filters below it, on the same axis. */
function Look({ row, m, gap, filters, first = 0 }: { row: Float32Array; m: number; gap: number; filters: Float32Array[]; first?: number }) {
  const half = ((Math.max(...filters.map((f) => f.length)) - 1) / 2) * gap + 4, count = 2 * half + 1, from = m - half, step = W / count, part = Array.from({ length: count }, (_, i) => row[from + i] ?? NaN), [low, top] = range(part.filter((v) => !Number.isNaN(v))), big = Math.max(...filters.flatMap((f) => Array.from(f, Math.abs))), H = 74 + filters.length * 46;
  return <svg className="plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Filters with ${filters.map((f) => f.length).join(", ")} weights around this moment`}>
    <rect width={W} height="62" rx="4" className="paper" /><path d={path(part, 0, count, (v) => 57 - ((v - low) / (top - low || 1)) * 50)} className="this" />
    {filters.map((f, i) => { const y = 92 + i * 46, h = (f.length - 1) / 2; return <g key={i} style={{ color: FILTER_COLOURS[first + i] }}><rect x={(half - h * gap) * step} y={y - 20} width={(2 * h * gap + 1) * step} height="40" rx="4" className="reach" />
      {Array.from(f, (v, q) => <rect key={q} x={(half + (q - h) * gap) * step + 0.4} width={Math.max(1.5, step - 0.8)} y={v > 0 ? y - (v / big) * 18 : y} height={Math.max(0.6, (Math.abs(v) / big) * 18)} className="weight" />)}</g>; })}
    <rect x={half * step} width={Math.max(2, step)} height={H} className="nowline" /></svg>;
}

function First({ w, p, m, c }: { w: Person["weights"]; p: Piece; m: number; c: number }) {
  const f = w("stem.weight").subarray(c * START, (c + 1) * START), bias = w("stem.bias")[c];
  return <><Look row={p.input} m={m} gap={1} filters={[f]} first={2} />
    <p className="hint">Bars are the {START} learned weights: up counts for, down counts against.</p>
    <p className="sum"><Term v={n2(p.maps[0][c * LENGTH + m] - bias)} name={`${START} weights × signal`} /><Op>+</Op><Term v={n2(bias)} name="fixed number" /><Op>=</Op><Term v={n2(p.maps[0][c * LENGTH + m])} name="feature" strong colour={PEN} /></p></>;
}

function Filters({ w, p, m, c, b }: { w: Person["weights"]; p: Piece; m: number; c: number; b: number }) {
  const T = LENGTH, [u, setU] = useState(0), inner = useMemo(() => block(p.maps[b], T, b, w), [p, b]), input = u ? inner.rounds[0].out : p.maps[b], row = input.subarray(c * T, (c + 1) * T), gap = GAPS[b], name = `blocks.${b}.units.${u}.`, unit = inner.rounds[u];
  const filters = KERNELS.map((K, i) => { const f = w(`${name}branches.${i}.weight`).subarray(c * K, (c + 1) * K); let sum = w(`${name}branches.${i}.bias`)[c]; for (let q = 0; q < K; q++) sum += f[q] * (row[m + (q - (K - 1) / 2) * gap] ?? 0); return { K, f, sum }; });
  const few = Array.from({ length: NARROW }, (_, i) => unit.few[i * T + m]), wide = Math.max(...few.map(Math.abs), 0.01), reduce = w(`${name}reduce.weight`), widen = w(`${name}expand.weight`), most = Math.max(...Array.from(reduce, Math.abs)), mostOut = Math.max(...few.map((_, i) => Math.abs(widen[c * NARROW + i])));
  const before = p.maps[b][c * T + m], added = inner.rounds[1].out[c * T + m], top = (i: number) => 6 + i * (548 / (FEATURES - 1)), mid = (q: number) => 40 + q * 32;
  return <>
    <div className="sheet-tabs" role="group" aria-label="Round of filters">{["First filters", "Second filters"].map((n, i) => <button key={n} type="button" aria-pressed={i === u} onClick={() => setU(i)}>{n}</button>)}</div>
    <Look row={row} m={m} gap={gap} filters={filters.map((f) => f.f)} />
    <p className="hint">Bars are the learned weights: up counts for, down counts against. The yellow line is this moment.{gap > 1 && ` Between two weights there is a gap of ${gap}, so the filter reaches further.`}</p>
    <p className="sum">{filters.map((f, i) => <span key={f.K} className="run">{i > 0 && <Op>+</Op>}<Term v={n2(f.sum)} name={`${["short", "medium", "long"][i]}, ${(((f.K - 1) * gap + 1) / (T / 5)).toFixed(2)} s`} colour={FILTER_COLOURS[i]} /></span>)}<Op>=</Op><Term v={n2(unit.filtered[c * T + m])} name="together" strong /></p>
    <h3>A narrow middle: {FEATURES} → {NARROW} → {FEATURES}</h3>
    <svg className="plot" viewBox={`0 0 ${W} 112`} role="img" aria-label={`${FEATURES} features squeezed into ${NARROW} numbers and back`}>
      {Array.from({ length: FEATURES }, (_, i) => few.map((_, q) => { const v = Math.abs(reduce[q * FEATURES + i]) / most; return v > 0.5 ? <path key={`${i}-${q}`} d={`M${top(i)} 12L${mid(q)} 52`} className={reduce[q * FEATURES + i] > 0 ? "wire" : "wire less"} style={{ strokeWidth: v * 1.5 }} /> : null; }))}
      {few.map((_, q) => { const v = widen[c * NARROW + q] / mostOut; return <path key={q} d={`M${mid(q)} 58L${top(c)} 98`} className={v > 0 ? "wire" : "wire less"} style={{ strokeWidth: Math.abs(v) * 3 }} />; })}
      {Array.from({ length: FEATURES }, (_, i) => <g key={i}><circle cx={top(i)} cy="10" r="3.4" className={i === c ? "node on" : "node"} /><circle cx={top(i)} cy="101" r="3.4" className={i === c ? "node on" : "node"} /></g>)}
      {few.map((v, q) => <circle key={q} cx={mid(q)} cy="55" r={3.5 + (Math.abs(v) / wide) * 6} className={v > 0 ? "few" : "few less"} />)}</svg>
    <p className="hint">Here the features meet. With room for only {NARROW} numbers, the block must keep what matters.</p>
    <h3>The shortcut</h3>
    <p className="sum"><Term v={n2(before)} name="came in" /><Op>+</Op><Term v={n2(added)} name="both rounds add" /><Op>=</Op><Term v={n2(before + added)} name="sum" /><Op>→</Op><Term v={n2(p.maps[b + 1][c * T + m])} name="goes on, never below 0" strong colour={PEN} /></p>
  </>;
}

export function Judge({ piece: p, m, onMoment }: Props) {
  const rank = p.top.indexOf(m), c = 1;
  return <>
    <h2>Two opinions for each moment</h2>
    <p>Suspicion says how strange this moment looks. Below 0 means normal. The gate says how much this moment matters.</p>
    <Moment m={m} onMoment={onMoment} />
    <p className="sum big"><Term v={n2(p.gate[m])} name="gate, 0 to 1" colour={PEN} /><Op>×</Op><Term v={n2(p.judge[m])} name="suspicion" colour={HOT} /><Op>=</Op><Term v={n2(p.moments[m])} name="score of this moment" strong /></p>
    <p>{rank >= 0 ? `This is number ${rank + 1} of the ${p.top.length} highest. It counts for the answer.` : `This moment is not one of the ${p.top.length} highest. It does not count.`}</p>
    <details><summary>The exact steps</summary><p>First each moment learns its place in the piece: small waves are added to its {FEATURES} features. At this moment, feature {c + 1} gets {n2(position(c, m))}.</p><p>Suspicion: a weighted sum of {FEATURES} features. Gate: {FEATURES} → {GATE} numbers, squeezed between −1 and 1, then 1 number between 0 and 1.</p></details>
  </>;
}

export function Pick({ person, piece: p, table }: Props & { table: Table }) {
  const [share, setShare] = useState(SHARE * 100), order = useMemo(() => highest(p.moments), [p]), count = Math.max(1, Math.ceil((LENGTH * share) / 100)), score = average(p.moments, order.slice(0, count)), low = Math.min(p.moments[order[LENGTH - 1]], 0), top = Math.max(p.moments[order[0]], person.limit * 1.3), y = (v: number) => 136 - ((v - low) / (top - low)) * 128, x = (i: number) => (i / LENGTH) * W;
  const other = table.rows.find((r) => r[0] !== table.used), own = table.rows.find((r) => r[0] === table.used);
  return <>
    <h2>A short problem must not get lost</h2>
    <p>One strange beat is short. The average of all moments would hide it. So only the highest tenth decides.</p>
    <svg className="plot" viewBox={`0 0 ${W} 144`} role="img" aria-label={`All ${LENGTH} moment scores, highest first. The first ${count} are used.`}><rect width={W} height="144" rx="4" className="paper" /><path d={`M0 ${y(0)}${order.map((t, i) => `L${x(i).toFixed(1)} ${y(p.moments[t]).toFixed(1)}`).join("")}L${W} ${y(0)}Z`} className="pale" /><path d={`M0 ${y(0)}${order.slice(0, count).map((t, i) => `L${x(i).toFixed(1)} ${y(p.moments[t]).toFixed(1)}`).join("")}L${x(count - 1).toFixed(1)} ${y(0)}Z`} className={score > person.limit ? "bar hot" : "bar"} /><path d={`M0 ${y(person.limit)}H${W}`} className="limit" /><text x={W - 4} y={y(person.limit) - 5} textAnchor="end">limit</text><path d={`M0 ${y(score)}H${W}`} className="mean" /></svg>
    <label className="pick wide">Try it: the highest {share}% decide <input type="range" min="1" max="100" value={share} onChange={(e) => setShare(+e.target.value)} /></label>
    <p className="sum"><Term v={n2(score)} name={`average of ${count}`} strong colour={score > person.limit ? HOT : undefined} /><Op>{score > person.limit ? ">" : "≤"}</Op><Term v={n2(person.limit)} name="limit" /><Op>→</Op><Term v={score > person.limit ? "Alarm" : "No alarm"} name="for this piece" strong /></p>
    {share !== SHARE * 100 && <p><button type="button" className="button plain" onClick={() => setShare(SHARE * 100)}>Back to the real {SHARE * 100}%</button></p>}
    {own && other && <p>We also trained the network with all moments. For new persons it was worse: {table.head[1]} {other[1]} instead of {own[1]}.</p>}
    <p className="hint">The limit comes from other persons. For some new persons it does not fit, and then every piece gives an alarm.</p>
  </>;
}

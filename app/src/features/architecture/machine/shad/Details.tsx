/** What opens behind a "+": the calculation of this very minute, with the real numbers of the network. */
import { useMemo, useState } from "react";
import { CUT, FEATURES, GAPS, KERNELS, NARROW, TOP, block, highestMinutes } from "../../../../engine/reader";
import { partName } from "../../../../engine/storage";
import { FILTER_COLOURS, VIEW_COLOURS } from "../paint";
import { Op, Term, n2, path } from "../Terms";
import { readings, sensorName, twinsOf, type Part, type Thought } from "./think";

interface Props { thought: Thought; part: Part; t: number }
const W = 560;

export function Views({ thought: k, part, t }: Props) {
  const strength = (s: number) => [0, 1, 2].reduce((m, v) => Math.max(m, Math.abs(part.input[(s * 3 + v) * k.T + t])), 0);
  const [chosen, setChosen] = useState(() => part.sensors.map((_, s) => s).sort((a, b) => strength(b) - strength(a))[0]);
  const s = Math.min(chosen, part.sensors.length - 1), name = part.sensors[s], count = 180, from = t - count + 1, size = part.weights("size");
  const lines = useMemo(() => [...twinsOf(part.name), part.name].map((p) => readings(k.pack, p, name)), [k, part, name]);
  let low = Infinity, top = -Infinity;
  for (const l of lines) for (let i = Math.max(0, from); i <= t; i++) if (!Number.isNaN(l[i])) { low = Math.min(low, l[i]); top = Math.max(top, l[i]); }
  const span = top - low || 1, y = (v: number) => 88 - ((v - low) / span) * 78, value = (v: number) => part.input[(s * 3 + v) * k.T + t];
  return <>
    <h2>One sensor, three questions</h2>
    <p>A busy hour moves all servers. A failure moves one. So the network never sees the plain reading.</p>
    <label className="pick">Sensor <select value={s} onChange={(e) => setChosen(+e.target.value)}>{part.sensors.map((n, i) => <option key={n} value={i}>{sensorName(n)}</option>)}</select></label>
    <svg className="plot" viewBox={`0 0 ${W} 112`} role="img" aria-label={`${sensorName(name)} of ${partName(part.name)} and of its two twins, the last ${count} minutes`}>
      <rect width={W} height="96" rx="4" className="paper" />
      {lines.map((l, i) => <path key={i} d={path(l, from, count, y)} className={i === 2 ? "this" : "twin"} />)}
      <text x="4" y="109">{count} minutes ago</text><text x={W - 4} y="109" textAnchor="end">now</text></svg>
    <p className="keys"><span><i className="this" />{partName(part.name)}</span><span><i className="twin" />its two twins</span></p>
    <ul className="three">{["Against its twins", "Against its own past", "Missing readings"].map((q, v) => <li key={q} style={{ borderColor: VIEW_COLOURS[v] }}>
      <strong>{q}</strong><small>{["Different from the two other servers, more than usual?", "Different from its own middle value so far?", "Silent while the neighbours report?"][v]}</small>
      <svg viewBox="0 0 160 44" aria-hidden="true"><path d="M0 22H160" className="zero" /><path d={path(part.input, (s * 3 + v) * k.T + Math.max(0, from), Math.min(count, t + 1), (x) => 22 - x * 3.3, 0, 160)} style={{ stroke: VIEW_COLOURS[v] }} /></svg>
      <b>{n2(value(v))}</b><small>times the usual size</small></li>)}</ul>
    <details><summary>The exact steps</summary>
      <p>Logarithm of the reading, minus the average logarithm of the twins, minus the middle of this difference so far. Then divided by the usual size, learned from normal recordings.</p>
      <p className="sum"><Term v={n2(value(0) * size[s * 3])} name="difference" /><Op>÷</Op><Term v={n2(size[s * 3])} name="usual size" /><Op>=</Op><Term v={n2(value(0))} name="goes in" strong colour={VIEW_COLOURS[0]} /></p>
      <p>Nothing goes in above {CUT} or below −{CUT}. {part.sensors.length} sensors × 3 views = {part.channels} rows.</p></details>
  </>;
}

const TABS = ["Start", "Block 1", "Block 2", "Block 3"];
export function Blocks({ thought: k, part, t, tab, onTab }: Props & { tab: number; onTab: (k: number) => void }) {
  const T = k.T, w = part.weights, out = part.maps[tab], loudest = Array.from({ length: FEATURES }, (_, c) => c).sort((a, b) => out[b * T + t] - out[a * T + t]);
  const [wanted, setWanted] = useState<number | null>(null), c = wanted ?? loudest[0];
  const inner = useMemo(() => (tab ? block(part.maps[tab - 1], T, tab - 1, w) : null), [part, tab]);
  return <>
    <h2>{tab ? `${TABS[tab]}: what happened before this minute?` : "Start: which sensors move together?"}</h2>
    <div className="sheet-tabs" role="group" aria-label="Layer">{TABS.map((name, i) => <button key={name} type="button" aria-pressed={i === tab} onClick={() => { onTab(i); setWanted(null); }}>{name}</button>)}</div>
    <p>{tab ? "Three filters slide over the past, all at the same time. A short one sees sudden jumps. A long one sees slow changes." : `${part.channels} rows become ${FEATURES} features. A feature is a mix that the network invented for itself.`}</p>
    <div className="cells" role="group" aria-label={`The ${FEATURES} features at this minute`}>{Array.from({ length: FEATURES }, (_, i) => <button key={i} type="button" aria-pressed={i === c} aria-label={`Feature ${i + 1}: ${n2(out[i * T + t])}`} onClick={() => setWanted(i)}><i style={{ height: `${Math.min(100, (out[i * T + t] / (out[loudest[0] * T + t] || 1)) * 100)}%` }} /></button>)}</div>
    <p className="hint">Feature {c + 1} of {FEATURES}{wanted === null ? ", the strongest now" : ""}. Choose a bar for another one.</p>
    {inner ? <Filters {...{ part, t, T, c, inner, b: tab - 1 }} /> : <Mix {...{ part, t, T, c }} />}
  </>;
}

function Mix({ part, t, T, c }: { part: Part; t: number; T: number; c: number }) {
  const w = part.weights("start.weight"), parts = Array.from({ length: part.channels }, (_, i) => ({ i, weight: w[c * part.channels + i], x: part.input[i * T + t] })).map((p) => ({ ...p, gives: p.weight * p.x })).sort((a, b) => Math.abs(b.gives) - Math.abs(a.gives));
  const some = parts.slice(0, 6), rest = parts.slice(6).reduce((s, p) => s + p.gives, part.weights("start.bias")[c]), sum = some.reduce((s, p) => s + p.gives, rest), top = Math.max(...some.map((p) => Math.abs(p.gives)), Math.abs(rest), 0.01);
  const bar = (v: number) => <svg viewBox="-50 0 100 14" aria-hidden="true"><path d="M0 0V14" className="zero" /><rect x={Math.min(0, (v / top) * 48)} width={Math.abs((v / top) * 48)} y="2" height="10" rx="1.5" className={v < 0 ? "less" : "more"} /></svg>;
  return <><table className="mix"><thead><tr><th scope="col">Sensor and view</th><th scope="col">Goes in</th><th scope="col">Weight</th><th scope="col" colSpan={2}>Adds</th></tr></thead>
    <tbody>{some.map((p) => <tr key={p.i}><th scope="row"><i style={{ background: VIEW_COLOURS[p.i % 3] }} />{sensorName(part.sensors[Math.floor(p.i / 3)])}</th><td>{n2(p.x)}</td><td>× {n2(p.weight)}</td><td>{bar(p.gives)}</td><td>{n2(p.gives)}</td></tr>)}
      <tr><th scope="row">All others together</th><td /><td /><td>{bar(rest)}</td><td>{n2(rest)}</td></tr></tbody></table>
    <p className="sum"><Term v={n2(sum)} name="sum" /><Op>→</Op><Term v={n2(Math.max(0, sum))} name="feature, never below 0" strong colour="#1d57c4" /></p></>;
}

function Filters({ part, t, T, c, inner, b }: { part: Part; t: number; T: number; c: number; inner: ReturnType<typeof block>; b: number }) {
  const row = part.maps[b].subarray(c * T, (c + 1) * T), gap = GAPS[b], count = (KERNELS[2] - 1) * gap + 7, from = t - count + 1, step = W / count, w = part.weights, name = `blocks.${b}.`;
  let top = 0.01; for (let i = Math.max(0, from); i <= t; i++) top = Math.max(top, row[i]);
  const filters = KERNELS.map((K, i) => { const f = w(`${name}branches.${i}.weight`).subarray(c * K, (c + 1) * K); let sum = w(`${name}branches.${i}.bias`)[c]; for (let q = 0; q < K; q++) { const at = t - (K - 1 - q) * gap; if (at >= 0) sum += f[q] * row[at]; } return { K, f, sum }; });
  const big = Math.max(...filters.flatMap((f) => Array.from(f.f, Math.abs))), total = inner.filtered[c * T + t], added = inner.added[c * T + t], before = row[t], few = Array.from({ length: NARROW }, (_, i) => inner.few[i * T + t]), wide = Math.max(...few.map(Math.abs), 0.01);
  const reduce = w(`${name}mix.0.weight`), widen = w(`${name}mix.1.weight`), most = Math.max(...Array.from(reduce, Math.abs)), mostOut = Math.max(...Array.from({ length: NARROW }, (_, i) => Math.abs(widen[c * NARROW + i])));
  return <>
    <svg className="plot" viewBox={`0 0 ${W} 214`} role="img" aria-label={`Three filters with ${KERNELS.join(", ")} weights on feature ${c + 1}`}>
      <rect width={W} height="62" rx="4" className="paper" /><path d={path(row, from, count, (v) => 58 - (v / top) * 50)} className="this" />
      {filters.map(({ K, f }, i) => { const y0 = 92 + i * 46; return <g key={K} style={{ color: FILTER_COLOURS[i] }}>
        <rect x={W - ((K - 1) * gap + 1) * step} y={y0 - 20} width={((K - 1) * gap + 1) * step} height="40" rx="4" className="reach" />
        {Array.from(f, (v, q) => <rect key={q} x={W - ((K - 1 - q) * gap + 1) * step + 0.5} width={Math.max(1.5, step - 1)} y={v > 0 ? y0 - (v / big) * 18 : y0} height={Math.max(0.6, (Math.abs(v) / big) * 18)} className="weight" />)}</g>; })}
      <rect x={W - step} width={step} height="214" className="nowline" /></svg>
    <p className="hint">Bars are the learned weights: up counts for, down counts against. The yellow line is this minute. Nothing after it is used.</p>
    <p className="sum">{filters.map((f, i) => <span key={f.K} className="run">{i > 0 && <Op>+</Op>}<Term v={n2(f.sum)} name={`${["short", "medium", "long"][i]}, ${(f.K - 1) * gap + 1} min`} colour={FILTER_COLOURS[i]} /></span>)}<Op>=</Op><Term v={n2(total)} name="together" strong /></p>
    <h3>A narrow middle: {FEATURES} → {NARROW} → {FEATURES}</h3>
    <svg className="plot" viewBox={`0 0 ${W} 112`} role="img" aria-label={`${FEATURES} features squeezed into ${NARROW} numbers and back`}>
      {Array.from({ length: FEATURES }, (_, i) => few.map((_, q) => { const v = Math.abs(reduce[q * FEATURES + i]) / most; return v > 0.42 ? <path key={`${i}-${q}`} d={`M${9 + i * 17.5} 12L${105 + q * 50} 52`} className={reduce[q * FEATURES + i] > 0 ? "wire" : "wire less"} style={{ strokeWidth: v * 1.6 }} /> : null; }))}
      {few.map((_, q) => { const v = widen[c * NARROW + q] / mostOut; return <path key={q} d={`M${105 + q * 50} 58L${9 + c * 17.5} 98`} className={v > 0 ? "wire" : "wire less"} style={{ strokeWidth: Math.abs(v) * 3 }} />; })}
      {Array.from({ length: FEATURES }, (_, i) => <g key={i}><circle cx={9 + i * 17.5} cy="10" r="5" className={i === c ? "node on" : "node"} /><circle cx={9 + i * 17.5} cy="100" r="5" className={i === c ? "node on" : "node"} /></g>)}
      {few.map((v, q) => <circle key={q} cx={105 + q * 50} cy="55" r={4 + (Math.abs(v) / wide) * 6} className={v > 0 ? "few" : "few less"} />)}</svg>
    <p className="hint">All features meet here. With room for only {NARROW} numbers, the block must keep what matters.</p>
    <h3>The shortcut</h3>
    <p className="sum"><Term v={n2(before)} name="came in" /><Op>+</Op><Term v={n2(added)} name="the block adds" /><Op>=</Op><Term v={n2(before + added)} name="goes on" strong colour="#1d57c4" /></p>
    <p className="hint">The old value always goes on. A block only adds what it found.</p></>;
}

export function Judge({ thought: k, part, t }: Props) {
  const gate = part.gate[t], judge = part.judge[t], score = part.score[t];
  return <>
    <h2>Two opinions, one score</h2>
    <p>One output says how suspicious this minute looks. The other one, the gate, says how much this minute matters.</p>
    <p className="sum big"><Term v={n2(gate)} name="gate, 0 to 1" colour="#1d57c4" /><Op>×</Op><Term v={n2(judge)} name="suspicion" colour="#c8202f" /><Op>=</Op><Term v={n2(score)} name="score" strong /></p>
    <div className={score > k.limit ? "against hot" : "against"}><i style={{ width: `${Math.max(0, Math.min(100, (score / k.limit / 2) * 100))}%` }} /><em style={{ left: "50%" }}>limit {n2(k.limit)}</em></div>
    <p>{score > k.limit ? "This minute is over the limit. One minute is not enough: the alarm asks for more." : "This minute is under the limit."}</p>
    <details><summary>The exact steps</summary><p>Both read the same {FEATURES} features of this minute.</p><p>Suspicion: a weighted sum of {FEATURES} features. Gate: {FEATURES} → {NARROW} numbers, squeezed between −1 and 1, then 1 number between 0 and 1.</p></details>
  </>;
}

export function Answer({ thought: k, part, t }: Props) {
  const top = highestMinutes(part.score, t), level = part.alarm[t], most = Math.max(k.limit * 1.4, part.score[top[0]]), y = (v: number) => 130 - Math.max(0, v / most) * 116;
  return <>
    <h2>One strange minute is no alarm</h2>
    <p>We take the {TOP} highest minutes of {partName(part.name).toLowerCase()} so far. Their average must pass the limit.</p>
    <svg className="plot" viewBox={`0 0 ${W} 152`} role="img" aria-label={`The ${TOP} highest minutes. Their average is ${n2(level)}, the limit is ${n2(k.limit)}`}>
      {top.map((m, i) => <g key={i}><rect x={10 + i * 45} width="34" y={y(part.score[m])} height={130 - y(part.score[m])} rx="2" className={part.score[m] > k.limit ? "bar hot" : "bar"} /><text x={27 + i * 45} y="146" textAnchor="middle">{new Date(k.time[m]).toISOString().slice(11, 16)}</text></g>)}
      <path d={`M0 ${y(k.limit)}H${W}`} className="limit" /><text x={W - 2} y={y(k.limit) - 5} textAnchor="end">limit</text><path d={`M0 ${y(level)}H${W}`} className="mean" /><text x={W - 2} y={y(level) + (level > k.limit ? -5 : 14)} textAnchor="end">average</text></svg>
    <p className="sum"><Term v={n2(level)} name={`average of ${TOP}`} strong colour={level > k.limit ? "#c8202f" : undefined} /><Op>{level > k.limit ? ">" : "≤"}</Op><Term v={n2(k.limit)} name="limit" /><Op>→</Op><Term v={level > k.limit ? "Alarm" : "No alarm"} name="for this part" strong /></p>
    <dl className="who"><div><dt>When</dt><dd>the first minute over the limit</dd></div><div><dt>Where</dt><dd>the part with the highest average</dd></div><div><dt>What</dt><dd>fixed rules look at the readings of that part. This is not the network.</dd></div></dl>
    <p className="hint">The limit comes from normal recordings: 5% of them would cross it.</p>
  </>;
}

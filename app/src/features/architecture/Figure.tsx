/** A model as a drawing, like the figures in a paper: layers from left to right, with the real numbers inside. Every layer can be opened. */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { Art, Box, Figure as Plan, Layer, Shot } from "./figures";
import { Icon } from "../../ui/Icons";

/** Light paper to dark blue, the same steps for every picture. */
const STEPS = [[238, 244, 250], [156, 190, 238], [29, 87, 196], [16, 32, 66]];
const shade = (t: number) => { const at = Math.min(2.999, Math.max(0, t) * 3), i = Math.floor(at), m = at - i; return STEPS[i].map((v, k) => Math.round(v + (STEPS[i + 1][k] - v) * m)); };
const bytes = (s: Shot) => Uint8Array.from(atob(s.data), (c) => c.charCodeAt(0));
const pictures = new Map<string, string>();
/** The table as a small image: one pixel for each number. */
function pictureOf(s: Shot) {
  if (!pictures.has(s.data)) {
    const canvas = document.createElement("canvas"), c = Object.assign(canvas, { width: s.columns, height: s.rows }).getContext("2d");
    if (!c) return "";
    const pixels = c.createImageData(s.columns, s.rows);
    bytes(s).forEach((v, i) => pixels.data.set([...shade(v / 255), 255], i * 4));
    c.putImageData(pixels, 0, 0);
    pictures.set(s.data, canvas.toDataURL());
  }
  return pictures.get(s.data)!;
}

const between = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Place that a layer needs. A long table is drawn wide, many features are drawn high. */
function sizeOf(art: Art): [number, number] {
  switch (art.kind) {
    case "map": return [between(26 + Math.sqrt(art.shot.real[1]) * 4, 50, 98), between(26 + Math.sqrt(art.shot.real[0]) * 9, 46, 128)];
    case "cells": return [22, between(art.shot.rows * 13, 60, 176)];
    case "lines": return [138, 104];
    case "bars": return [134, 26 * art.bars.length + 6];
    case "path": return [178, 30 * (art.asked.length + 1)];
    case "many": return [130, 100];
    case "words": return [150, 23 * (art.words.length + (art.last ? 1 : 0)) + 4];
    case "result": return [104, 76];
  }
}
const cut = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1)}…` : text);

function Drawing({ art, w, h }: { art: Art; w: number; h: number }): ReactNode {
  const clip = useId();
  if (art.kind === "map") return <>
    {Array.from({ length: art.deep ?? 0 }, (_, i) => (art.deep ?? 0) - i).map((k) => <rect key={k} x={k * 5} y={-k * 5} width={w} height={h} className="sheet" />)}
    <image href={pictureOf(art.shot)} width={w} height={h} preserveAspectRatio="none" style={{ imageRendering: "pixelated" }} /><rect width={w} height={h} className="edge" /></>;
  if (art.kind === "cells") {
    const all = bytes(art.shot), shown = Math.min(all.length, Math.floor(h / 12)), step = h / shown, r = Math.min(step * 0.42, 8);
    return Array.from({ length: shown }, (_, i) => <circle key={i} cx={w / 2} cy={step * (i + 0.5)} r={r} fill={`rgb(${shade(all[Math.floor((i * all.length) / shown)] / 255)})`} className="cell" />);
  }
  if (art.kind === "lines") {
    const flat = [...art.lines.flatMap((l) => l.values), ...(art.band ? [...art.band[0], ...art.band[1]] : [])].filter((v): v is number => v !== null);
    const low = Math.min(...flat, art.limit ?? Infinity), high = Math.max(...flat, art.limit ?? -Infinity), y = (v: number) => h - 6 - ((v - low) / (high - low || 1)) * (h - 12);
    const x = (i: number, count: number, from = 0) => ((i + from) / Math.max(1, count - 1)) * w;
    const path = (l: (typeof art.lines)[number]) => { let up = true; return l.values.map((v, i) => { if (v === null) { up = true; return ""; } const s = `${up ? "M" : "L"}${x(i, l.of ?? l.values.length, l.from).toFixed(1)} ${y(v).toFixed(1)}`; up = false; return s; }).join(""); };
    return <>
      <clipPath id={clip}><rect width={w} height={h} rx="4" /></clipPath><rect width={w} height={h} rx="4" className="paper" />
      <g clipPath={`url(#${clip})`}>
        {art.marks?.map(([a, b], i) => <rect key={i} x={a * w} width={(b - a) * w} height={h} className="mark" />)}
        {art.cuts && Array.from({ length: art.cuts - 1 }, (_, i) => <line key={i} x1={((i + 1) / art.cuts!) * w} x2={((i + 1) / art.cuts!) * w} y2={h} className="slice" />)}
        {art.band && <path className="band" d={`${art.band[0].map((v, i) => `${i ? "L" : "M"}${x(i, art.band![3], art.band![2])} ${y(v)}`).join("")}${art.band[1].map((v, i) => `L${x(i, art.band![3], art.band![2])} ${y(v)}`).reverse().join("")}Z`} />}
        {[...art.lines].reverse().map((l, i) => <path key={i} d={path(l)} className={`line ${l.look ?? "pen"}`} />)}
        {art.limit !== undefined && <line x2={w} y1={y(art.limit)} y2={y(art.limit)} className="limit" />}
      </g><rect width={w} height={h} rx="4" className="edge" /></>;
  }
  if (art.kind === "bars") {
    const most = Math.max(...art.bars.map((b) => Math.abs(b.value)), 1e-9), step = h / art.bars.length;
    return art.bars.map((b, i) => <g key={b.name} transform={`translate(0 ${i * step})`}><text y={step * 0.42} className="tiny left">{cut(b.name, 17)}</text><text x={w} y={step * 0.42} className="tiny right">{b.text ?? b.value.toLocaleString("en")}</text>
      <rect y={step * 0.54} width={w} height={step * 0.26} rx="2" className="paper" /><rect y={step * 0.54} width={Math.max(1, (Math.abs(b.value) / most) * w)} height={step * 0.26} rx="2" className={b.hot ? "hot" : "cool"} /></g>);
  }
  if (art.kind === "path") {
    const step = h / (art.asked.length + 1);
    return <>{art.asked.map((a, i) => { const x = 10 + i * 7, y = step * i + step / 2; return <g key={i}>
      <path d={`M${x} ${y}L${x + 7} ${y + step}`} className="way" /><path d={`M${x} ${y}l-9 ${step * 0.5}`} className="other" /><circle cx={x} cy={y} r="5.5" className="node" />
      <text x={x + 12} y={y - 1} className="tiny left">{cut(a.name, 23)}</text><text x={x + 12} y={y + 11} className="tiny left soft">{`${a.value.toLocaleString("en")} < ${a.limit.toLocaleString("en")}? ${a.yes ? "yes" : "no"}`}</text></g>; })}
      <g transform={`translate(${10 + art.asked.length * 7} ${h - step / 2})`}><circle r="6.5" className="leaf" /><text x="13" y="4" className="small left">{art.end}</text></g></>;
  }
  if (art.kind === "many") {
    const most = Math.max(...art.values, art.usual), one = w / art.values.length, y = h - (art.usual / most) * h;
    return <><rect width={w} height={h} rx="4" className="paper" />{art.values.map((v, i) => <rect key={i} x={i * one} y={h - (v / most) * h} width={Math.max(0.4, one * 0.75)} height={(v / most) * h} className="cool" />)}<line x2={w} y1={y} y2={y} className="limit" /><text x={w - 3} y={y - 4} className="tiny right">usual</text></>;
  }
  if (art.kind === "words") {
    const rows = [...art.words.map((word, i) => [word, art.small?.[i] ?? ""]), ...(art.last ? [[art.last, ""]] : [])], step = h / rows.length;
    return rows.map(([word, small], i) => <g key={i} transform={`translate(0 ${i * step})`}><rect y="1.5" width={w} height={step - 3} rx="3" className={art.last && i === rows.length - 1 ? "mark" : "paper"} /><text x="6" y={step / 2 + 4} className="tiny left">{cut(word, small.length > 6 ? 17 : 21)}</text><text x={w - 6} y={step / 2 + 4} className="tiny right strong">{small}</text></g>);
  }
  return <><rect width={w} height={h} rx="8" className={art.good ? "result good" : "result"} /><text x={w / 2} y={h / 2 + 1} className="big">{art.big}</text><text x={w / 2} y={h / 2 + 20} className="tiny soft">{art.small}</text></>;
}

const GAP = 50, MIDDLE = 142, HEIGHT = 292;
function place(layers: Layer[]) {
  let x = 16;
  return layers.map((l) => { const [w, h] = sizeOf(l.art), wide = Math.max(w, 60), deep = l.art.kind === "map" ? (l.art.deep ?? 0) * 5 : 0, spot = { x: x + (wide - w) / 2, y: MIDDLE - h / 2, w, h, middle: x + wide / 2, end: x + (wide + w) / 2 + deep }; x += wide + deep + GAP; return spot; });
}

export function Figure({ plan }: { plan: Plan }) {
  const [chosen, setChosen] = useState(0), [playing, setPlaying] = useState(false), scroll = useRef<HTMLDivElement>(null);
  const spots = useMemo(() => place(plan.layers), [plan]), width = spots.at(-1)!.end + 16, layer = plan.layers[chosen], last = plan.layers.length - 1;
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => (chosen === last ? setPlaying(false) : setChosen(chosen + 1)), 2600);
    return () => clearTimeout(timer);
  }, [playing, chosen, last]);
  useEffect(() => { const box = scroll.current; if (box && box.scrollWidth > box.clientWidth) { const scale = box.scrollWidth / width; box.scrollTo({ left: spots[chosen].middle * scale - box.clientWidth / 2, behavior: "smooth" }); } }, [chosen, spots, width]);
  const go = (k: number) => { setPlaying(false); setChosen(between(k, 0, last)); };
  const [w, h] = sizeOf(layer.art), grow = Math.min(layer.art.kind === "cells" ? 1.1 : 2.6, 330 / w, 250 / h), deep = layer.art.kind === "map" ? 15 : 0;
  const shot = layer.art.kind === "map" || layer.art.kind === "cells" ? layer.art.shot : null, names = layer.art.kind === "lines" ? layer.art.lines.filter((l) => l.name) : [];
  return (
    <div className="figure">
      <div className="figure-head"><p className="hint">{plan.example}</p>
        <button type="button" className="button plain" onClick={() => { if (!playing && chosen === last) setChosen(0); setPlaying(!playing); }}><Icon name={playing ? "pause" : "play"} />{playing ? "Pause" : "Walk through"}</button></div>
      <div className="scroll" ref={scroll}>
        <svg viewBox={`0 0 ${width} ${HEIGHT}`} style={{ minWidth: width * 0.76, maxWidth: width * 1.25 }} role="group" aria-label={`${plan.name}: ${plan.layers.map((l) => l.name).join(", then ")}`}>
          {plan.layers.map((l, k) => { const s = spots[k];
            return <g key={k} className={`layer${k === chosen ? " on" : ""}`} role="button" tabIndex={0} aria-pressed={k === chosen} aria-label={`${l.name}, ${l.shape}`} onClick={() => go(k)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(k); } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); go(k + (e.key === "ArrowRight" ? 1 : -1)); ([...e.currentTarget.parentElement!.querySelectorAll(".layer")][between(k + (e.key === "ArrowRight" ? 1 : -1), 0, last)] as SVGElement).focus({ preventScroll: true }); } }}>
              <rect x={Math.min(s.x, s.middle - 46) - 6} y="24" width={Math.max(s.end - s.x, 92) + 12} height={HEIGHT - 32} rx="8" className="back" />
              <g transform={`translate(${s.x} ${s.y})`}><Drawing art={l.art} w={s.w} h={s.h} /></g>
              <text x={s.middle} y={HEIGHT - 42} className="name">{l.name}</text><text x={s.middle} y={HEIGHT - 24} className="shape">{l.shape}</text></g>; })}
          {plan.layers.map((l, k) => k > 0 && <Between key={k} a={plan.layers[k - 1]} b={l} from={spots[k - 1]} to={spots[k]} lit={k === chosen} under={plan.jumps?.some(([, b]) => b === k)} />)}
          {plan.jumps?.map(([a, b]) => { const x1 = spots[a].middle + 8, x2 = spots[b].x - 15, top = 44;
            return <g key={a} className="jump"><path d={`M${x1} ${spots[a].y - 16}V${top + 8}q0 -8 8 -8H${x2 - 8}q8 0 8 8V${MIDDLE - 9}`} /><circle cx={x2} cy={MIDDLE} r="8" /><path d={`M${x2 - 4} ${MIDDLE}h8m-4 -4v8`} /></g>; })}
        </svg>
      </div>
      <div className="figure-open">
        <svg key={chosen} viewBox={`-3 ${-3 - deep} ${w + deep + 6} ${h + deep + 6}`} style={{ width: (w + deep + 6) * grow }} aria-hidden="true"><Drawing art={layer.art} w={w} h={h} /></svg>
        <div aria-live={playing ? "off" : "polite"}><h3>{layer.name} <small>{layer.shape}</small></h3><p>{layer.does}</p><p><strong>Comes out:</strong> {layer.out}</p>
          {names.length > 0 && <p className="keys">{names.map((l) => <span key={l.name}><i className={l.look ?? "pen"} />{l.name}</span>)}</p>}
          {shot && <p className="keys"><span>{shot.low.toLocaleString("en")}<i className="scale" />{shot.high.toLocaleString("en")}</span>{shot.columns < shot.real[1] || (layer.art.kind === "map" && shot.rows < shot.real[0]) ? <span>Shown smaller than it is</span> : null}</p>}
          <div className="row"><button type="button" className="round" disabled={chosen === 0} onClick={() => go(chosen - 1)} aria-label="Layer before"><Icon name="left" /></button><small>{chosen + 1} of {last + 1}</small><button type="button" className="round" disabled={chosen === last} onClick={() => go(chosen + 1)} aria-label="Next layer"><Icon name="right" /></button></div></div>
      </div>
      {plan.fan && <Fan {...plan.fan} />}
      {plan.inside && <Inside {...plan.inside} />}
      {plan.looks && <div className="figure-part"><h3>{plan.looks.title}</h3><div className="figure-looks"><img src={pictureOf(plan.looks.shot)} alt="" /><p>{plan.looks.text}</p></div></div>}
    </div>
  );
}

/** Break a text into lines of at most `most` letters, where the words allow it. */
const short = (text: string, most: number) => text.split(" ").reduce<string[]>((lines, word) => { const line = lines.at(-1); if (line !== undefined && `${line} ${word}`.length <= most) lines[lines.length - 1] = `${line} ${word}`; else lines.push(word); return lines; }, []);

type Spot = ReturnType<typeof place>[number];
/** The arrow with its work. Between two columns of neurons it is a net of lines, because every one is connected to every other. */
function Between({ a, b, from, to, lit, under }: { a: Layer; b: Layer; from: Spot; to: Spot; lit: boolean; under?: boolean }) {
  const x1 = from.end + 5, x2 = to.x - 6, middle = (from.end + to.x) / 2, words = short(b.op ?? "", 8);
  const dense = b.art.kind === "cells" && b.op?.startsWith("Linear") || (a.art.kind === "cells" && b.op?.startsWith("Linear") && b.art.kind !== "cells");
  const ends = (s: Spot, l: Layer) => { const count = l.art.kind === "cells" ? 8 : l.art.kind === "result" ? 1 : 7; return Array.from({ length: count }, (_, i) => s.y + (s.h * (i + 0.5)) / count); };
  return <g className={`between${lit ? " on" : ""}`}>
    {dense ? <path className="mesh" d={ends(from, a).flatMap((y1) => ends(to, b).map((y2) => `M${from.end + 1} ${y1}L${to.x - 1} ${y2}`)).join("")} /> : <path className="arrow" d={`M${x1} ${MIDDLE}H${x2}m-6 -5l6 5l-6 5`} />}
    {words.map((word, i) => <text key={i} x={middle} y={under ? MIDDLE + 22 + i * 13 : dense ? 34 + i * 13 : MIDDLE - 12 - (words.length - 1 - i) * 13} className="op">{word}</text>)}</g>;
}

/** Which earlier values reach the last moment. Every dot is one moment in one layer, its colour is the average of its features. */
function Fan({ gaps, length, maps }: NonNullable<Plan["fan"]>) {
  const step = 8, high = 34, rows = gaps.length + 1, y = (k: number) => 14 + (rows - 1 - k) * high;
  const { dots, lines, reach } = useMemo(() => {
    const reach: Set<number>[] = Array.from({ length: rows }, () => new Set()); reach[rows - 1].add(length - 1);
    let lines = "";
    for (let k = rows - 1; k > 0; k--) for (const t of reach[k]) for (const back of [0, 1, 2]) { const s = t - back * gaps[k - 1]; if (s < 0) continue; reach[k - 1].add(s); lines += `M${s * step + 6} ${y(k - 1)}L${t * step + 6} ${y(k)}`; }
    const dots = maps.map((m) => { const all = bytes(m), mean = Array.from({ length: m.columns }, (_, c) => { let sum = 0; for (let r = 0; r < m.rows; r++) sum += all[r * m.columns + c]; return sum / m.rows; }), low = Math.min(...mean), high = Math.max(...mean); return mean.map((v) => (v - low) / (high - low || 1)); });
    return { dots, lines, reach };
  }, [maps]);
  const width = length * step + 74;
  return <div className="figure-part"><h3>How far does it look back?</h3><p>The last moment, at the top right, collects from three dots below, and each of them from three more. With gaps of {gaps.join(", ")} a few layers reach {reach[0].size} values.</p>
    <div className="scroll"><svg viewBox={`0 0 ${width} ${y(0) + 16}`} style={{ minWidth: width * 0.8, maxWidth: width * 1.15 }} className="fan" role="img" aria-label={`A tree of connections from the last moment back to ${reach[0].size} earlier values`}>
      <path d={lines} />{dots.map((row, k) => <g key={k}>{row.map((v, t) => <circle key={t} cx={t * step + 6} cy={y(k)} r={reach[k].has(t) ? 3.3 : 2} fill={reach[k].has(t) ? `rgb(${shade(0.25 + v * 0.75)})` : "#d5dee3"} />)}<text x={length * step + 10} y={y(k) + 4}>{k ? `gap ${gaps[k - 1]}` : "start"}</text></g>)}
    </svg></div></div>;
}

/** One block from the inside, as boxes with shortcuts. */
function Inside({ title, times, boxes, jumps, text }: NonNullable<Plan["inside"]>) {
  const wide = (b: Box) => ("split" in b ? 78 : b.kind === "add" ? 24 : b.kind === "dense" ? 150 : 112), gap = 26, middle = 96;
  let x = 96;
  const spots = boxes.map((b) => { const s = { x, w: wide(b) }; x += s.w + gap; return s; }), end = x - gap, width = end + 62;
  const wrap = (t: string) => t.replace(/ → /g, "→").split(", ").flatMap((part) => short(part, 14)).map((line) => line.replace(/→/g, " → "));
  const arrow = (a: number, b: number, k: string | number) => <path key={k} className="arrow" d={`M${a} ${middle}H${b - 2}m-5 -4l5 4l-5 4`} />;
  return <div className="figure-part"><h3>{title}</h3>
    <div className="scroll"><svg viewBox={`0 0 ${width} 184`} style={{ minWidth: width * 0.8, maxWidth: width * 1.15 }} className="inside" role="img" aria-label={`${times} ${boxes.map((b) => ("split" in b ? b.split.join(" and ") : b.text === "+" ? "add" : b.text)).join(", then ")}`}>
      <rect x="62" y="12" width={end - 62 + 24} height="160" rx="14" className="frame" /><text x="29" y={middle + 6} className="times">{times}</text>
      {arrow(66, spots[0].x, "in")}{spots.slice(1).map((s, k) => arrow(spots[k].x + spots[k].w + 2, s.x, k))}{arrow(end + 2, end + 50, "out")}
      {jumps.map(([a, b]) => { const from = spots[a].x - 14, to = spots[b].x + spots[b].w / 2; return <path key={a} className="arrow jump" d={`M${from} ${middle}V34q0 -8 8 -8H${to - 8}q8 0 8 8V${middle - 15}m-4 -5l4 5l4 -5`} />; })}
      {boxes.map((b, k) => { const s = spots[k];
        if ("split" in b) return <g key={k}>{b.split.map((t, i) => { const y = middle - 48 + i * 34; return <g key={t} className={b.kind}><rect x={s.x} y={y} width={s.w} height="28" rx="6" /><text x={s.x + s.w / 2} y={y + 18}>{t}</text></g>; })}</g>;
        if (b.kind === "add") return <g key={k} className="add"><circle cx={s.x + s.w / 2} cy={middle} r="12" /><path d={`M${s.x + 6} ${middle}h12m-6 -6v12`} /></g>;
        const lines = wrap(b.text), high = Math.max(44, lines.length * 15 + 14);
        return <g key={k} className={b.kind}><rect x={s.x} y={middle - high / 2} width={s.w} height={high} rx="7" />{lines.map((t, i) => <text key={i} x={s.x + s.w / 2} y={middle + 4.5 + (i - (lines.length - 1) / 2) * 15}>{t}</text>)}</g>; })}
    </svg></div><p>{text}</p></div>;
}

/** Several drawings with one row of names above them. */
export function Figures({ plans, title }: { plans: Plan[]; title?: string }) {
  const [open, setOpen] = useState(plans[0]?.id), plan = plans.find((p) => p.id === open) ?? plans[0];
  if (!plan) return null;
  return <div className="figures">{title && <h3>{title}</h3>}
    {plans.length > 1 && <div className="figure-tabs" role="group" aria-label="Choose a drawing">{plans.map((p) => <button key={p.id} type="button" aria-pressed={p === plan} onClick={() => setOpen(p.id)}>{p.name}</button>)}</div>}
    <Figure key={plan.id} plan={plan} /></div>;
}

/** The whole idea in one picture: dataset, sample, model, answer. Learning runs above, use runs below. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DATASETS, detailsOf, problemsOf } from "../../catalog/datasets";
import { architectureLink, caseLink, findCase } from "../../catalog/domains";
import { EXAMPLE, FIRST_OF, MODELS, modelOf, setOf } from "../../catalog/flows";
import { source, useLoad } from "../../data";
import type { Machine, Report, Warning } from "../../data/source";
import { linePath } from "../../ui/Chart";
import { Icon, type IconName } from "../../ui/Icons";
import { Drawing } from "../welcome/Drawings";
import { CAN, LAST, flowOf, type Flow } from "./flow";

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** How long each step stays, in milliseconds. The finished picture stays longest. */
const STAY = [1300, 1300, 1300, 1000, 1200, 3800];
/** The next angle that brings a place to the pointer on the shortest way. */
const turnTo = (now: number, place: number, places: number) => { const want = (-360 / places) * place, away = ((want - now) % 360 + 540) % 360 - 180; return now + away; };

/** Where the wheel stands for a problem. */
function standAt(one: string | null) {
  const id = one ? setOf(one) : DATASETS[0].id, k = DATASETS.findIndex((d) => d.id === id), shown = one ?? FIRST_OF[id]!;
  return { set: id, one: shown as string | null, outer: turnTo(0, k, DATASETS.length), inner: turnTo(0, DATASETS[k].cases.indexOf(shown), DATASETS[k].cases.length) };
}

export function Flowmap({ machines, warnings, reports, now, onPick }: { /** the picked problem. null: the picture shows one dataset after the other */ now: string | null; machines: Machine[]; warnings: Warning[]; reports: Report[]; onPick: (id: string) => void }) {
  const [at, setAt] = useState(() => standAt(now));
  const [step, setStep] = useState(() => (still() ? LAST : 0)), [touring, setTouring] = useState(() => !still() && !now), [seen, setSeen] = useState(true), [more, setMore] = useState(false), place = useRef<HTMLElement>(null);
  const { value: found } = useLoad(() => source.architecture(), []);
  const index = DATASETS.findIndex((d) => d.id === at.set), set = DATASETS[index], model = modelOf(at.set, at.one), one = at.one ? findCase(at.one)! : null;
  const machine = machines.find((m) => m.name === at.one), flow = machine ? flowOf(machine, warnings, reports) : null;

  const go = (id: string, next: string | null) => {
    const k = DATASETS.findIndex((d) => d.id === id), cases = DATASETS[k].cases;
    setAt((old) => ({ set: id, one: next, outer: turnTo(old.outer, k, DATASETS.length), inner: next ? turnTo(old.inner, cases.indexOf(next), cases.length) : old.inner }));
    setStep(still() ? LAST : 0);
  };
  const choose = (id: string, next: string | null) => { setTouring(false); go(id, next); if (next) onPick(next); };
  useEffect(() => { if (now && now !== at.one) { setTouring(false); go(setOf(now), now); } }, [now]);
  // It rests when nobody can see it.
  useEffect(() => { const watch = new IntersectionObserver(([e]) => setSeen(e.isIntersecting)); watch.observe(place.current!); return () => watch.disconnect(); }, []);
  useEffect(() => {
    if (!seen || (step === LAST && !touring)) return;
    const wait = setTimeout(() => { if (step < LAST) setStep(step + 1); else { const next = DATASETS[(index + 1) % DATASETS.length]; go(next.id, FIRST_OF[next.id]); } }, STAY[step]);
    return () => clearTimeout(wait);
  }, [step, touring, seen, at]);

  const lit = (n: number) => (step === n ? "lit now" : step > n ? "lit" : "");
  const can = CAN[model.id], missed = !!flow && !flow.found;
  const answers: { name: string; icon: IconName; can: boolean; text: string | null }[] = [
    { name: "Problem?", icon: missed ? "cross" : "tick", can: true, text: flow ? (missed ? "Missed" : "Found") : null }, { name: "When?", icon: "clock", can: true, text: flow?.when ?? null },
    { name: "Where?", icon: "pin", can: can.where, text: flow?.where ?? null }, { name: "What?", icon: "tag", can: can.what, text: flow?.what ?? null }];
  return (
    <section ref={place} className={`map${touring || step < LAST ? " runs" : ""}`} aria-label="How a problem is found">
      <div className="map-grid">
        <div className="wheel">
          <svg viewBox="-100 -100 200 200" aria-hidden="true"><circle r="97" className="w-outer" /><circle r="98.500" className="w-ticks" /><circle r="58" className="w-inner" /><circle r="31" className="w-middle" /><path d="M57 -9L98 -17A99 99 0 0 1 98 17L57 9A58 58 0 0 0 57 -9z" className="w-beam" /></svg>
          <Ring turn={at.outer} radius={38.5}>{DATASETS.map((d) => ({ id: d.id, name: d.name, on: d.id === at.set, label: `${d.name}, ${d.domain}`, pick: () => choose(d.id, FIRST_OF[d.id]), show: <><Drawing id={d.id} /><span>{d.name}</span></> }))}</Ring>
          <Ring key={at.set} turn={at.inner} radius={22} small>{problemsOf(set).map((c) => ({ id: c.id, name: c.short, on: c.id === at.one, label: c.short, pick: () => choose(at.set, c.id), show: <Drawing id={c.id} /> }))}</Ring>
          <div className="wheel-middle" key={`${at.set} ${at.one}`}>{at.one ? <Drawing id={at.one} /> : <Icon name="lock" size={34} />}</div>
        </div>
        <p className="wheel-name" key={at.one ?? at.set}><strong>{set.name}</strong><span>{one ? one.one.short : set.domain}</span></p>

        <Split learn={step >= 2} use={step >= 1} />
        <div className={`box many ${lit(2)}`}><h3>Learns from</h3><span className="stack-art"><Icon name="stack" size={46} /></span><strong key={model.from}>{model.from}</strong></div>
        <div className={`box one ${lit(1)}`}><h3>One sample</h3>{machine && flow ? <Sample key={machine.name} machine={machine} flow={flow} /> : <><span className="stack-art"><Icon name="lock" size={40} /></span><strong>Licence not clear</strong></>}</div>

        <i className={`pipe upper ${step >= 2 ? "on" : ""}`} aria-hidden="true" />
        <i className={`pipe lower ${step >= 4 ? "on use" : ""}`} aria-hidden="true" />
        <div className={`box train ${lit(2)}`}><h3>Training</h3>
          <ul>{MODELS.map((m) => <li key={m.id}><button type="button" aria-pressed={m === model} aria-label={m.name} title={m.name} onClick={() => choose(setOf(EXAMPLE[m.id]), EXAMPLE[m.id])}><Icon name={m.icon} size={24} /><span>{m.name}</span></button></li>)}</ul></div>
        <div className={`hand ${step >= 3 ? "on" : ""}`}><i className="pipe" aria-hidden="true" /><span><Icon name="lock" size={16} />{model.gives}</span></div>
        <div className={`box use ${lit(4)}`}><h3>In use</h3><span className="use-art" key={model.id}><Icon name={model.icon} size={48} /></span><strong>{model.name}</strong></div>

        <i className={`pipe last ${step >= LAST ? "on use" : ""}`} aria-hidden="true" />
        <div className={`box answer ${lit(LAST)}`}><h3>Answer</h3>
          <ul>{answers.map((a, k) => { const on = step >= LAST && a.can && (!!a.text || !flow); return <li key={a.name} className={`${on ? "on" : ""}${missed && k === 0 && on ? " bad" : ""}`} style={{ "--k": k } as CSSProperties}><Icon name={a.icon} size={26} /><span>{a.name}</span><b>{on && a.text ? a.text : a.can ? "" : "Not asked"}</b></li>; })}</ul></div>
      </div>
      <p className="map-foot">
        {!still() && <button type="button" className="round" aria-label={touring ? "Pause the picture" : "Play the picture"} title={touring ? "Pause" : "Play"} onClick={() => { setTouring(!touring); if (!touring && step === LAST) setStep(0); }}><Icon name={touring ? "pause" : "play"} /></button>}
        <a className="button go" href={one ? architectureLink(one.domain.id) : "#/how"}><Icon name="flow" />See training and use in full</a>
        {one && <a className="button plain" href={caseLink(one.one.id)}><Icon name="target" />Open this problem</a>}
        <button type="button" className="button plain" aria-expanded={more} onClick={() => { setMore(!more); setTouring(false); }}><Icon name="help" />Details<Icon name="down" /></button>
      </p>
      {more && found && <dl className="map-more">{([["Dataset", `${set.name}, ${set.domain.toLowerCase()}`], ...(one ? [["Question", one.one.question]] : []), ...(flow ? [["Sample", `A part of ${flow.length}, ${machine!.sensors[flow.sensor].label.toLowerCase()}`]] : []), ...(model.id === "seanet" ? [] : [["Score", set.score ? `${set.score(found)}, ${set.meaning}` : set.meaning]]), ...detailsOf(set, found).filter(([k]) => model.id !== "seanet" || k !== "Method")] as [string, string][]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}<div><dt>Source</dt><dd><a href={set.source} target="_blank" rel="noreferrer">{set.name}</a></dd></div></dl>}
    </section>
  );
}

interface Place { id: string; name: string; on: boolean; label: string; pick: () => void; show: ReactNode }
/** Places on a turning circle. The pictures stay upright. */
function Ring({ turn, radius, small, children }: { turn: number; radius: number; small?: boolean; children: Place[] }) {
  return <ul className={small ? "ring small" : "ring"} style={{ "--turn": `${turn}deg`, "--r": `${radius}cqi` } as CSSProperties}>
    {children.map((p, k) => <li key={p.id} style={{ "--a": `${(360 / children.length) * k}deg` } as CSSProperties}><button type="button" aria-pressed={p.on} aria-label={p.label} title={p.name} onClick={p.pick}>{p.show}</button></li>)}</ul>;
}

/** From the wheel to both ways. Two drawings: beside each other, or below each other on a phone. */
const Split = ({ learn, use }: { learn: boolean; use: boolean }) => <div className="split" aria-hidden="true">
  <svg className="wide" viewBox="0 0 100 100" preserveAspectRatio="none"><path className={learn ? "on" : ""} d="M0 50C60 50 30 21 100 21" /><path className={use ? "on use" : ""} d="M0 50C60 50 30 79 100 79" /></svg>
  <svg className="tall" viewBox="0 0 100 100" preserveAspectRatio="none"><path className={learn ? "on" : ""} d="M50 0C50 60 24 30 24 100" /><path className={use ? "on use" : ""} d="M50 0C50 60 76 30 76 100" /></svg></div>;

/** The real readings around the problem. Yellow: the model marked it. Red dashes: it missed it. */
function Sample({ machine, flow }: { machine: Machine; flow: Flow }) {
  const { from, to } = flow.view, { value: r } = useLoad(() => source.readings(machine.name, flow.sensor, from, to, 160), []);
  const W = 200, H = 96, x = (t: number) => ((t - from) / (to - from)) * W;
  const values = r ? [...r.low, ...r.high].filter((v): v is number => v !== null) : [], low = Math.min(...values), high = Math.max(...values);
  const a = Math.max(0, x(flow.mark.from)), b = Math.min(W, Math.max(a + 5, x(flow.mark.to)));
  return <><svg className="sample" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${machine.sensors[flow.sensor].label}, with the problem marked`}>
    <rect width={W} height={H} rx="5" className="sample-paper" /><rect x={a} width={b - a} y="3" height={H - 6} rx="3" className={flow.found ? "sample-mark" : "sample-mark missed"} />
    {values.length > 0 && <path d={linePath(r!, x, (v) => H - 12 - ((v - low) / (high - low || 1)) * (H - 24))} />}</svg><strong>{flow.length}</strong></>;
}

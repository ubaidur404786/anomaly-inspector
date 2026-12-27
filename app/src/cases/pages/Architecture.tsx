/** How the system works: one diagram for all, and one page for each field. Every measured number comes from results/. */
import { useEffect, useRef, useState } from "react";
import type { Architecture as Found, Machine, Table } from "../data/source";
import { source, useLoad } from "../data";
import { BESIDE, FIELDS, SYSTEM, filesOf, fill, snake, type Field, type Step } from "../lib/architecture";
import { DOMAINS, architectureLink, caseLink } from "../lib/domains";
import { METHODS, type Formula, type Method } from "../lib/methods";
import { allFigures, figuresOf, type Recording } from "../lib/figures";
import { Figures } from "../parts/Figure";
import { Icon, Picture } from "../parts/Icons";

export function Architecture({ machines, field: id }: { machines: Machine[]; field?: string }) {
  const { value, error } = useLoad(() => source.architecture(), []);
  if (!value) return <div className="page"><h1>How it works</h1><p className={error ? "warn" : undefined}>{error ?? "Loading…"}</p></div>;
  const field = FIELDS.find((f) => f.id === id);
  return field ? <FieldPage field={field} found={value} machines={machines} /> : <System found={value} />;
}

/** The drawings of a method. They come in their own file, so the page is there before them. */
function Inside({ id, recording, title }: { id: string; recording?: Recording; title?: string }) {
  const { value, error } = useLoad(() => source.layers(), []);
  if (!value) return <p className={error ? "warn" : "hint"}>{error ?? "Loading the drawing…"}</p>;
  return <Figures title={title} plans={id === "all" ? allFigures(value) : figuresOf(id, value, recording)} />;
}

function System({ found }: { found: Found }) {
  const [open, setOpen] = useState(SYSTEM[2].id), step = [...SYSTEM, ...BESIDE].find((s) => s.id === open)!;
  const panel = useRef<HTMLElement>(null);
  const choose = (id: string) => { setOpen(id); panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
  return (
    <div className="page">
      <h1>How it works</h1>
      <p className="lead">From a reading to a clear answer. Choose a box to see what happens there.</p>
      <div className="panel">
        <h2>From sensor to card</h2>
        <Flow label="The way of a reading" steps={SYSTEM.map((s) => [s.name, s.short])} chosen={SYSTEM.indexOf(step)} onChoose={(k) => choose(SYSTEM[k].id)} />
        <h3>Beside it: a look ahead</h3>
        <Flow label="The way of a forecast" steps={BESIDE.map((s) => [s.name, s.short])} chosen={BESIDE.indexOf(step)} onChoose={(k) => choose(BESIDE[k].id)} />
      </div>
      <section ref={panel} className="panel" aria-live="polite"><StepText step={step} found={found} /></section>
      <section className="panel"><h2>Look inside the models</h2><p>Each drawing shows one model with a real example. The pictures are the real answers of its layers. Choose a layer to open it.</p><Inside id="all" /></section>
      <section className="panel"><h2>What runs in your browser</h2><p>Most answers here were calculated before and saved. Two things are calculated while you watch: the check of your own file, and the page “Checks” with five checks, SEA-Net and the network for storage systems.</p><p><a href="#/how">How the checks work, with data and licences</a></p></section>
      <h2>One method for each field</h2>
      <p>Open a field to see its data, its method with formulas, the test, and where it fails.</p>
      <ul className="fields">{FIELDS.map((f) => {
        const domain = DOMAINS.find((d) => d.id === f.id)!;
        return <li key={f.id}><a href={architectureLink(f.id)}><Picture id={f.id} /><strong>{domain.name}</strong><span>{f.methods.map((m) => METHODS[m].name).join(". ")}.</span></a></li>;
      })}</ul>
    </div>
  );
}

function StepText({ step, found }: { step: Step; found: Found }) {
  return <>
    <h2>{step.name}</h2>
    {step.text.map((t) => <p key={t}>{fill(t, found.numbers)}</p>)}
    <From files={filesOf(step.text, found.numbers)} />
    {step.formula && <Maths formula={step.formula} />}
    {step.tables?.map((t) => <Results key={t} table={found.tables[t]} />)}
  </>;
}

function FieldPage({ field, found, machines }: { field: Field; found: Found; machines: Machine[] }) {
  const domain = DOMAINS.find((d) => d.id === field.id)!, say = (t: string) => fill(t, found.numbers);
  const own = domain.cases.flatMap((c) => { const m = machines.find((x) => x.name === c.id); return m?.method ? [{ ...m.method, id: c.id, short: c.short }] : []; });
  const data = field.data.flatMap((d) => [d.shape, d.labels, d.split]);
  return (
    <div className="page">
      <a className="up" href={architectureLink()}><Icon name="left" />How it works</a>
      <header className="page-head"><h1>{domain.name}</h1>{field.id === "more" && <span className="stamp bad">Method not ready</span>}</header>
      <p className="lead">{field.problem}</p>
      <p className="row">{domain.cases.map((c) => <a key={c.id} className="button plain" href={caseLink(c.id)}>{c.short}</a>)}</p>

      <section className="panel"><h2>The data</h2>
        {field.data.map((d) => <div key={d.name} className="datum"><h3>{d.name}</h3>
          <dl>{([["Source", d.source], ["Licence", d.licence], ["Size", d.shape], ["True answers", d.labels], ["Used for", d.split]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{say(v)}</dd></div>)}</dl></div>)}
        <From files={filesOf(data, found.numbers)} /></section>

      {field.methods.map((id) => <MethodText key={id} id={id} method={METHODS[id]} found={found} recording={field.id === "machine" || field.id === "taxi" ? field.id : "server"} />)}
      {field.tables.some((t) => t.startsWith("forecast")) && <section className="panel"><h2>The look ahead</h2><p>The forecast runs beside the check. It is a ready model, the same for all fields. More about it is on the page <a href={architectureLink()}>How it works</a>.</p><Inside id="forecast" /></section>}

      <section className="panel"><h2>The test</h2>
        <p>The marked row is the one the app uses. A table without a mark compares parts that work together.</p>
        {field.tables.map((t) => <Results key={t} table={found.tables[t]} />)}
        {own.length > 0 && <><h3>On the recordings of this website</h3>
          <ul className="own">{own.map((m) => <li key={m.id}><a href={caseLink(m.id)}>{m.short}</a><span>{m.result} {m.tested}</span></li>)}</ul></>}</section>

      <section className="panel"><h2>Where it fails</h2>
        <ul className="steps">{field.weak.map((w) => <li key={w}>{say(w)}</li>)}</ul>
        <From files={filesOf(field.weak, found.numbers)} /></section>
    </div>
  );
}

function MethodText({ id, method, found, recording }: { id: string; method: Method; found: Found; recording: Recording }) {
  const say = (t: string) => fill(t, found.numbers), parts = method.parts.flatMap((p) => [p.layers, p.size, p.input, p.output]);
  return (
    <section className="panel">
      <h2>{method.name}</h2>
      <p>{say(method.idea)}</p>
      <Flow label={method.name} steps={method.flow.map(([a, b]) => [say(a), say(b)])} />
      <Inside id={id} recording={recording} title="Look inside, with a real example" />
      <div className="scroll"><table><thead><tr>{["Part", "Built from", "Size", "Goes in", "Comes out"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{method.parts.map((p) => <tr key={p.name}><th scope="row">{p.name}</th><td>{say(p.layers)}</td><td>{say(p.size)}</td><td>{say(p.input)}</td><td>{say(p.output)}</td></tr>)}</tbody></table></div>
      <From files={filesOf([method.idea, ...parts, ...method.flow.flat()], found.numbers)} />
      {method.formulas.map((f) => <Maths key={f.name} formula={f} />)}
    </section>
  );
}

function Maths({ formula: f }: { formula: Formula }) {
  return (
    <div className="maths">
      <h3>{f.name}</h3>
      {/* Our own fixed text from lib/methods.ts, never data. */}
      <div className="scroll" dangerouslySetInnerHTML={{ __html: `<math display="block">${f.math}</math>` }} />
      <p>{f.words}</p>
      <dl>{f.symbols.map(([s, meaning]) => <div key={s}><dt>{s}</dt><dd>{meaning}</dd></div>)}</dl>
      <p className="example"><strong>Example with invented numbers.</strong> {f.example.given} <span>{f.example.sum} = {f.example.result}</span></p>
    </div>
  );
}

function Results({ table: t }: { table: Table }) {
  return (
    <div className="results">
      <h3>{t.title}</h3>
      <div className="scroll"><table><thead><tr>{t.head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{t.rows.map((r) => <tr key={r[0]} className={r[0] === t.used ? "used" : undefined}><th scope="row">{r[0]}{r[0] === t.used && <small> (used)</small>}</th>{r.slice(1).map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody></table></div>
      {t.note && <p className="hint">{t.note}</p>}
      <From files={[t.from]} />
    </div>
  );
}

const From = ({ files }: { files: string[] }) => (files.length ? <small className="from">Numbers from: {files.join(", ")}</small> : null);

/** Boxes with arrows, drawn as SVG in the width there is. With `onChoose` every box is a button. */
function Flow({ steps, label, chosen, onChoose }: { steps: [string, string][]; label: string; chosen?: number; onChoose?: (k: number) => void }) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const { boxes, arrows, height } = snake(steps.length, width - 4);
  return (
    <div ref={box} className="flow">
      {width > 0 && <svg viewBox={`-2 -2 ${width} ${height + 4}`} width={width} height={height + 4} role={onChoose ? "group" : "img"} aria-label={onChoose ? label : `${label}: ${steps.map((s) => s.join(", ")).join("; then ")}`}>
        {arrows.map((a, k) => { const dx = Math.sign(a.x2 - a.x1), dy = Math.sign(a.y2 - a.y1);
          return <path key={k} className="arrow" d={`M${a.x1 + dx * 3} ${a.y1 + dy * 3}L${a.x2 - dx * 4} ${a.y2 - dy * 4}m${-dx * 7 - dy * 5} ${-dy * 7 - dx * 5}l${dx * 7 + dy * 5} ${dy * 7 + dx * 5}l${-dx * 7 + dy * 5} ${-dy * 7 + dx * 5}`} />; })}
        {steps.map(([name, short], k) => { const b = boxes[k];
          return <g key={name} transform={`translate(${b.x} ${b.y})`} className={k === chosen ? "on" : undefined} {...(onChoose && { role: "button", tabIndex: 0, "aria-pressed": k === chosen, "aria-label": `${name}: ${short}`, onClick: () => onChoose(k), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onChoose(k); } } })}>
            <rect width={b.w} height={b.h} rx="8" /><text x={b.w / 2} y="26" className="name">{name}</text><text x={b.w / 2} y="45">{short}</text></g>; })}
      </svg>}
    </div>
  );
}

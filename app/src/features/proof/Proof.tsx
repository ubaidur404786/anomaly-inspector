/** Can you trust it? All test results in one place, the failures too. */
import { useNumbers } from "../../data";
import { fill } from "../../catalog/architecture";
import { DOMAINS, architectureLink, caseLink } from "../../catalog/domains";
import { OPEN, OWN, RULES, VERDICTS, failed, marksOf, trust } from "../../catalog/verdicts";
import type { Known } from "../start/Start";

export function Proof({ machines, warnings }: Known) {
  const { value: numbers, error } = useNumbers();
  if (!numbers) return <div className="page"><h1>Can you trust it?</h1><p className={error ? "warn" : undefined}>{error ?? "Loading…"}</p></div>;
  const say = (t: string) => fill(t, numbers), marks = marksOf(machines, warnings);
  const cases = DOMAINS.flatMap((d) => d.cases.flatMap((c) => { const machine = machines.find((m) => m.name === c.id); return machine ? [{ ...c, machine, field: d.name }] : []; }));
  const bad = cases.filter((c) => failed(c.machine)), rest = cases.filter((c) => !failed(c.machine));
  const list = (some: typeof cases) => <ul className="own">{some.map((c) => <li key={c.id}><a href={caseLink(c.id)}>{c.field}: {c.short}</a><span>{say(trust(c.machine)).replace("On this recording: ", "")}</span></li>)}</ul>;
  return (
    <div className="page">
      <h1>Can you trust it?</h1>
      <p className="lead">Not everywhere. Here is what we measured, and where it fails.</p>
      <ul className="verdicts">{[...VERDICTS, OWN].map((v) => (
        <li key={v.id} className="panel">
          <div className="panel-head"><h2>{DOMAINS.find((d) => d.id === v.id)?.name ?? "Your own file"}</h2><span className={`stamp ${v.look}`}>{v.stamp}</span></div>
          <p>{say(v.result)}</p><p className="hint">{say(v.but)}</p>
          <p><a href={v.id === "own" ? "#/own" : architectureLink(v.id)}>{v.id === "own" ? "Try your own file" : "See the full test"}</a></p>
        </li>))}</ul>
      <section className="panel"><h2>Failures you can open</h2><p>On these recordings our method found nothing right.</p>{list(bad)}</section>
      <section className="panel"><h2>All other recordings on this website</h2>{list(rest)}</section>
      <section className="panel"><h2>Can you believe the reasons?</h2><p>For the heartbeats we also tested the explanations: we repaired the blamed beat and looked if the alarm stops.</p><p><a href="#/trust">See these tests</a></p></section>
      <section className="panel"><h2>What you marked</h2>
        {marks.length ? <div className="scroll"><table><thead><tr>{["Machine", "Real problems", "False alarms", "Not marked yet"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{marks.map((m) => <tr key={m.machine.name}><th scope="row">{m.machine.title}</th><td>{m.real}</td><td>{m.wrong}</td><td>{m.open}</td></tr>)}</tbody></table></div>
          : <p>You have not marked a warning yet. Open <a href="#/overview">All warnings</a> and say which ones were right. Your marks are counted here, and they change no result above.</p>}</section>
      <section className="panel"><h2>What nobody has shown yet</h2><ul className="steps">{OPEN.map((t) => <li key={t}>{t}</li>)}</ul></section>
      <section className="panel"><h2>How we test</h2><ul className="steps">{RULES.map((t) => <li key={t}>{say(t)}</li>)}</ul></section>
    </div>
  );
}

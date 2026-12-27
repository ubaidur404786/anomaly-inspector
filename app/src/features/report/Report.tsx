/** One answer on paper: #/report/<warning>, or #/report/<machine>/<from>-<to> for a marked stretch. */
import { useState } from "react";
import type { Answer, Machine, Question } from "../../data/source";
import { source, useLoad } from "../../data";
import { Card } from "../investigate/Card";
import { Chart } from "../../ui/Chart";
import { date, historyLink, moment, parse, readView, roomFor, type View } from "../../lib/time";
import { truthOf } from "../../catalog/verdicts";
import type { Known } from "../start/Start";

export function Report({ route, ...known }: Known & { route: string[] }) {
  const { machines, warnings } = known, stretch = readView(route[2]);
  let name = "";
  try { name = decodeURIComponent(route[1] ?? ""); } catch { /* a broken address */ }
  const warning = stretch ? undefined : warnings.find((w) => String(w.id) === name), machine = machines.find((m) => m.name === (warning?.machine ?? name));
  const { value: found, error } = useLoad(async () => (stretch && machine ? source.investigate(machine.name, stretch.from, stretch.to) : null), [name, route[2]]);
  if (!machine || (!warning && !stretch)) return <div className="page"><h1>Report</h1><p>This warning does not exist any more.</p><p><a href="#/overview">All warnings</a></p></div>;
  const answer = warning?.answer ?? found;
  if (!answer) return <div className="page"><h1>Report</h1><p className={error ? "warn" : undefined}>{error ?? "Looking at the readings…"}</p></div>;
  return <Sheet {...known} machine={machine} answer={answer} stretch={stretch ?? { from: parse(warning!.since), to: parse(warning!.until) }} question={warning ? { warning: warning.id } : { machine: machine.name, ...stretch! }} warning={warning?.id} />;
}

function Sheet({ machine, answer, stretch, question, warning: id, warnings, reports: every }: Known & { machine: Machine; answer: Answer; stretch: View; question: Question; warning?: number }) {
  const first = parse(machine.first), last = parse(machine.last), room = id === undefined ? 0 : roomFor(machine, last - first), axis = machine.axis ?? "date";
  const view = { from: Math.max(first, stretch.from - room), to: Math.min(last, stretch.to + room) };
  // The sensor of the answer can be a value of the method that has no line of its own.
  const wanted = answer.where?.sensors[0] ?? "", sensor = machine.sensors[wanted] ? wanted : machine.rule?.sensor ?? Object.keys(machine.sensors)[0], { label, unit } = machine.sensors[sensor];
  const { value: readings, error } = useLoad(() => source.readings(machine.name, sensor, view.from, view.to, 600), [machine.name, sensor, view.from, view.to]);
  const own = warnings.filter((w) => w.machine === machine.name), reports = every.filter((r) => r.machine === machine.name), warning = own.find((w) => w.id === id);
  const truth = warning && truthOf(machine, warning, reports), [note, setNote] = useState("");
  return (
    <div className="page report">
      <div className="row tools"><a className="up" href={historyLink(machine.name, view)}>Back to the chart</a><button type="button" className="button go" onClick={() => print()}>Print or save as PDF</button><span className="hint">For a PDF choose “Save as PDF” as the printer.</span></div>
      <header className="page-head"><h1>Report: {machine.title}</h1></header>
      <p>{machine.about}</p>
      <p className="hint">{axis === "date" ? <>Readings from {date(view.from)}, {moment(view.from).split(", ")[1]} to {date(view.to)}, {moment(view.to).split(", ")[1]}.</> : <>From {moment(view.from, axis)} to {moment(view.to, axis)}, recorded without a date.</>} Report made on {new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.</p>
      <section className="panel"><h2>{label}</h2>
        {error ? <p className="warn">{error}</p> : <Chart readings={readings} view={view} unit={unit} percent={unit === "%"} axis={axis} truth={machine.truth} label={`${label} of ${machine.title}`} height={260} limit={sensor === machine.rule?.sensor ? machine.rule.limit : undefined}
          warnings={own.map((w) => ({ from: parse(w.raised), to: parse(w.until), label: "Warning" }))} reports={reports.map((r) => ({ from: parse(r.start), to: parse(r.end), label: r.text }))} />}</section>
      <Card answer={answer} question={question} machine={machine} paper />
      {(warning?.verdict || truth) && <section className="panel"><h2>Was it right?</h2>{warning?.verdict && <p>Marked by the user: <strong>{warning.verdict === "real" ? "real problem" : "false alarm"}</strong>.</p>}{truth && <p>{truth.text}.</p>}</section>}
      <section className="panel notes"><h2><label htmlFor="note">Your note</label></h2><textarea id="note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was found and done? This text is only for the print, it is not saved." />{note && <p className="written">{note}</p>}</section>
      <p className="hint">Made with Anomaly Inspector, a prototype. A warning can be wrong, and a problem can be missed. Decide only after a check of the machine.</p>
    </div>
  );
}

import { useState } from "react";
import type { Warning } from "../../data/source";
import { Card } from "../investigate/Card";
import { Icon } from "../../ui/Icons";
import { date, duration, historyLink, moment, parse, roomFor } from "../../lib/time";
import { DOMAINS, caseLink } from "../../catalog/domains";
import { money, reportOf } from "../../lib/format";
import type { Known } from "../start/Start";

/** The table grows by this many rows, so hundreds of heartbeats do not slow the page down. */
const ROWS = 25;

export function Overview({ machines: everything, warnings: every, reports, onMark }: Known) {
  const [field, setField] = useState(DOMAINS[0].id), [rowsShown, setRowsShown] = useState(ROWS), [picked, setPicked] = useState<number | null>(null);
  const names = DOMAINS.find((d) => d.id === field)!.cases.map((c) => c.id), inField = (id: string) => DOMAINS.find((d) => d.id === id)!.cases.map((c) => c.id);
  const machines = everything.filter((m) => names.includes(m.name)), warnings = every.filter((w) => names.includes(w.machine));
  const open = warnings.filter((w) => !w.verdict), marked = warnings.filter((w) => w.verdict);
  const chosen = warnings.find((w) => w.id === picked) ?? open[0] ?? marked[0];
  const machineOf = (w: Warning) => machines.find((m) => m.name === w.machine)!;
  const room = (w: Warning) => { const m = machineOf(w); return roomFor(m, parse(m.last) - parse(m.first)); };
  const priced = machines.some((m) => m.stops !== false);
  const table = (rows: Warning[], name: string) => (
    <div className="scroll">
      <table className="alerts">
        <caption>{name}</caption>
        <thead><tr><th>Machine</th><th>Warned</th>{priced ? <><th>Cost if it stops</th><th>Time left</th></> : <th>What</th>}</tr></thead>
        <tbody>{rows.slice(0, rowsShown).map((w) => {
          const { cost, facts } = w.answer;
          return (
            <tr key={w.id} className={w === chosen ? "open" : undefined} onClick={() => setPicked(w.id)}>
              <td><button type="button" aria-pressed={w === chosen}>{machineOf(w).title}</button>{w.verdict && <small className={w.verdict}>{w.verdict === "real" ? "Real problem" : "False alarm"}</small>}{reportOf(w, reports) && <small>{machineOf(w).method ? "The data marks it too" : "Failure was reported"}</small>}</td>
              <td>{moment(parse(w.raised), machineOf(w).axis)}<small>Lasted {duration(parse(w.until) - parse(w.since), machineOf(w).axis)}</small></td>
              {priced ? <><td>{cost ? money(cost.at_risk, cost.currency) : "Not known"}</td><td>{facts?.hours_left == null ? "Not known" : duration(facts.hours_left * 3600000)}</td></> : <td>{w.answer.type}</td>}
            </tr>);
        })}</tbody>
      </table>
      {rows.length > rowsShown && <p><button type="button" className="button plain" onClick={() => setRowsShown(rowsShown + ROWS)}>Show more ({rows.length - rowsShown} left)</button></p>}
    </div>
  );
  return (
    <div className="page">
      <h1>All warnings</h1>
      <div className="choice" role="group" aria-label="Field">{DOMAINS.map((d) => { const n = every.filter((w) => !w.verdict && inField(d.id).includes(w.machine)).length;
        return <button type="button" key={d.id} aria-pressed={d.id === field} onClick={() => { setField(d.id); setPicked(null); setRowsShown(ROWS); }}>{d.name} <small>{n}</small></button>; })}</div>
      <ul className="machines">{machines.map((m) => {
        const count = open.filter((w) => w.machine === m.name).length;
        return (
          <li key={m.name} className="panel">
            <div className="panel-head"><h2>{m.title}</h2><span className="stamp">Replay</span></div>
            <p>{m.about}</p>
            <p className="hint">{(m.axis ?? "date") === "date" ? <>Recorded data, {date(parse(m.first))} to {date(parse(m.last))}</> : "Recorded data without a date"}</p>
            <p className="panel-foot"><strong className={count ? "bad" : "good"}><Icon name={count ? "cross" : "tick"} /> {count ? `${count} open warning${count === 1 ? "" : "s"}` : "No open warnings"}</strong><a href={caseLink(m.name)}>Open History</a></p>
          </li>);
      })}</ul>
      <div className="board">
        <section className="panel">
          <h2>Warnings</h2>
          <p className="hint">{priced && "The most money comes first, then the least time left. "}Mark each one, and it leaves the open list.</p>
          {open.length ? table(open, "Open") : <p className="empty">{marked.length ? "You have marked every warning." : "No warnings in this field."}</p>}
          {marked.length > 0 && table(marked, "Marked by you")}
        </section>
        {chosen && <Card answer={chosen.answer} question={{ warning: chosen.id }} machine={machineOf(chosen)} verdict={chosen.verdict} onMark={(v) => { setPicked(chosen.id); onMark(chosen.id, v); }}
          link={historyLink(chosen.machine, { from: parse(chosen.since) - room(chosen), to: parse(chosen.until) + room(chosen) })} />}
      </div>
    </div>
  );
}

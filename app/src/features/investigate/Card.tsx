/** The answer: label, cause and explanation. Everything else stays closed until somebody wants it. */
import type { ReactNode } from "react";
import type { Answer, Architecture, Machine, Question, Report, Verdict } from "../../data/source";
import { useNumbers } from "../../data";
import { fill } from "../../catalog/architecture";
import { trust } from "../../catalog/verdicts";
import { duration, moment, parse, reportLink } from "../../lib/time";
import { money, number } from "../../lib/format";
import { Icon } from "../../ui/Icons";
import { Why } from "./Why";
import { causeOf, explain, labelOf } from "./words";

interface Props { answer: Answer; /** what the AI is asked to describe */ question: Question; machine: Machine; verdict?: Verdict; onMark?: (verdict: Verdict) => void; link?: string; /** what the data says about this warning */ truth?: { real: boolean; text: string } | null; /** for the printed report: nothing to press, everything open */ paper?: boolean }

export function Card({ answer, question, machine, verdict, onMark, link, truth, paper }: Props) {
  const { facts, where, cost, evidence } = answer, axis = machine.axis, { value: numbers } = useNumbers();
  if (answer.label === "Normal" || !facts || !where)
    return (
      <section className="panel card" aria-label="Answer">
        <h2><Icon name="tick" /> Nothing unusual found here</h2>
        <p>{machine.rule ? `${machine.title} did not work above its warning limit for ${duration(machine.rule.lasting_hours * 3600000)} or longer.` : machine.method ? "No warning in this stretch." : `Our model says this looks normal (${answer.sure}).`}</p>
        <p className="hint">This is not a guarantee. A small or new kind of problem can be missed.</p>
        <Folds><Tested machine={machine} numbers={numbers} paper={paper} /></Folds>
        {machine.note && <p className="honest">{machine.note}</p>}
      </section>
    );
  const sensor = machine.sensors[where.sensors[0]], cause = causeOf(machine, answer), agree = evidence.length === 5 ? ` (${evidence.filter((e) => e.agrees).length} of 5 agree)` : "";
  return (
    <section className="panel card" aria-label="Answer">
      <header>
        <h2>{labelOf(machine, answer)}</h2>
        <span className="stamp">{machine.own ? "Your file" : "Saved result"}</span>
      </header>
      <p className="hint">{link && `${machine.title} · `}{moment(parse(where.start), axis)} to {moment(parse(where.end), axis)}{truth && <> · <strong className={truth.real ? "good" : "bad"}>{truth.text}</strong></>}</p>
      <dl>
        <div><dt>{cause.title}</dt><dd><strong>{cause.main}</strong>{cause.note && <small>{cause.note}</small>}</dd></div>
        <div><dt>Explanation</dt><dd><Why key={JSON.stringify(question)} text={explain(machine, answer)} question={question} paper={paper} /></dd></div>
      </dl>
      <Folds>
        <Fold title="What to do" open={paper}>{answer.steps.length ? <><ol className="steps">{answer.steps.map((s) => <li key={s.do}>{s.do} <small>{s.source ? <>Source: <a href={s.source.url} target="_blank" rel="noreferrer">{s.source.title}</a></> : "General advice"}</small></li>)}</ol>
          {answer.call && <p>Who can help: <strong>{answer.call}</strong></p>}</> : <p>No step in the list fits this case.</p>}</Fold>
        {evidence.length > 0 && <Fold title={`What the checks saw${agree}`} open={paper}>
          <ul className="evidence">{evidence.map((e) => <li key={e.name} className={e.agrees ? undefined : "calm"}><Icon name={e.agrees ? "bell" : "tick"} /><span><strong>{e.name}</strong> {e.text}</span></li>)}</ul></Fold>}
        {machine.stops !== false && <Fold title="Cost if it stops" open={paper}>
          <p>{cost ? <><strong>{money(cost.at_risk, cost.currency)}</strong> <small>Estimate: {cost.formula}.{cost.example_prices && " These are example prices, not yours."}</small></> : "Not known. Enter prices for this machine."}</p>
          <p>Time left: {facts.hours_left === null ? "not known. No limit is set, or the readings show no clear direction." : `about ${duration(facts.hours_left * 3600000)} until your limit.`}</p></Fold>}
        <Tested machine={machine} numbers={numbers} paper={paper} />
        <Fold title="Details" open={paper}>
          <p>Reading: {sensor?.label ?? where.sensors[0]}. Usual level {number(facts.usual, facts.unit)}, furthest reading {number(facts.peak, facts.unit)}, last reading {number(facts.now, facts.unit)}.</p>
          <p>How sure the method is: {answer.sure}.</p>
          {machine.rule && <p>The rule of this machine: warn when it works more than {number(machine.rule.limit, "%")} of an hour and this stays so for {duration(machine.rule.lasting_hours * 3600000)}. Learned from its own healthy weeks.</p>}
          {!machine.method && <p>Shape of the readings: {answer.type}. {machine.rule ? "This name is not reliable for a machine with its own rule." : numbers ? fill("The name was right in {type_right} of our tests.", numbers) : ""}</p>}
        </Fold>
      </Folds>
      {machine.note && <p className="honest">{machine.note}</p>}
      {onMark && (
        <div className="marks" role="group" aria-label="Was this warning right?">
          <span>Was this warning right?</span>
          <button type="button" aria-pressed={verdict === "real"} onClick={() => onMark(verdict === "real" ? null : "real")}>Real problem</button>
          <button type="button" aria-pressed={verdict === "false"} onClick={() => onMark(verdict === "false" ? null : "false")}>False alarm</button>
        </div>
      )}
      {!paper && <p className="row">{link && <a href={link}>See it in History</a>}<a href={reportLink(question)}>Report to print</a></p>}
    </section>
  );
}

/** A problem that the data marks and our method did not see. */
export function MissedCard({ machine, report }: { machine: Machine; report: Report }) {
  const { value: numbers } = useNumbers();
  return (
    <section className="panel card" aria-label="Answer">
      <header><h2>Missed</h2><span className="stamp">Saved result</span></header>
      <p className="hint">{moment(parse(report.start), machine.axis)} to {moment(parse(report.end), machine.axis)}</p>
      <dl>
        <div><dt>What the data says</dt><dd><strong>{report.text}</strong></dd></div>
        <div><dt>Explanation</dt><dd>There is a real problem here, and our method gave no warning.</dd></div>
      </dl>
      <Folds><Tested machine={machine} numbers={numbers} /></Folds>
      {machine.note && <p className="honest">{machine.note}</p>}
    </section>
  );
}

const Folds = ({ children }: { children: ReactNode }) => <div className="folds">{children}</div>;
const Fold = ({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) => <details className="fold" open={open}><summary>{title}</summary><div>{children}</div></details>;
const Tested = ({ machine, numbers, paper }: { machine: Machine; numbers?: Architecture["numbers"]; paper?: boolean }) => (numbers
  ? <Fold title="Test result" open={paper}><p>{fill(trust(machine), numbers)}</p>{!paper && <p><a href="#/proof">See all test results</a></p>}</Fold> : null);

/** The investigate card: what, where, why, cost and next step of one answer. */
import type { Answer, Architecture, Machine, Question, Verdict } from "../data/source";
import { useNumbers } from "../data";
import { fill } from "../lib/architecture";
import { trust } from "../lib/proof";
import { duration, moment, parse, reportLink } from "../lib/time";
import { money, number } from "../lib/words";
import { Icon } from "./Icons";
import { Why } from "./Why";

interface Props { answer: Answer; /** what the AI is asked to describe */ question: Question; machine: Machine; verdict?: Verdict; onMark?: (verdict: Verdict) => void; link?: string; /** for the printed report: nothing to press, everything open */ paper?: boolean }

export function Card({ answer, question, machine, verdict, onMark, link, paper }: Props) {
  const { facts, where, cost } = answer, axis = machine.axis, { value: numbers } = useNumbers();
  if (answer.label === "Normal" || !facts || !where)
    return (
      <section className="panel card" aria-label="Answer">
        <h2><Icon name="tick" /> Nothing unusual found here</h2>
        <p>{machine.rule ? `${machine.title} did not work above its warning limit for ${duration(machine.rule.lasting_hours * 3600000)} or longer.` : machine.method ? `${machine.method.name}: no warning in this stretch.` : `Our model says this looks normal (${answer.sure}).`}</p>
        <Trust machine={machine} numbers={numbers} />
        <p className="hint">This is not a guarantee. A small or new kind of problem can be missed.</p>
        {machine.note && <p className="honest">{machine.note}</p>}
      </section>
    );
  const sensor = machine.sensors[where.sensors[0]];
  return (
    <section className="panel card" aria-label="Answer">
      <header>
        <h2>Something is {answer.sure} {machine.stops === false ? "unusual" : "wrong"} at {machine.title}</h2>
        <span className="stamp">{answer.source === "saved" ? "Saved answer" : "Replay"}</span>
      </header>
      <dl>
        {machine.method && <div><dt>What</dt><dd>{answer.type}</dd></div>}
        <div><dt>What to do</dt><dd>{answer.steps.length ? <><ol className="steps">{answer.steps.map((s) => <li key={s.do}>{s.do} <small>{s.source ? <>Source: <a href={s.source.url} target="_blank" rel="noreferrer">{s.source.title}</a></> : "General advice"}</small></li>)}</ol>
          {answer.call && <p>Who can help: <strong>{answer.call}</strong></p>}</> : "No step in your list fits this case."}</dd></div>
        {machine.stops !== false && <><div><dt>Cost if it stops</dt><dd>{cost ? <><strong>{money(cost.at_risk, cost.currency)}</strong> <small>Estimate: {cost.formula}.{cost.example_prices && " These are example prices, not yours."}</small></> : "Not known. Enter prices for this machine."}</dd></div>
        <div><dt>Time left</dt><dd>{facts.hours_left === null ? <>Not known <small>No limit is set, or the readings show no clear direction.</small></> : `About ${duration(facts.hours_left * 3600000)} until your limit`}</dd></div></>}
        <div><dt>Where</dt><dd>{sensor?.label ?? where.sensors[0]} <small>{moment(parse(where.start), axis)} to {moment(parse(where.end), axis)}</small></dd></div>
        <div><dt>Why</dt><dd><Why key={JSON.stringify(question)} text={answer.why} question={question} paper={paper} /></dd></div>
        {(!machine.method || answer.possible_causes.length > 0) && <div><dt>Possible cause</dt><dd>{answer.possible_causes.length ? <>{answer.possible_causes.join(", ")} <small>A guess from your list, not proven.</small></> : "No guess in your list."}</dd></div>}
        {numbers && <div><dt>Our test</dt><dd>{fill(trust(machine), numbers)}{!paper && <small><a href="#/proof">See all test results</a></small>}</dd></div>}
      </dl>
      {answer.evidence.length > 0 && (
        <section className="evidence"><h3>What the checks saw</h3>
          <ul>{answer.evidence.map((e) => <li key={e.name} className={e.agrees ? undefined : "calm"}><Icon name={e.agrees ? "bell" : "tick"} /><span><strong>{e.name}</strong> {e.text}</span></li>)}</ul></section>
      )}
      {machine.note && <p className="honest">{machine.note}</p>}
      {onMark && (
        <div className="marks" role="group" aria-label="Was this warning right?">
          <span>Was this warning right?</span>
          <button type="button" aria-pressed={verdict === "real"} onClick={() => onMark(verdict === "real" ? null : "real")}>Real problem</button>
          <button type="button" aria-pressed={verdict === "false"} onClick={() => onMark(verdict === "false" ? null : "false")}>False alarm</button>
        </div>
      )}
      <details open={paper}>
        <summary>Details</summary>
        <p>Usual level {number(facts.usual, facts.unit)}, furthest reading {number(facts.peak, facts.unit)}, last reading {number(facts.now, facts.unit)}.</p>
        {machine.rule && <p>The rule of this machine: warn when it works more than {number(machine.rule.limit, "%")} of an hour and this stays so for {duration(machine.rule.lasting_hours * 3600000)}. Learned from its own healthy weeks.</p>}
        {!machine.method && <p>Shape of the readings: {answer.type}. {machine.rule ? "This name is not reliable for a machine with its own rule." : "The name was right in 56% of our tests."}</p>}
      </details>
      {!paper && <p className="row">{link && <a href={link}>See it in the past</a>}<a href={reportLink(question)}>Report to print</a></p>}
    </section>
  );
}

const Trust = ({ machine, numbers }: { machine: Machine; numbers?: Architecture["numbers"] }) => (numbers ? <p><strong>Our test.</strong> {fill(trust(machine), numbers)} <a href="#/proof">See all test results</a></p> : null);

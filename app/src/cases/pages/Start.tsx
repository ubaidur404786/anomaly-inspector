import type { Machine, Report, Verdict, Warning } from "../data/source";
import { source, useLoad } from "../data";
import { Card } from "../parts/Card";
import { Chart } from "../parts/Chart";
import { DAY, HOUR, date, duration, historyLink, moment, parse } from "../lib/time";
import { reportOf, timing } from "../lib/words";

export interface Known { machines: Machine[]; warnings: Warning[]; reports: Report[]; onMark: (id: number, verdict: Verdict) => void }

/** The stored warning that belongs to a reported failure: the one real breakdown we can tell. */
export function Start({ machines, warnings, reports, onMark, onChoose, onTour }: Known & { onChoose: () => void; onTour: () => void }) {
  const story = warnings.map((w) => ({ w, report: reportOf(w, reports) })).find((s) => s.report && !machines.find((m) => m.name === s.w.machine)?.method);
  return (
    <div className="page">
      <header className="hero">
        <h1>Know before it breaks.</h1>
        <p className="lead">See the problem early, order parts at normal prices, and repair in a planned stop instead of an emergency.</p>
        <p className="row">
          <a className="button go" href="#/" onClick={(e) => { e.preventDefault(); document.getElementById("story")?.scrollIntoView({ behavior: "smooth" }); }}>See a real breakdown</a>
          <button type="button" className="button plain" onClick={onChoose}>Find a problem like mine</button>
          <button type="button" className="button plain" onClick={onTour}>Show me around</button>
        </p>
      </header>
      {story ? <Story warning={story.w} report={story.report!} machine={machines.find((m) => m.name === story.w.machine)!} others={warnings.filter((w) => w.machine === story.w.machine && !reportOf(w, reports)).length} onMark={onMark} />
        : <p>No reported breakdown is loaded yet.</p>}
    </div>
  );
}

function Story({ warning, report, machine, others, onMark }: { warning: Warning; report: Report; machine: Machine; others: number; onMark: Known["onMark"] }) {
  const raised = parse(warning.raised), begin = parse(report.start), end = parse(report.end);
  const view = { from: begin - 2 * DAY, to: end + DAY }, sensor = machine.rule?.sensor ?? Object.keys(machine.sensors)[0];
  const { value: readings, error } = useLoad(() => source.readings(machine.name, sensor, view.from, view.to, 800), [machine.name, sensor, view.from]);
  const pause = readings ? longestPause(readings.time, readings.low, begin) : null;
  return (
    <section id="story">
      <h2>One real breakdown: {machine.title}, {date(begin)}</h2>
      <p>{machine.about} The operator reported an air leak. A leaking compressor must work harder to keep its pressure, and that is what we watch.</p>
      <div className="panel">
        <div className="panel-head"><h3>{machine.sensors[sensor].label}</h3><span className="stamp">Replay</span></div>
        {error ? <p className="warn">{error}</p> : <Chart readings={readings} view={view} unit={machine.sensors[sensor].unit} percent limit={machine.rule?.limit} label={`Working time of ${machine.title} around the reported air leak`}
          warnings={[{ from: raised, to: parse(warning.until), label: `Warning ${moment(raised)}` }]} reports={[{ from: begin, to: end, label: report.text }]} />}
      </div>
      <ol className="timeline">
        {pause && <li><strong>{moment(pause.from)}</strong><span>The recorder gets stuck. No usable data for about {Math.round((pause.to - pause.from) / HOUR)} hours.</span></li>}
        <li><strong>{moment(begin)}</strong><span>Reported start of the air leak. The report names the whole day, so the real start can be later.</span></li>
        <li><strong>{moment(parse(warning.since))}</strong><span>There is enough new data again: the compressor works far more than usual.</span></li>
        <li className="now"><strong>{moment(raised)}</strong><span>Our warning, {timing(warning, report)}.</span></li>
        <li><strong>{moment(end)}</strong><span>Reported end, {duration(end - raised)} after the warning.</span></li>
      </ol>
      <p className="honest">In this case we noticed the leak after it began, not before. In the same two months the rule also warned {others} times without a reported failure. This is one breakdown, so it is an example and not a promise. <a href="#/proof">See the final test on later leaks</a></p>
      <Card answer={warning.answer} question={{ warning: warning.id }} machine={machine} verdict={warning.verdict} onMark={(v) => onMark(warning.id, v)} link={historyLink(machine.name, view)} />
    </section>
  );
}

/** The longest stretch without data that ends near the failure. */
export function longestPause(time: number[], low: (number | null)[], near: number) {
  let best: { from: number; to: number } | null = null;
  low.forEach((v, i) => {
    if (v !== null || i === 0 || i === low.length - 1) return;
    const from = time[i - 1], to = time[i + 1];
    if (Math.abs(to - near) < 6 * HOUR && (!best || to - from > best.to - best.from)) best = { from, to };
  });
  return best as { from: number; to: number } | null;
}

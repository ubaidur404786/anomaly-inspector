import { useEffect, useState } from "react";
import type { Answer, Machine, Warning } from "../data/source";
import { source, useLoad } from "../data";
import { Card } from "../parts/Card";
import { Catch } from "../parts/Catch";
import { Chart } from "../parts/Chart";
import { Icon } from "../parts/Icons";
import { HOUR, spansFor, DAY, around, date, duration, historyLink, inside, moment, parse, roomFor, type View } from "../lib/time";
import { missedId, tally, whatOf } from "../lib/nets";
import { MiniMap } from "../parts/MiniMap";
import { Numbers } from "../../parts/Numbers";
import { truthOf } from "../lib/proof";
import type { Known } from "./Start";

/** The past of one machine: zoom, mark a stretch, investigate it. */
export function History({ machine, asked, warnings, reports, onMark }: Pick<Known, "warnings" | "reports" | "onMark"> & { machine: Machine; asked: View | null }) {
  const all = { from: parse(machine.first), to: parse(machine.last) }, view = inside(asked ?? all, all), length = view.to - view.from, axis = machine.axis ?? "date", total = all.to - all.from;
  // By time for the arrows. Without an asked place the clearest warning is open.
  const inOrder = [...warnings].sort((a, b) => parse(a.since) - parse(b.since)), touches = (w: Warning, v: View) => parse(w.since) <= v.to && parse(w.until) >= v.from;
  const clearest = (list: Warning[]) => list.reduce<Warning | undefined>((a, b) => (a && (a.strength ?? 0) >= (b.strength ?? 0) ? a : b), undefined);
  const [open, setOpen] = useState<number | null>(() => clearest(warnings.filter((w) => touches(w, view)))?.id ?? null);
  const at = inOrder.findIndex((w) => w.id === open), warning = at >= 0 && touches(inOrder[at], view) ? inOrder[at] : null;
  const truth = at >= 0 ? truthOf(machine, inOrder[at], reports) : null;
  const show = (next: number) => { const w = inOrder[next], room = roomFor(machine, total); setOpen(w.id); go({ from: parse(w.since) - room, to: parse(w.until) + room }); };
  /** A number below zero is a missed problem: there is no warning to open, only a place to look at. */
  const visit = (id: number) => {
    if (id >= 0) return show(inOrder.findIndex((w) => w.id === id));
    const r = reports.find((_, i) => missedId(i) === id)!, room = roomFor(machine, total);
    setOpen(null); go({ from: parse(r.start) - room, to: parse(r.end) + room });
  };
  const [thinking, setThinking] = useState<number | null>(null), sum = tally(machine, warnings, reports), watched = all.to - (machine.checked_from ? parse(machine.checked_from) : all.from);
  const [sensor, setSensor] = useState(machine.rule?.sensor ?? Object.keys(machine.sensors)[0]);
  const [chosen, setChosen] = useState<View | null>(null);
  const [answer, setAnswer] = useState<{ stretch: View; found?: Answer; error?: string } | null>(null);
  const { value: readings, error, busy } = useLoad(() => source.readings(machine.name, sensor, view.from, view.to, 900), [machine.name, sensor, view.from, view.to]);
  // An answer belongs to one stretch. It would be wrong next to another view.
  useEffect(() => { setChosen(null); setAnswer(null); }, [view.from, view.to]);

  const go = (next: View) => { location.hash = historyLink(machine.name, inside(next, all)); };
  const middle = chosen ? (chosen.from + chosen.to) / 2 : (view.from + view.to) / 2;
  const move = (steps: number) => go({ from: view.from + steps * length, to: view.to + steps * length });
  const least = axis === "date" ? 60000 : 2000, stretch = chosen ?? view, unit = machine.sensors[sensor].unit;
  const look = () => {
    const current = { stretch };
    setAnswer(current);
    const finish = (more: object) => setAnswer((now) => (now === current ? { stretch, ...more } : now));
    source.investigate(machine.name, stretch.from, stretch.to).then((found) => finish({ found }), (e: Error) => finish({ error: e.message }));
  };
  return (
    <>
      <p className="hint">{axis === "date" ? `Recorded data from ${date(all.from)} to ${date(all.to)}.` : `Recorded data without a date: ${duration(total, axis)}.`}{machine.checked_from && ` The method learned until ${axis === "date" ? date(parse(machine.checked_from)) : moment(parse(machine.checked_from), axis)} and looks for problems after that.`}</p>
      {!machine.own && <Numbers cells={[
        { icon: "clock", name: "Checked", value: duration(watched, axis), note: machine.checked_from ? "after the learning part" : "the whole recording" },
        { icon: "bell", name: "Warnings", value: String(sum.warnings), note: "places to look at" },
        { icon: "tick", name: "Caught", value: `${sum.caught} of ${sum.known}`, note: !sum.known ? "no known problem here" : sum.caught === sum.known ? "nothing was missed" : `${sum.known - sum.caught} missed`, tone: "good" },
        { icon: "cross", name: machine.method ? "False alarms" : "Nothing reported", value: String(sum.wrong), note: !sum.wrong ? "no warning for nothing" : `of ${sum.warnings} warnings`, tone: "bad" }]} />}
      <div className={machine.own ? undefined : "desk"}>
      {!machine.own && <Catch machine={machine} warnings={warnings} reports={reports} open={warning} onOpen={visit} onThink={setThinking} />}
      <div className="signal">
      <section className="panel">
        <div className="controls">
          {Object.keys(machine.sensors).length > 1 && <label>Reading<select value={sensor} onChange={(e) => setSensor(e.target.value)}>{Object.entries(machine.sensors).map(([id, s]) => <option key={id} value={id}>{s.label}</option>)}</select></label>}
          {axis === "date" && <label>Go to<input type="datetime-local" min={iso(all.from)} max={iso(all.to)} value={iso(middle)} onChange={(e) => { const t = parse(e.target.value); if (t >= all.from && t <= all.to) go(around(t, length, all)); }} /></label>}
          <div className="choice" role="group" aria-label="Zoom">{spansFor(total, axis).filter((s) => !machine.rule || s.length > 60000).map((s) => <button type="button" key={s.name} aria-pressed={Math.abs(length - s.length) < 1000} onClick={() => go(around(middle, s.length, all))}>{s.name}</button>)}</div>
          <div className="row">
            <button type="button" className="round" aria-label="Earlier" disabled={view.from <= all.from} onClick={() => move(-1)}><Icon name="left" /></button>
            <button type="button" className="round" aria-label="Later" disabled={view.to >= all.to} onClick={() => move(1)}><Icon name="right" /></button>
          </div>
        </div>
        {error ? <p className="warn">{error}</p> : <div className={busy ? "busy" : undefined}>
          <Chart readings={readings} view={view} unit={unit} percent={unit === "%"} axis={axis} truth={machine.truth} label={`${machine.sensors[sensor].label} of ${machine.title}`} height={340}
            limit={sensor === machine.rule?.sensor ? machine.rule.limit : undefined} 
            empty={sensor === machine.rule?.sensor && length < HOUR ? "This value is calculated every 10 minutes. Choose another reading for this zoom." : undefined} chosen={chosen} onChoose={setChosen}
            warnings={warnings.map((w) => ({ from: parse(w.raised), to: parse(w.until), label: machine.own ? "Warning" : whatOf(machine, w) }))} reports={reports.map((r) => ({ from: parse(r.start), to: parse(r.end), label: r.text }))} />
        </div>}
        {!machine.own && <MiniMap machine={machine} sensor={sensor} warnings={warnings} reports={reports} view={view} all={all} thinking={thinking} onOpen={visit} onPlace={(t) => go(around(t, length < total * 0.98 ? length : 2 * roomFor(machine, total), all))} />}
        <div className="panel-foot">
          <p className="hint">{chosen ? <>Marked: {moment(chosen.from, axis)} to {moment(chosen.to, axis)} ({duration(chosen.to - chosen.from, axis)})</> : "Drag over the chart to mark a stretch."}</p>
          <div className="row">
            {chosen && <button type="button" className="button plain" onClick={() => go(chosen.to - chosen.from < least ? around(middle, least, all) : chosen)}>Zoom in</button>}
            <button type="button" className="button go" onClick={look}>{chosen ? "Investigate the marked stretch" : "Investigate this view"}</button>
          </div>
        </div>
        {machine.rule && length <= DAY && sensor !== machine.rule.sensor && <p className="hint">On this website each point holds the lowest and highest reading of 2 minutes.</p>}
      </section>
      {inOrder.length > 0 && <div className="stepper">
        <button type="button" className="round" aria-label="Warning before" disabled={at <= 0} onClick={() => show(at - 1)}><Icon name="left" /></button>
        <strong>{at >= 0 ? `Warning ${at + 1} of ${inOrder.length}` : `${inOrder.length} warnings`}</strong>
        <button type="button" className="round" aria-label="Next warning" disabled={at === inOrder.length - 1} onClick={() => show(at + 1)}><Icon name="right" /></button>
        {at >= 0 && <button type="button" className="button plain" onClick={() => show(at)}>Show it in the chart</button>}
        {truth && <span className={truth.real ? "good" : "bad"}>{truth.text}</span>}
      </div>}
      </div>
      </div>
      <div aria-live="polite">
        {answer ? (answer.found ? <><p className="hint">Answer for {moment(answer.stretch.from, axis)} to {moment(answer.stretch.to, axis)}{answer.found.source === "saved" && ". It is the clearest saved warning that touches this stretch"}</p><Card answer={answer.found} question={{ machine: machine.name, ...answer.stretch }} machine={machine} /></>
          : <p className={answer.error ? "warn" : "hint"}>{answer.error ?? "Looking at the readings…"}</p>)
          : warning ? <Card answer={warning.answer} question={{ warning: warning.id }} machine={machine} verdict={warning.verdict} onMark={(v) => onMark(warning.id, v)} />
          : !inOrder.length && machine.method && <section className="panel card"><h2>No warning in this recording</h2><p>{machine.own ? "Nothing in your file was far enough from the calm beginning. A small or slow change can be missed." : reports.length ? "The data marks a problem here, and our method did not see it. The lower lane of the chart shows where." : "The data marks no problem here either."}</p>{machine.note && <p className="honest">{machine.note}</p>}</section>}
      </div>
      {machine.method && <section className="panel method"><h2>How this was checked</h2>
        <p><strong>{machine.method.name}.</strong> {machine.method.how}</p>
        <p><strong>On this recording:</strong> {machine.method.result}</p>
        {machine.method.tested && <p>{machine.method.tested}</p>}</section>}
    </>
  );
}
const iso = (t: number) => new Date(t).toISOString().slice(0, 16);

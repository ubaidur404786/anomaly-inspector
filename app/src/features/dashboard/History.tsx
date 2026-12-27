import { useEffect, useRef, useState } from "react";
import type { Answer, Machine, Warning } from "../../data/source";
import { source, useLoad } from "../../data";
import { Card, MissedCard } from "../investigate/Card";
import { List } from "../investigate/List";
import { Progress } from "../investigate/Progress";
import { Catch } from "../nets/Catch";
import { Chart } from "../../ui/Chart";
import { Icon } from "../../ui/Icons";
import { HOUR, spansFor, DAY, around, date, duration, historyLink, inside, moment, parse, roomFor, type View } from "../../lib/time";
import { missedOf, tally, whatOf } from "../nets/savedNets";
import { MiniMap } from "./MiniMap";
import { Numbers } from "../../ui/Numbers";
import { truthOf } from "../../catalog/verdicts";
import type { Known } from "../start/Start";

/** The history of one machine: zoom, mark a stretch, investigate it. */
export function History({ machine, asked, warnings, reports, onMark }: Pick<Known, "warnings" | "reports" | "onMark"> & { machine: Machine; asked: View | null }) {
  const all = { from: parse(machine.first), to: parse(machine.last) }, view = inside(asked ?? all, all), length = view.to - view.from, axis = machine.axis ?? "date", total = all.to - all.from;
  const touches = (w: { since: string; until: string }, v: View) => parse(w.since) <= v.to && parse(w.until) >= v.from;
  const missed = missedOf(machine, warnings, reports);
  // Without an asked place the clearest warning is selected, or the missed problem if there is no warning.
  const clearest = (list: Warning[]) => list.reduce<Warning | undefined>((a, b) => (a && (a.strength ?? 0) >= (b.strength ?? 0) ? a : b), undefined);
  const [picked, setPicked] = useState<number | null>(() => clearest(warnings.filter((w) => touches(w, view)))?.id ?? missed.find((m) => touches({ since: m.report.start, until: m.report.end }, view))?.id ?? null);
  /** The selected anomaly, as long as it is in the view: a warning, or a problem we missed. */
  const warning = warnings.find((w) => w.id === picked && touches(w, view)), gone = missed.find((m) => m.id === picked && touches({ since: m.report.start, until: m.report.end }, view))?.report;
  /** The reading that shows a warning best. For heartbeats the signal itself says more than a measured value. */
  const readingOf = (id: number | null) => { const best = warnings.find((w) => w.id === id)?.answer.where?.sensors[0]; return !machine.rule && axis !== "elapsed" && best && machine.sensors[best] ? best : null; };
  const visit = (id: number) => {
    const w = warnings.find((one) => one.id === id), r = missed.find((m) => m.id === id)?.report, room = roomFor(machine, total);
    setPicked(id); setAnswer(null); setChosen(null); setSensor((now) => readingOf(id) ?? now);
    go({ from: parse(w?.since ?? r!.start) - room, to: parse(w?.until ?? r!.end) + room });
  };
  /** The nets lie below the chart, so a label there also brings the chart back. */
  const open = (id: number) => { visit(id); document.querySelector(".bench")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  /** Anomalies that were investigated once show their answer at once. */
  const [known, setKnown] = useState<number[]>([]), answerPlace = useRef<HTMLDivElement>(null);
  const [pointed, setPointed] = useState<number | null>(null), sum = tally(machine, warnings, reports), watched = all.to - (machine.checked_from ? parse(machine.checked_from) : all.from);
  const [sensor, setSensor] = useState(machine.rule?.sensor ?? readingOf(picked) ?? Object.keys(machine.sensors)[0]);
  const [chosen, setChosen] = useState<View | null>(null);
  /** What runs or was found: for the selected anomaly (no stretch), or for a stretch of the chart. */
  const [answer, setAnswer] = useState<{ stretch?: View; ready: boolean; found?: Answer; error?: string } | null>(null);
  const { value: readings, error, busy } = useLoad(() => source.readings(machine.name, sensor, view.from, view.to, 900), [machine.name, sensor, view.from, view.to]);
  // An answer belongs to one stretch. It would be wrong next to another view.
  useEffect(() => { setChosen(null); setAnswer(null); }, [view.from, view.to]);

  const go = (next: View) => { location.hash = historyLink(machine.name, inside(next, all)); };
  const middle = chosen ? (chosen.from + chosen.to) / 2 : (view.from + view.to) / 2;
  const move = (steps: number) => go({ from: view.from + steps * length, to: view.to + steps * length });
  const least = axis === "date" ? 60000 : 2000, stretch = chosen ?? view, unit = machine.sensors[sensor].unit;
  const item = !chosen && (warning || gone) ? picked : null, read = item !== null && known.includes(item);
  const toAnswer = () => answerPlace.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const look = () => {
    if (read && !answer) return toAnswer();
    if (item !== null) return setAnswer({ ready: false });
    const current = { stretch, ready: false };
    setAnswer(current);
    const finish = (more: object) => setAnswer((now) => (now?.stretch === stretch ? { ...now, ...more } : now));
    source.investigate(machine.name, stretch.from, stretch.to).then((found) => finish({ found }), (e: Error) => finish({ error: e.message }));
  };
  const finished = () => { if (answer?.stretch) setAnswer({ ...answer, ready: true }); else { setAnswer(null); if (picked !== null) setKnown([...known, picked]); } };
  const running = !!answer && !answer.ready, shown = !answer && read ? "item" : answer?.ready ? "stretch" : "";
  useEffect(() => { if (running || shown) toAnswer(); }, [running, shown === "stretch", known.length]);
  return (
    <>
      {machine.own && <p className="hint">{axis === "date" ? `Recorded data from ${date(all.from)} to ${date(all.to)}.` : `Recorded data without a date: ${duration(total, axis)}.`}{machine.checked_from && ` The method learned until ${axis === "date" ? date(parse(machine.checked_from)) : moment(parse(machine.checked_from), axis)} and looks for problems after that.`}</p>}
      {!machine.own && <Numbers cells={[
        { icon: "clock", name: "Checked", value: duration(watched, axis) },
        { icon: "bell", name: "Warnings", value: String(sum.warnings) },
        { icon: "tick", name: "Caught", value: sum.known ? `${sum.caught} of ${sum.known}` : "None known", tone: !sum.known ? undefined : sum.caught === sum.known ? "good" : "bad" },
        { icon: "cross", name: machine.method ? "False alarms" : "Nothing reported", value: String(sum.wrong), tone: sum.wrong ? "bad" : "good" }]} />}
      <div className="bench">
      <List machine={machine} warnings={warnings} reports={reports} picked={picked} onPick={visit} />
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
            warnings={warnings.map((w) => ({ from: parse(w.raised), to: parse(w.until), label: machine.own ? "Warning" : whatOf(machine, w), picked: w.id === picked }))} reports={reports.map((r) => ({ from: parse(r.start), to: parse(r.end), label: `Missed: ${r.text}`, picked: gone === r }))} />
        </div>}
        {!machine.own && <MiniMap machine={machine} sensor={sensor} warnings={warnings} reports={reports} view={view} all={all} pointed={pointed} onOpen={visit} onPlace={(t) => go(around(t, length < total * 0.98 ? length : 2 * roomFor(machine, total), all))} />}
        <div className="panel-foot">
          <p className="hint">{chosen ? <>Marked: {moment(chosen.from, axis)} to {moment(chosen.to, axis)} ({duration(chosen.to - chosen.from, axis)})</> : "Drag over the chart to mark a stretch."}</p>
          <div className="row">
            {chosen && <button type="button" className="button plain" onClick={() => go(chosen.to - chosen.from < least ? around(middle, least, all) : chosen)}>Zoom in</button>}
            <button type="button" className="button go investigate" disabled={running} onClick={look}>{chosen ? "Investigate the marked stretch" : read ? "Read the answer" : item !== null ? "Investigate" : "Investigate this view"}</button>
          </div>
        </div>
        {machine.rule && length <= DAY && sensor !== machine.rule.sensor && <p className="hint">On this website each point holds the lowest and highest reading of 2 minutes.</p>}
      </section>
      <div ref={answerPlace} className="answer" aria-live="polite">
        {running ? <Progress own={machine.own} onDone={finished} />
          : answer?.stretch ? (answer.found ? <><p className="hint">Answer for {moment(answer.stretch.from, axis)} to {moment(answer.stretch.to, axis)}{answer.found.label === "Anomaly" && ". It is the clearest saved warning that touches this stretch"}.</p><Card answer={answer.found} question={{ machine: machine.name, ...answer.stretch }} machine={machine} /></>
            : <p className={answer.error ? "warn" : "hint"}>{answer.error ?? "Looking at the readings…"}</p>)
          : read && warning ? <Card answer={warning.answer} question={{ warning: warning.id }} machine={machine} truth={truthOf(machine, warning, reports)} verdict={warning.verdict} onMark={(v) => onMark(warning.id, v)} />
          : read && gone ? <MissedCard machine={machine} report={gone} />
          : !warnings.length && !missed.length && machine.method && <section className="panel card"><h2>No warning in this recording</h2><p>{machine.own ? "Nothing in your file was far enough from the calm beginning. A small or slow change can be missed." : "The data marks no problem here either."}</p>{machine.note && <p className="honest">{machine.note}</p>}</section>}
      </div>
      </div>
      </div>
      {!machine.own && <Catch machine={machine} warnings={warnings} reports={reports} onOpen={open} onPoint={setPointed} picked={picked} />}
      {machine.own && machine.method && <section className="panel method"><h2>How this was checked</h2>
        <p><strong>{machine.method.name}.</strong> {machine.method.how}</p>
        <p><strong>On this recording:</strong> {machine.method.result}</p>
        {machine.method.tested && <p>{machine.method.tested}</p>}</section>}
    </>
  );
}
const iso = (t: number) => new Date(t).toISOString().slice(0, 16);

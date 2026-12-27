/** The present without a sensor: a saved recording that plays like one. Always stamped "Replay". */
import { useEffect, useState } from "react";
import type { Machine } from "../data/source";
import { source, useLoad } from "../data";
import { Card } from "../parts/Card";
import { Catch } from "../parts/Catch";
import { Chart } from "../parts/Chart";
import { duration, historyLink, moment, parse } from "../lib/time";
import { lastRaised, sceneOf, speedOf, until } from "../lib/replay";
import { number, reportOf } from "../lib/words";
import type { Known } from "./Start";

const POINTS = 2000, TICK = 200;

export function Replay({ machine, warnings, reports, onMark, onConnect }: Pick<Known, "warnings" | "reports" | "onMark"> & { machine: Machine; onConnect: () => void }) {
  const axis = machine.axis ?? "date", inOrder = [...warnings].sort((a, b) => parse(a.since) - parse(b.since));
  const [pick, setPick] = useState(() => [...warnings].sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0))[0]?.id);
  const scene = sceneOf(machine, warnings.find((w) => w.id === pick), reports), speed = speedOf(scene), length = scene.to - scene.from;
  const [played, setPlayed] = useState(0), [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [sensor, setSensor] = useState(machine.rule?.sensor ?? warnings.find((w) => w.id === pick)?.answer.where?.sensors[0] ?? Object.keys(machine.sensors)[0]);
  const now = Math.min(scene.to, scene.from + played), ended = now >= scene.to;

  const ids = Object.keys(machine.sensors), span = Math.max(length / 2, 5000), loaded = { from: scene.from - span, to: scene.to };
  const { value: all, error } = useLoad(async () => Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await source.readings(machine.name, id, loaded.from, loaded.to, POINTS)] as const))), [machine.name, scene.from, scene.to]);
  const ready = !!all;
  useEffect(() => {
    if (!playing || ended || !ready) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const t = performance.now(), passed = Math.min(t - last, 1000);  // a hidden tab must not jump
      last = t;
      setPlayed((p) => p + passed * speed);
    }, TICK);
    return () => clearInterval(timer);
  }, [playing, ended, ready, speed]);

  // A recording without a date has nothing before its first reading.
  const left = axis === "date" ? now - span : Math.max(0, now - span);
  const step = (loaded.to - loaded.from) / POINTS, seen = Object.fromEntries(ids.map((id) => [id, all?.[id] && until(all[id], now, step)]));
  const last = (id: string) => {
    const got = seen[id], n = (got?.time.length ?? 0) - 1, low = got?.low[n], high = got?.high[n], { unit } = machine.sensors[id];
    if (low == null || high == null) return "No data";
    const a = number(low, unit), b = number(high, unit);
    return a === b ? a : `${number(low)} to ${b}`;
  };
  // A saved answer knows the whole problem, so it may only be read when the problem is over.
  const warning = lastRaised(warnings, scene, now), told = warning && (!machine.method || now >= parse(warning.until) || ended);
  // The nets show only what this replay has already told.
  const caught = warnings.filter((w) => parse(w.raised) >= scene.from && parse(w.raised) <= now && (!machine.method || now >= parse(w.until) || ended));
  const again = () => { setPlayed(0); setPlaying(true); };
  const { label, unit } = machine.sensors[sensor], pace = speed * 1000;
  return (
    <>
      <div className="notice"><p><strong>This is saved data, not live.</strong> It plays as if a sensor sent it.</p><button type="button" className="button plain" onClick={onConnect}>How to connect</button></div>
      <div className="desk">
      <Catch machine={machine} warnings={caught} reports={reports} open={told ? warning : null} onOpen={() => document.querySelector("#root .card")?.scrollIntoView({ block: "start" })} playing />
      <div className="signal">
      <section className="panel">
        <div className="controls">
          {inOrder.length > 1 && <label>Play the part around<select value={pick} onChange={(e) => { const id = Number(e.target.value); setPick(id); if (!machine.rule) setSensor(inOrder.find((w) => w.id === id)?.answer.where?.sensors[0] ?? sensor); again(); }}>{inOrder.map((w, i) => <option key={w.id} value={w.id}>Warning {i + 1}: {moment(parse(w.raised), axis)}</option>)}</select></label>}
          <div className="row"><button type="button" className="button go" onClick={() => (ended ? again() : setPlaying(!playing))}>{ended ? "Play again" : playing ? "Pause" : "Play"}</button>{!ended && played > 0 && <button type="button" className="button plain" onClick={again}>Start again</button>}</div>
        </div>
        <div className="panel-head"><h2>{axis === "date" ? `Recorded on ${moment(now)}` : axis === "count" ? moment(now, axis) : `${moment(now, axis)} into the recording`}</h2><span className="stamp">Replay</span></div>
        <div className="tiles" role="group" aria-label="Reading">{ids.map((id) => (
          <button type="button" key={id} aria-pressed={id === sensor} onClick={() => setSensor(id)}><small>{machine.sensors[id].label}</small><strong>{last(id)}</strong></button>))}</div>
        {error ? <p className="warn">{error}</p> : <Chart readings={seen[sensor]} view={{ from: left, to: left + span }} unit={unit} percent={unit === "%"} axis={axis} label={`${label} of ${machine.title}, replay`} limit={sensor === machine.rule?.sensor ? machine.rule.limit : undefined}
          warnings={warnings.filter((w) => parse(w.raised) <= now).map((w) => ({ from: parse(w.raised), to: Math.min(now, parse(w.until)), label: "Warning" }))} />}
        <div className="panel-foot"><p className="hint">{axis === "count" ? "The readings come one after the other." : speed === 1 ? "It plays at real speed." : `One second here is ${pace < 60000 ? `${Math.round(pace / 1000)} seconds` : duration(pace)} of the recording.`}{machine.method && " The method checked the whole recording before; each warning appears here at its own time."}</p><a href={historyLink(machine.name, scene)}>Open in the past</a></div>
      </section>
      <div role="status">{warning ? <p className={now <= parse(warning.until) ? "warn" : "hint"}><strong>Warning at {moment(parse(warning.raised), axis)}.</strong> {told ? "" : "The answer follows when this problem is over in the recording."}</p>
        : ended ? <p className="hint">{reports.length ? "The recording ends here. No warning came, although the data marks a problem: our method did not see it." : "The recording ends here. No warning came."}</p>
        : <p className="good"><strong>No warning at this moment of the recording.</strong></p>}</div>
      </div>
      </div>
      {warning && told && <>
        {machine.method && <p className={reportOf(warning, reports) ? "good" : "bad"}>{reportOf(warning, reports) ? "The data marks a real problem here too." : "False alarm: the data marks nothing here."}</p>}
        <Card answer={warning.answer} question={{ warning: warning.id }} machine={machine} verdict={warning.verdict} onMark={(v) => onMark(warning.id, v)} /></>}
      {!warning && ended && machine.note && <p className="honest">{machine.note}</p>}
    </>
  );
}

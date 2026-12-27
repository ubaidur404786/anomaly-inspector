/** The future: a forecast with a range, beside a simple one, and how wrong both were before. */
import { useMemo, useState } from "react";
import type { Machine, Side, Warning } from "../data/source";
import { source, useLoad } from "../data";
import { Nets } from "../../parts/Nets";
import { usePulse } from "../parts/Catch";
import { Chart } from "../parts/Chart";
import { architectureLink, caseLink, findCase } from "../lib/domains";
import { FORECAST_NETS, forecastRain, noForecastNets } from "../lib/nets";
import { NAMES, chanceText, chartOf, doubts, missed, momentsOf } from "../lib/forecast";
import { duration, moment, parse } from "../lib/time";
import { number } from "../lib/words";

const Key = ({ name, look }: { name: string; look: string }) => <li><svg width="28" height="12" aria-hidden="true">{look === "range" ? <rect className="range" width="28" height="12" /> : <path d="M0 6H28" className={look} />}</svg>{name}</li>;

const ALL = FORECAST_NETS.map(() => true);
/** The same place on the page as for every other problem, but nothing falls here. */
export function NoFuture({ machine, reason }: { machine: Machine; reason: string }) {
  const rain = useMemo(() => forecastRain(undefined, ""), []), pulse = usePulse(machine);
  return (
    <div className="desk"><Nets rain={rain} signal={pulse} nets={noForecastNets(`There is no forecast here. ${reason}`)} on={ALL} say="A forecast would try to catch a problem before it comes. There is none for this recording." foot={<p>Nothing to catch in this view.</p>} help="All nets are grey, because nothing was tested here." />
      <div className="signal"><section className="panel"><h2>There is no forecast here</h2><p>{reason}</p><p className="row"><a className="button go" href={caseLink(machine.name)}>Look at the past</a><a className="button plain" href={caseLink(machine.name, "current")}>Play the recording</a></p></section></div></div>
  );
}

export function Future({ machine, warnings }: { machine: Machine; warnings: Warning[] }) {
  const sensors = machine.forecast!;
  const [sensor, setSensor] = useState(sensors.includes(machine.rule?.sensor ?? "") ? machine.rule!.sensor : sensors[0]);
  const [asked, setAsked] = useState<number | null>(null), [real, setReal] = useState(false);
  const [limit, setLimit] = useState(""), [side, setSide] = useState<Side | null>(null);
  const own = limit.trim() === "" || !Number.isFinite(Number(limit)) ? null : Number(limit);
  const { value: f, error, busy } = useLoad(() => source.forecast(machine.name, sensor, asked, own, side), [machine.name, sensor, asked, own, side]);
  const { value: saved = [] } = useLoad(() => source.moments(machine.name, sensor), [machine.name, sensor]);
  const { unit, label } = machine.sensors[sensor], name = label.toLowerCase();
  const go = (at: number | null) => { setAsked(at); setReal(false); };
  const other = (id: string) => { setSensor(id); setLimit(""); setSide(null); };
  const length = f ? f.time.length * f.step : 0, picks = momentsOf(machine, warnings);
  const here = f ? parse(f.at) : NaN, earlier = saved.filter((t) => t < here).at(-1), later = saved.find((t) => t > here);
  const shown = f && chartOf(f), weak = f ? doubts(f.tested) : [], last = f ? f.time.length - 1 : 0;
  const passed = f?.tested.passed[f.method], way = f?.side === "low" ? "below" : "above";
  const rain = useMemo(() => forecastRain(f, unit), [f?.tested, unit]), pulse = usePulse(machine);
  const wrong = f && real ? [missed(f.middle, f.after), missed(f.simple, f.after)] : null;
  return (
    <>
      <div className="notice"><p><strong>Saved forecasts, made from recorded data.</strong> Each one used only the readings before its moment. So you can check it: look at what really happened.</p></div>
      <div className="desk">
      <Nets rain={rain} signal={pulse} nets={FORECAST_NETS} on={ALL} words={["seen early", "false"]} say="The forecast tries to catch a problem before it comes. Here is what happened in our test."
        foot={<p><b className="dot red" />{!passed ? "Loading the test…" : passed.limit_passed ? `The limit was passed ${passed.limit_passed} times. It saw ${passed.warned_right} of them coming, with ${passed.warned_wrong} false alarms.` : "The limit was never passed in the test, so nothing could be caught."}
          <small><a href={architectureLink(findCase(machine.name)?.domain.id)}>See how the forecast works inside</a></small></p>}
        help="Each red ball is a tested time at which the limit was really passed. The forecast catches it if it gave a chance of 50% or more." />
      <div className="signal">
      <section className="panel">
        <div className="controls">
          {sensors.length > 1 && <label>Reading<select value={sensor} onChange={(e) => other(e.target.value)}>{sensors.map((id) => <option key={id} value={id}>{machine.sensors[id].label}</option>)}</select></label>}
          <label>Forecast from<select value={picks.findIndex((p) => p.at === asked)} onChange={(e) => go(picks[Number(e.target.value)].at)}>{!picks.some((p) => p.at === asked) && <option value={-1}>Your own moment</option>}{picks.map((p, i) => <option key={i} value={i}>{p.name}</option>)}</select></label>
          <div className="row"><button type="button" className="button plain" disabled={earlier === undefined} onClick={() => go(earlier!)}>Earlier</button><button type="button" className="button plain" disabled={later === undefined} onClick={() => go(later!)}>Later</button></div>
          <label>Trouble is<select value={side ?? f?.side ?? "high"} onChange={(e) => setSide(e.target.value as Side)} style={{ width: "auto" }}><option value="high">above</option><option value="low">below</option></select></label>
          <label>Your limit{unit && ` (${unit})`}<input type="number" step="any" value={limit} placeholder={f ? String(Number(f.limit.toPrecision(4))) : ""} onChange={(e) => setLimit(e.target.value)} /></label>
        </div>
        {error ? <p className="warn" role="alert">{error}</p> : !f || !shown ? <p className="hint">{busy ? "Loading the forecasts…" : ""}</p> : <>
          <div className="panel-head"><h2>From {moment(parse(f.at))}, the next {duration(length)}</h2><span className={weak.length ? "stamp bad" : "stamp"}>{weak.length ? "Forecast, only a test" : "Forecast"}</span></div>
          <div className="outlook" role="status">
            {f.beyond_now ? <p><strong>{label} is already {way} {number(f.limit, unit)}.</strong></p>
              : f.chance === null ? <p><strong>No chance is shown for the limit.</strong> {!passed?.limit_passed ? "The limit was never passed in our test, so we cannot know if a chance would be right." : passed.warned_right ? "In our test it was no better than guessing, so we do not tell it." : "In our test it never saw the limit coming. Rely on the warnings, not on this forecast."}</p>
              : <><strong className="sum">{chanceText(f.chance, f.earlier)}</strong><p>chance that {name} goes {way} {number(f.limit, unit)} in the next {duration(length)}{f.limit_source === "usual" ? ", a level it rarely passed at the start of the recording" : ""}.{f.limit_source === "yours" && ` We tested the chance for ${f.tested.side === "low" ? "below" : "above"} ${number(f.tested.limit, unit)}, not for your choice.`}</p></>}
          </div>
          <p>At the end of this time most likely between <strong>{number(f.low[last])}</strong> and <strong>{number(f.high[last], unit)}</strong>.</p>
          <Chart readings={shown.readings} view={shown.view} unit={unit} percent={unit === "%"} limit={f.limit} label={`${label} of ${machine.title}, forecast for ${duration(length)}`}
            ahead={{ at: parse(f.at), time: f.time, low: f.low, high: f.high, middle: f.middle, simple: f.simple, real: real ? f.after : null }} />
          <ul className="legend"><Key look="pen" name={real ? "What really came" : "Readings"} /><Key look="ahead" name={NAMES[f.method]} /><Key look="range" name={`Likely range (${Math.round(f.range * 100)}%)`} />{f.simple && <Key look="beside" name={NAMES[f.beside]} />}</ul>
          <div className="panel-foot">{f.after ? <button type="button" className="button go" aria-pressed={real} onClick={() => setReal(!real)}>{real ? "Hide what really happened" : "Show what really happened"}</button> : <p className="hint">Nothing complete is recorded after this moment, so nobody can check this forecast.</p>}
            {wrong && wrong[0] !== null && <p role="status">This time the forecast was wrong by <strong>{number(wrong[0], unit)}</strong> on average{wrong[1] !== null && <>, “{NAMES[f.beside].toLowerCase()}” by <strong>{number(wrong[1], unit)}</strong></>}.</p>}</div>
          {f.note && <p className="warn">{f.note}</p>}
        </>}
      </section>
      </div>
      </div>
      {f && !error && <section className="panel">
        <h2>How good is this forecast?</h2>
        <p>We made {f.tested.tested_on} forecasts for times that were already over{f.tested.recordings > 1 && `, in ${f.tested.recordings} recordings`}, and compared them with what really came. A smaller mistake is better.</p>
        <div className="scroll"><table><thead><tr><th>Method</th><th>Average mistake</th></tr></thead><tbody>{Object.entries(f.tested.error).sort((a, b) => a[1] - b[1]).map(([id, e]) => <tr key={id} className={id === f.method ? "best" : undefined}><td>{NAMES[id]}{id === f.method && " (used here)"}</td><td>{number(e, unit)}</td></tr>)}</tbody></table></div>
        {weak.length > 0 && <p className="bad">This forecast is only a test. {weak.join(" ")}</p>}
        <ul>
          {passed?.inside_range != null && <li>The range should hold {Math.round(f.range * 100)}% of the readings. In the test it held {Math.round(passed.inside_range * 100)}%.</li>}
          {passed && passed.limit_passed > 0 ? <li>The limit was passed in {passed.limit_passed} of the tested times. The forecast saw {passed.warned_right} of them coming (a chance of 50% or more), with {passed.warned_wrong} false alarms.</li> : <li>The limit was never passed in the test.</li>}
          <li>The range and the chance come from the {f.earlier} newest earlier forecasts that were over at this moment, not from the model itself.</li>
          <li>The model is ready made. We did not train it. A forecast shows what is usual next; it cannot know a sudden break.</li>
        </ul>
      </section>}
    </>
  );
}

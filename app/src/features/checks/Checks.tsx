import { useEffect, useMemo, useState } from "react";
import { allChecks, clock, day, heartAlerts, hour, patientAlerts, patientWindows, pointAlerts, type Alert, type Result } from "../../engine/alerts";
import { loadPack, type Check, type Pack, type PointInfo } from "../../data/packs";
import { pointLine, signalLine } from "../../engine/lines";
import { rainOf } from "../nets/rain";
import { CASES, CHECK_WORDS, type CaseWords } from "../../catalog/checks";
import { Choice, useLoad, Waiting } from "../../ui/Bits";
import { Explanation } from "./Explanation";
import { Icon, Picture } from "../../ui/Icons";
import { Nets, type Net } from "../nets/Nets";
import { modelNets } from "../nets/savedNets";
import { Numbers, type Cell } from "../../ui/Numbers";
import { pathOf, Strip, type Line, type Scale } from "../../ui/Strip";

const DAY = 86400000, ROWS = 8;
const PATIENT: Net[] = modelNets("heart").map((n, i, all) => (i === all.length - 1 ? { name: "SEA-Net" } : { name: n.name, why: `“${n.name}” is not used for a new person. It would first need this person's own normal heartbeats.` }));

export function Checks({ id, pack, onPack }: { id: string; /** which person */ pack?: string; onPack: (pack: string) => void }) {
  const words = CASES.find((c) => c.id === id) ?? CASES[0];
  const name = pack ?? words.pack;
  const { data, error } = useLoad(() => loadPack<any>(name), name);
  return (
    <div className="page board">
      <header className="board-head"><Picture id={words.id} /><div><h1>{words.question}</h1><p>{words.story}</p>
        {words.group && <Choice label="Which person" options={words.group.map((g) => ({ value: g.pack, text: g.label }))} value={name} onChange={onPack} />}</div></header>
      {data ? <Desk key={name} words={words} pack={data} bad={name === "patient_bad"} /> : <Waiting error={error} height={420} />}
      <p className="source">Data: {words.source}</p>
    </div>
  );
}

interface Row { key: string; alert?: Alert; start: number; end: number; peak: number; what: string; state: "real" | "false" | "missed" }

/** Real problems without an alert. */
function missedRows(kind: CaseWords["kind"], pack: Pack<any>, result: Result): Row[] {
  const row = (start: number, end: number, what: string): Row => ({ key: `m${start}`, start, end, peak: (start + end) / 2, what, state: "missed" });
  if (kind === "patient") {
    const score = pack.get("windowScore"), bad = pack.get<Uint8Array>("windowAbnormal");
    return Array.from(pack.get<Int32Array>("windowStart")).flatMap((s, i) => (bad[i] && score[i] <= pack.info.limit ? [row(s, s + 5, "Abnormal 5 seconds")] : []));
  }
  const starts = new Set(result.alerts.map((a) => a.start));
  return result.truth.filter((t) => (kind === "heart" ? !starts.has(t.start) : !result.alerts.some((a) => a.start <= t.end && a.end >= t.start))).map((t) => row(t.start, t.end, t.name));
}

/** How many times the alarm limit the strongest check reached. */
function strength(kind: CaseWords["kind"], pack: Pack<any>, alert: Alert): number {
  if (kind === "patient") return pack.get("windowScore")[alert.row] / pack.info.limit;
  return Math.max(...alert.checks.map((c) => pack.get(`score_${c}`)[alert.row] / pack.info.limits[c]).filter(Number.isFinite));
}

function Desk({ words, pack, bad }: { words: CaseWords; pack: Pack<any>; bad: boolean }) {
  const kind = words.kind, point = kind === "point", nets = useMemo(() => (kind === "patient" ? PATIENT : modelNets(point ? "point" : "heart")), [kind]);
  const [enabled, setEnabled] = useState<Check[]>(allChecks);
  const [votes, setVotes] = useState(2);
  const [truth, setTruth] = useState(true);
  const need = Math.min(votes, enabled.length);
  const result: Result = useMemo(() => point ? pointAlerts(pack, words.windows!, enabled, need) : kind === "heart" ? heartAlerts(pack, enabled, need) : patientAlerts(pack), [pack, enabled, need]);
  const rain = useMemo(() => rainOf(words, pack, enabled, (t) => (point ? `${day(t)}, ${hour(t)}` : clock(t))), [pack, enabled]);
  const width = point ? (words.id === "server" ? 1.5 : 7) * DAY : kind === "heart" ? 6 : 12;
  const [place, setPlace] = useState(() => {
    const start = result.alerts.find((a) => a.what === words.windows?.[words.first ?? 0]) ?? result.alerts.find((a) => a.right && a.peak > result.from + width) ?? result.alerts[0];
    return start ? start.peak : (result.from + result.to) / 2;
  });
  const [center, setCenter] = useState(place);
  // The open alert is the one at the chosen place. It stays open when the settings change, if it still exists.
  const alert = result.alerts.find((a) => place >= a.start && place <= a.end);
  const open = (p: number) => { setPlace(p); setCenter(p); };
  const half = width / 2, from = Math.min(Math.max(center, result.from + half), result.to - half) - half, to = from + width;

  const whole = useMemo(() => point ? pointLine(pack, (pack.info as PointInfo).testStart) : signalLine(pack, 0, result.to), [pack]);
  const cut = (a: number, b: number): Line => {
    if (!point) return signalLine(pack, a, b);
    const info = pack.info as PointInfo, step = info.minutes * 60000;
    return pointLine(pack, Math.max(0, Math.floor((a - info.start) / step)), Math.ceil((b - info.start) / step) + 1);
  };
  const near = useMemo(() => cut(from, to), [pack, from, to]);
  /** A normal-looking piece of the signal for the top of the nets, from 0 to 1. */
  const pulse = useMemo(() => {
    const line = point ? cut(result.from, result.from + (words.id === "server" ? 2 : 7) * DAY) : signalLine(pack, 8, 13);
    const y = Array.from({ length: 180 }, (_, i) => line.y[Math.floor((i / 180) * line.y.length)]), low = Math.min(...y), high = Math.max(...y);
    return y.map((v) => (v - low) / (high - low || 1));
  }, [pack]);
  const missed = useMemo(() => missedRows(kind, pack, result), [pack, result]);
  const index = alert ? result.alerts.indexOf(alert) : -1;
  const go = (step: number) => {
    const list = result.alerts;
    const next = index >= 0 ? list[index + step] : step > 0 ? list.find((a) => a.peak > place) : [...list].reverse().find((a) => a.peak < place);
    if (next) open(next.peak);
  };
  const bands = result.alerts.map((a) => ({ id: a.id, start: a.start, end: a.end, label: a.end > from && a.start < to ? String(a.id) : undefined }));
  const when = (t: number) => (point ? `${day(t)}, ${hour(t)}` : clock(t));

  return (
    <>
      <div className="board-top">
        <Counts result={result} words={words} pack={pack} />
        <section className="panel" data-tour="chart" aria-label="Signal">
          <div className="panel-head"><h2>{words.value}</h2>
            <label className="check"><input type="checkbox" checked={truth} onChange={(e) => setTruth(e.target.checked)} /> Show the real problems</label></div>
          <Strip line={near} from={from} to={to} kind={point ? "date" : "second"} height={262} bands={bands} selected={alert?.id}
            onSelect={(i) => setPlace(result.alerts.find((x) => x.id === i)!.peak)}
            truth={truth ? result.truth.map((t) => ({ start: t.start, end: t.end, label: t.name })) : undefined} truthName={point ? "Known problems" : "Marked by heart doctors"}
            label={`${words.value}, with the alerts marked`} />
          <Strip line={whole} from={result.from} to={result.to} kind={point ? "date" : "second"} height={78} yTicks={false} cursor="ew-resize"
            bands={result.alerts.map((a) => ({ start: a.start, end: a.end, id: a.id, strong: true }))} label="The complete test period"
            onPointer={(e, s: Scale, phase) => { if (phase === "down") e.currentTarget.setPointerCapture(e.pointerId); if (phase === "down" || (phase === "move" && e.buttons)) setCenter(s.back(e.nativeEvent.offsetX)); }}
            over={(s) => { const a = s.x(from), w = Math.max(6, s.x(to) - a); return <rect className="lens" x={a} y={2} width={w} height={74} rx={3} />; }} />
          <div className="panel-foot">
            <p className="hint">Drag the small chart to travel through time.</p>
            <div className="stepper">
              <button type="button" className="round" onClick={() => go(-1)} disabled={index === 0 || !result.alerts.length} aria-label="Previous alert"><Icon name="left" /></button>
              <strong aria-live="polite">{alert ? `Alert ${alert.id} of ${result.alerts.length}` : `${result.alerts.length} alerts`}</strong>
              <button type="button" className="round" onClick={() => go(1)} disabled={index === result.alerts.length - 1} aria-label="Next alert"><Icon name="right" /></button>
            </div>
          </div>
          {kind !== "patient" && <div className="votes" data-tour="votes"><div><strong>How many checks must agree?</strong><p className="hint">Fewer finds more, but also raises more false alarms.</p></div>
            <Choice label="How many checks must agree" options={enabled.map((_, i) => ({ value: i + 1, text: String(i + 1) }))} value={need} onChange={setVotes} /></div>}
        </section>
        <Nets rain={rain} signal={pulse} nets={nets} on={allChecks.map((c) => enabled.includes(c))} onOpen={open} picked={place}
          say={kind === "patient" ? "A network that learned from other people reads pieces of 5 seconds. Pieces with a strange beat get stuck." : `Every ${point ? "reading" : "heartbeat"} falls through five checks. A strange one gets stuck.`}
          onToggle={(i) => setEnabled(allChecks.filter((x, k) => (k === i ? !enabled.includes(x) : enabled.includes(x))))}
          foot={<p><b className="dot red" />{rain.missed === 0 ? "No real problem fell through" : `${rain.missed} real ${rain.missed === 1 ? "problem" : "problems"} fell through`}{kind !== "patient" && need > 1 && <small>Here one net is enough. An alert needs {need} checks to agree, so “Caught” can be lower.</small>}</p>}
          help={kind === "patient" ? "This network learned from yes/no labels of other people." : "Each problem counts for the first net that catches it."} />
      </div>
      {bad && <p className="warn">Almost everything is marked, and almost all of it is wrong. This person's normal heartbeat looks different from everybody the network learned from. A tool like this must be tested on each new person first.</p>}
      <div className="board-low">
        <Alerts words={words} pack={pack} result={result} missed={missed} place={place} when={when} cut={cut} onOpen={open} />
        <section className="panel why" data-tour="why" aria-label="Explanation">
          {alert ? <Explanation key={alert.start} words={words} pack={pack} alert={alert} when={when} /> :
            <p className="empty">{missed.some((m) => m.peak === place) ? "No alert was raised here, so the inspector missed this problem. Let fewer checks agree and see if it is found." : result.alerts.length ? "No alert is open. Choose a row in the list or a yellow mark." : "With these settings there is no alert at all. Let fewer checks agree."}</p>}
        </section>
      </div>
    </>
  );
}

function Counts({ result, words, pack }: { result: Result; words: CaseWords; pack: Pack<any> }) {
  const { kind } = words, wrong = result.alerts.filter((a) => !a.right).length;
  const total = kind === "patient" ? patientWindows(pack) : result.truth.length, days = Math.round((result.to - result.from) / DAY);
  const checked = kind === "point" ? `${days} days` : (result.normal + total).toLocaleString("en-GB");
  const cells: Cell[] = [
    { icon: "clock", name: "Checked", value: checked, note: kind === "point" ? `every ${pack.info.minutes} minutes` : kind === "heart" ? "heartbeats in 12 minutes".replace("12", String(Math.round(result.to / 60))) : "pieces of 5 seconds" },
    { icon: "bell", name: "Alerts", value: String(result.alerts.length), note: "places to look at" },
    { icon: "tick", name: "Caught", value: `${result.caught} of ${total}`, note: result.caught === total ? "nothing was missed" : `${total - result.caught} missed`, tone: "good" },
    { icon: "cross", name: "False alarms", value: String(wrong), note: wrong === 0 ? "no alert for nothing" : kind === "point" ? (wrong >= days ? `${(wrong / days).toFixed(1)} each day` : `1 in ${Math.round(days / wrong)} days`) : `in ${result.normal.toLocaleString("en-GB")} normal ${kind === "heart" ? "beats" : "pieces"}`, tone: "bad" },
  ];
  return <Numbers cells={cells} />;
}

const STATE = { real: "Real problem", false: "False alarm", missed: "Missed" } as const;

function Alerts({ words, pack, result, missed, place, when, cut, onOpen }: { words: CaseWords; pack: Pack<any>; result: Result; missed: Row[]; place: number; when: (t: number) => string; cut: (a: number, b: number) => Line; onOpen: (p: number) => void }) {
  const [filter, setFilter] = useState<"all" | Row["state"]>("all");
  const [page, setPage] = useState(0);
  const rows = useMemo(() => {
    const all: Row[] = [...result.alerts.map((a): Row => ({ key: `a${a.start}`, alert: a, start: a.start, end: a.end, peak: a.peak, what: a.what, state: a.right ? "real" : "false" })), ...missed];
    return all.sort((a, b) => a.start - b.start);
  }, [result, missed]);
  const list = filter === "all" ? rows : rows.filter((r) => r.state === filter);
  const isOpen = (r: Row) => (r.alert ? place >= r.start && place <= r.end : place === r.peak);
  const at = list.findIndex(isOpen), pages = Math.max(1, Math.ceil(list.length / ROWS));
  useEffect(() => { setPage(at >= 0 ? Math.floor(at / ROWS) : 0); }, [at, filter, result]);
  const now = Math.min(page, pages - 1), shown = list.slice(now * ROWS, (now + 1) * ROWS);
  const count = (s: Row["state"]) => rows.filter((r) => r.state === s).length;
  const side = words.kind === "point" ? (words.id === "server" ? 0.5 : 2) * DAY : words.kind === "heart" ? 1.2 : 0;
  const save = () => {
    const iso = (t: number) => (words.kind === "point" ? new Date(t).toISOString() : t.toFixed(2));
    const text = ["start,end,what,result,checks that agree,times the limit", ...list.map((r) => [iso(r.start), iso(r.end), `"${r.what}"`, STATE[r.state], r.alert?.checks.map((c) => CHECK_WORDS[c].name).join(" + ") ?? "", r.alert ? strength(words.kind, pack, r.alert).toFixed(2) : ""].join(","))].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/csv" })); link.download = `alerts-${words.id}.csv`; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  return (
    <section className="panel alerts" data-tour="alerts" aria-label="Alerts">
      <div className="panel-head"><h2>Alerts</h2><button type="button" className="button plain small" onClick={save}><Icon name="save" size={17} />Save list</button></div>
      <Choice label="Filter" value={filter} onChange={setFilter} options={[{ value: "all", text: `All ${rows.length}` }, { value: "real", text: `Real ${count("real")}` }, { value: "false", text: `False ${count("false")}` }, { value: "missed", text: `Missed ${count("missed")}` }]} />
      {!shown.length ? <p className="empty">Nothing in this list.</p> : (
        <table><thead><tr><th>What</th><th className="wide">Signal</th><th className="mid">{words.kind === "patient" ? "Strength" : "Checks that agree"}</th><th>Result</th></tr></thead><tbody>
          {shown.map((r, i) => (
            <tr key={r.key} className={isOpen(r) ? "open" : ""} onClick={() => onOpen(r.peak)} data-tour={i === 0 ? "alerts-row" : undefined}>
              <td><button type="button" aria-pressed={isOpen(r)}>{r.what}</button><small>{when(r.start)}</small></td>
              <td className="wide"><Spark line={cut(r.start - side, r.end + side)} start={r.start} end={r.end} /></td>
              <td className="mid">{r.alert ? <>{words.kind !== "patient" && <span className="agree-dots" role="img" aria-label={`${r.alert.checks.length} of 5 checks`}>{allChecks.map((c) => <i key={c} className={r.alert!.checks.includes(c) ? "on" : ""} title={CHECK_WORDS[c].name} />)}</span>}<small>{strength(words.kind, pack, r.alert).toFixed(1)} times the limit</small></> : <small>No alert</small>}</td>
              <td><span className={`state ${r.state}`}><Icon name={r.state === "real" ? "tick" : r.state === "false" ? "cross" : "help"} size={16} />{STATE[r.state]}</span></td>
            </tr>))}
        </tbody></table>)}
      {pages > 1 && <div className="stepper"><button type="button" className="round" disabled={!now} onClick={() => setPage(now - 1)} aria-label="Previous page"><Icon name="left" /></button><span>Page {now + 1} of {pages}</span><button type="button" className="round" disabled={now === pages - 1} onClick={() => setPage(now + 1)} aria-label="Next page"><Icon name="right" /></button></div>}
    </section>
  );
}

function Spark({ line, start, end }: { line: Line; start: number; end: number }) {
  const W = 120, H = 34, x0 = line.x[0], x1 = line.x[line.x.length - 1], y = Array.from(line.y).filter(Number.isFinite), low = Math.min(...y), high = Math.max(...y);
  const s = { width: W, height: H, x: (v: number) => ((v - x0) / (x1 - x0)) * W, y: (v: number) => 3 + (1 - (v - low) / (high - low || 1)) * (H - 6), back: () => 0, value: () => 0 };
  return <svg width={W} height={H} aria-hidden="true"><rect x={s.x(start)} width={Math.max(3, s.x(end) - s.x(start))} height={H} className="marker on" /><path d={pathOf(line, s)} className="pen" /></svg>;
}

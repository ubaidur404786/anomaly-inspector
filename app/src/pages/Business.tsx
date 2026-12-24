import { useMemo, useState } from "react";
import { allChecks, day, hour, nice, pointAlerts } from "../lib/alerts";
import { loadPack, type PointInfo } from "../lib/data";
import { columnOf, inspect, readTable, rowsPerDay, timeOf, type OwnAlert, type Table } from "../lib/own";
import { CASES } from "../lib/words";
import { Choice, useLoad, Waiting } from "../parts/Bits";
import { Icon, Picture } from "../parts/Icons";
import { Strip } from "../parts/Strip";

const FIELDS = [
  { name: "Factory", id: "machine", pain: "A machine stops and the whole line waits.", need: "One sensor value every few minutes: temperature, vibration, pressure or current.", get: "A warning when the value leaves its usual path, with the expected value next to the real one." },
  { name: "Online shop", id: "taxi", pain: "Orders drop on a Tuesday and nobody sees it until Friday.", need: "Orders, visits or payments per hour, for at least a few weeks.", get: "An alert that knows your busy hours, so a quiet night is not a problem but a quiet noon is." },
  { name: "IT team", id: "server", pain: "Customers report the failure before your own tools do.", need: "Response time, errors or load, every minute or every five minutes.", get: "Early jumps before the complete failure, and a list to work through." },
  { name: "Production cycles", id: "heart", pain: "One bad press cycle among thousands, and every value is inside its limits.", need: "The signal of many repeated cycles, and a period in which all was fine.", get: "The cycle with the wrong shape or timing, drawn over a normal one." },
  { name: "Quality control", id: "new-patient", pain: "You know that a batch was bad, but not when it went wrong.", need: "Recordings with a simple label: good or bad.", get: "The seconds that made the batch look bad. Test it well first, because new machines can behave differently." },
];

export function Business() {
  const [field, setField] = useState(0), f = FIELDS[field];
  return (
    <div className="page business">
      <h1>Will this work for my business?</h1>
      <p className="lead">If you measure something again and again, probably yes. Find a problem like yours, then try it with your own file.</p>
      <section className="panel">
        <h2>Find a problem like yours</h2>
        <Choice label="Your field" options={FIELDS.map((x, i) => ({ value: i, text: x.name }))} value={field} onChange={setField} />
        <div className="field"><Picture id={f.id} /><dl><div><dt>The problem</dt><dd>{f.pain}</dd></div><div><dt>What you need</dt><dd>{f.need}</dd></div><div><dt>What you get</dt><dd>{f.get}</dd></div></dl></div>
        <p><a className="button" href={`#/inspect/${f.id}`}>See it on real data</a></p>
      </section>
      <Own />
      <Worth />
      <section className="panel">
        <h2>From a first file to daily use</h2>
        <ol className="path">
          <li><strong>Send one file.</strong> A few weeks of data, and the dates of problems you already know.</li>
          <li><strong>Learn what is normal.</strong> The checks are trained only on your calm periods.</li>
          <li><strong>Test on your past.</strong> You see which known problems it catches and how many false alarms you would get.</li>
          <li><strong>Run it beside your team.</strong> For some weeks it only watches. You switch it on when the numbers convince you.</li>
        </ol>
        <p className="hint">This website is a demonstration. Steps 2 to 4 are how a real project would continue.</p>
      </section>
    </div>
  );
}

interface Loaded { name: string; table: Table }

function Own() {
  const [file, setFile] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const take = async (name: string, text: () => Promise<string>) => {
    setError(""); setBusy(true);
    try { setFile({ name, table: readTable(await text()) }); } catch (e) { setFile(null); setError((e as Error).message); }
    setBusy(false);
  };
  const example = () => take("Example: factory machine", async () => {
    const pack = await loadPack<PointInfo>("machine"), value = pack.get("value"), { start, minutes } = pack.info;
    return ["time,temperature", ...Array.from(value, (v, i) => `${new Date(start + i * minutes * 60000).toISOString()},${v.toFixed(2)}`)].join("\n");
  });
  return (
    <section className="panel" id="own">
      <h2>Check your own file</h2>
      <p>Your file stays on your computer. It is read in this browser and never sent anywhere.</p>
      <label className={`dropzone${over ? " over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) take(f.name, () => f.text()); }}>
        <Icon name="file" size={34} /><span><strong>Choose a CSV file, or drop it here</strong><small>One row for each measurement, oldest first. A time column helps.</small></span>
        <input type="file" accept=".csv,.txt,.tsv,text/csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) take(f.name, () => f.text()); e.target.value = ""; }} />
      </label>
      <p><button type="button" className="button plain" onClick={example} disabled={busy}>{busy ? "Reading…" : "No file here? Use an example"}</button></p>
      {error && <p className="warn" role="alert">{error}</p>}
      {file && <OwnResultView key={file.name + file.table.rows.length} {...file} />}
    </section>
  );
}

function OwnResultView({ name, table }: Loaded) {
  const [column, setColumn] = useState(table.numbers[0].column);
  const times = useMemo(() => table.time === null ? null : Float64Array.from(table.rows, (r) => timeOf(r[table.time!])), [table]);
  const good = !!times && times.every((t, i) => Number.isFinite(t) && (!i || t >= times[i - 1]));
  const perDay = useMemo(() => (good ? rowsPerDay(times!) : 0), [times]);
  const [rhythm, setRhythm] = useState<"day" | "none">(perDay >= 4 && table.rows.length * 0.35 >= perDay * 3 ? "day" : "none");
  const [own, setOwn] = useState(""); // rows in one day when the file has no times
  const [pick, setPick] = useState(0);
  const value = useMemo(() => columnOf(table, column), [table, column]);
  const period = rhythm === "none" ? 0 : perDay || Math.max(0, Math.round(+own) || 0);
  const answer = useMemo(() => { try { return { result: inspect(value, period) }; } catch (e) { return { error: (e as Error).message }; } }, [value, period]);
  const x = useMemo(() => (good ? times! : Float64Array.from(value, (_, i) => i)), [value, times]);
  const { result } = answer;
  const alerts = result ? [...result.alerts].sort((a, b) => b.strength - a.strength).slice(0, 10) : [];
  const alert: OwnAlert | undefined = alerts[pick] ?? alerts[0];
  const say = (i: number) => (good ? `${day(x[i])}, ${hour(x[i])}` : `Row ${i + 1}`);
  const side = Math.max(30, perDay * 2), a = alert ? Math.max(0, alert.first - side) : 0, b = alert ? Math.min(value.length - 1, alert.last + side) : 0;
  const kind = good ? "date" as const : "row" as const;
  return (
    <div className="own" aria-live="polite">
      <h3>{name}</h3>
      <div className="own-set">
        {table.numbers.length > 1 && <label>Column to check <select value={column} onChange={(e) => { setColumn(+e.target.value); setPick(0); }}>{table.numbers.map((c) => <option key={c.column} value={c.column}>{c.name}</option>)}</select></label>}
        <Choice label="Rhythm" options={[{ value: "day", text: "Repeats every day" }, { value: "none", text: "No daily rhythm" }]} value={rhythm} onChange={(v) => { setRhythm(v); setPick(0); }} />
        {rhythm === "day" && !perDay && <label>Rows in one day <input type="number" min={2} value={own} onChange={(e) => setOwn(e.target.value)} /></label>}
        {rhythm === "day" && !period && <p className="hint">This file has no times. Type how many rows make one day, for example 24 for one row each hour.</p>}
      </div>
      {!result ? <p className="warn">{answer.error}</p> : <>
        <p>The first half, up to {say(result.testStart)}, taught the checks what is usual. In the second half <strong>{result.alerts.length === 0 ? "nothing unusual was found" : result.alerts.length === 1 ? "one place looks unusual" : `${result.alerts.length} places look unusual`}</strong>.</p>
        <Strip line={{ x, y: value }} from={x[0]} to={x[x.length - 1]} kind={kind} height={170} label="Your complete file with alerts marked" bands={result.alerts.map((o) => ({ start: x[o.first], end: x[o.last], strong: true }))}
          under={(s) => <rect className="learned" x={0} y={0} width={s.x(x[result.testStart])} height={170} />} />
        <p className="hint"><span className="key learned-key" />Learned from this part</p>
        {alert && <div className="own-alerts">
          <ol>{alerts.map((o, i) => <li key={o.first}><button type="button" aria-pressed={o === alert} onClick={() => setPick(i)}><strong>{say(o.peak)}</strong><small>{o.strength.toFixed(1)} times the limit</small></button></li>)}</ol>
          <div><h3>Why this place</h3>
            <p>The value was {nice(alert.value)}. {alert.checks.includes("L2") ? `At this time on earlier days it was about ${nice(alert.expected)}.` : `Values normally stay between ${nice(result.low)} and ${nice(result.high)}.`} {alert.checks.length === 2 ? "Both checks agree." : "One of the checks marked it."}</p>
            <Strip line={{ x: x.subarray(a, b + 1), y: value.subarray(a, b + 1) }} from={x[a]} to={x[b]} kind={kind} height={190} bands={[{ start: x[alert.first], end: x[alert.last] }]} label="The unusual place" /></div>
        </div>}
        <p className="hint">These are the two simplest of the five checks, “Usual range” and “Look back”. If the first half already contains problems, results are less exact. The two neural networks need training on your data first.</p>
      </>}
    </div>
  );
}

const WORTH = ["machine", "server", "taxi"];
const money = (v: number) => `${v < 0 ? "−" : ""}€${Math.abs(Math.round(v / 100) * 100).toLocaleString("en-GB")}`;

function Worth() {
  const [id, setId] = useState("machine"), words = CASES.find((c) => c.id === id)!;
  const { data, error } = useLoad(() => loadPack<PointInfo>(words.pack), words.pack);
  const [problems, setProblems] = useState(6), [cost, setCost] = useState(20000), [share, setShare] = useState(50), [check, setCheck] = useState(60);
  const rate = useMemo(() => {
    if (!data) return null;
    const r = pointAlerts(data, words.windows!, allChecks, 2), days = (r.to - r.from) / 86400000, wrong = r.alerts.filter((a) => !a.right).length;
    return { caught: r.caught, total: r.truth.length, wrong, days: Math.round(days), year: (wrong / days) * 365 };
  }, [data]);
  const found = rate ? problems * (rate.caught / rate.total) : 0, saved = found * cost * (share / 100), lost = rate ? rate.year * check : 0;
  const slide = (text: string, v: number, set: (n: number) => void, min: number, max: number, step: number, show: string) => <label key={text}><span>{text}<strong>{show}</strong></span><input type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} /></label>;
  return (
    <section className="panel">
      <h2>What could it be worth?</h2>
      <p>Move the sliders to your own numbers.</p>
      <Choice label="Similar to" options={WORTH.map((w) => ({ value: w, text: `Like the ${CASES.find((c) => c.id === w)!.short.replace("New York taxis", "taxis").toLowerCase()}` }))} value={id} onChange={setId} />
      <div className="worth">
        <div className="worth-set">
          {slide("Problems in one year", problems, setProblems, 1, 50, 1, String(problems))}
          {slide("Cost of one problem", cost, setCost, 500, 100000, 500, money(cost))}
          {slide("Part you save when you know in time", share, setShare, 5, 100, 5, `${share}%`)}
          {slide("Cost to look at one false alarm", check, setCheck, 10, 500, 10, `€${check}`)}
        </div>
        {!rate ? <Waiting error={error} height={200} /> : <div className="worth-sum" aria-live="polite">
          <dl><div><dt>Saved by problems found in time</dt><dd>{money(saved)}</dd></div><div><dt>Lost on false alarms</dt><dd>{money(-lost)}</dd></div><div className="sum"><dt>Left in one year</dt><dd>{money(saved - lost)}</dd></div></dl>
          <p className="hint">Based on this one example: {rate.caught} of {rate.total} problems caught and {rate.wrong} false {rate.wrong === 1 ? "alarm" : "alarms"} in {rate.days} days. That is very little data, and running costs are not included. Read it as a first idea, not as a promise.</p>
        </div>}
      </div>
    </section>
  );
}

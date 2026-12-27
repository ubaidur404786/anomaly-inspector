import { useEffect, useMemo, useRef, useState } from "react";
import { allChecks, pointAlerts, pointTime } from "../../engine/alerts";
import { loadPack, type Check, type CreateInfo, type Pack, type PointInfo } from "../../data/packs";
import { editHeart, editPoints, HEART_TOOLS, POINT_TOOLS, type HeartTool, type PointTool } from "./edit";
import { run } from "../../engine/run";
import { scoreBeats, scorePoints, scoreWindow, topMoments } from "../../engine/score";
import { CASES, CHECK_WORDS } from "../../catalog/checks";
import { Choice, Maths, useLoad, Waiting } from "../../ui/Bits";
import { Strip, type Band, type Line, type Phase, type Scale } from "../../ui/Strip";

/** Score the newest edit. While one is running, only the last waiting edit is kept. */
function useLive<In, Out>(input: In | null, score: (x: In) => Promise<Out>) {
  const [state, setState] = useState<{ out?: Out; error?: string; busy: boolean }>({ busy: true });
  const waiting = useRef<In | null>(null), working = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (input === null) return;
    waiting.current = input;
    if (working.current) return;
    working.current = true;
    (async () => {
      while (waiting.current !== null && alive.current) {
        const next = waiting.current;
        waiting.current = null;
        setState((s) => ({ ...s, busy: true }));
        try { const out = await score(next); if (alive.current) setState({ out, busy: waiting.current !== null }); }
        catch (e) { if (alive.current) setState({ error: String((e as Error).message ?? e), busy: false }); }
      }
      working.current = false;
    })();
  }, [input]);
  return state;
}

/** Drag on the paper to draw. Returns the drawn values by position. */
function useDrawing(places: ArrayLike<number>, reach: number) {
  const [drawn, setDrawn] = useState<Map<number, number>>(new Map());
  const last = useRef<{ i: number; v: number } | null>(null);
  const onPointer = (e: React.PointerEvent<SVGSVGElement>, s: Scale, phase: Phase) => {
    if (phase === "up" || phase === "cancel") { last.current = null; return; }
    if (phase === "down") e.currentTarget.setPointerCapture(e.pointerId);
    else if (!last.current) return;
    const at = s.back(e.nativeEvent.offsetX), v = s.value(e.nativeEvent.offsetY);
    let low = 0, high = places.length - 1;
    while (low < high) { const m = (low + high) >> 1; if (places[m] < at) low = m + 1; else high = m; }
    const from = last.current ?? { i: low, v };
    setDrawn((old) => {
      const next = new Map(old), a = Math.min(from.i, low) - (from.i === low ? reach : 0), b = Math.max(from.i, low) + (from.i === low ? reach : 0);
      for (let i = Math.max(0, a); i <= Math.min(places.length - 1, b); i++) next.set(i, from.i === low ? v : from.v + ((v - from.v) * (Math.min(Math.max(i, Math.min(from.i, low)), Math.max(from.i, low)) - from.i)) / (low - from.i));
      return next;
    });
    last.current = { i: low, v };
  };
  return { drawn, setDrawn, onPointer };
}

function Meters({ rows, busy, note }: { rows: { name: string; asks: string; at: number; alarm: boolean; text: string }[]; busy: boolean; note?: string }) {
  const count = rows.filter((r) => r.alarm).length;
  return (
    <section className={`meters${busy ? " busy" : ""}`} aria-label="What the checks say">
      <h2 aria-live="polite">{count === 0 ? "Nobody noticed anything" : `${count} of ${rows.length} raise an alarm`}</h2>
      {rows.map((r) => (
        <div key={r.name} className={`meter${r.alarm ? " alarm" : ""}`}>
          <div className="meter-name"><strong>{r.name}</strong><small>{r.asks}</small></div>
          <div className="bar" role="img" aria-label={`${r.name}: ${r.text}`}><i style={{ width: `${Math.min(100, Math.max(1, r.at * 100))}%` }} /><b /></div>
          <span className="verdict">{r.alarm ? "Alarm" : "Calm"}</span>
        </div>
      ))}
      <p className="hint">The line in the middle is the alarm limit.{note ? ` ${note}` : ""}</p>
    </section>
  );
}

const half = (ratio: number) => ratio / (1 + ratio); // the limit is always in the middle of the bar

export function Create() {
  const [mode, setMode] = useState<"heart" | "taxi" | "machine">("heart");
  return (
    <div className="page create">
      <h1>Can you fool it?</h1>
      <p className="lead">Break a calm, real signal. Use a tool, or draw on the paper with your mouse or finger. The trained checks answer live in your browser.</p>
      <Choice label="Signal" options={[{ value: "heart", text: "Heartbeat" }, { value: "taxi", text: "New York taxis" }, { value: "machine", text: "Factory machine" }]} value={mode} onChange={setMode} />
      {mode === "heart" ? <Heart /> : <Points key={mode} name={mode} />}
    </div>
  );
}

function Heart() {
  const { data, error } = useLoad(() => loadPack<CreateInfo>("create"), "create");
  return data ? <HeartDesk pack={data} /> : <Waiting error={error} height={300} />;
}

const SECONDS = Float64Array.from({ length: 1800 }, (_, i) => i / 360);

function HeartDesk({ pack }: { pack: Pack<CreateInfo> }) {
  const { info } = pack;
  const [sheet, setSheet] = useState(0);
  const [tool, setTool] = useState<HeartTool | null>("early");
  const [amount, setAmount] = useState(0);
  const [pick, setPick] = useState(1);
  const { drawn, setDrawn, onPointer } = useDrawing(SECONDS, 3);
  const original = pack.get(`signal_${sheet}`), beats = info.windows[sheet].beats;
  const inside = beats.map((b, i) => i).filter((i) => beats[i] >= 720 + 100 && beats[i] < 2520 - 140);
  const which = inside[Math.min(pick, inside.length - 1)];
  const edit = useMemo(() => {
    const made = editHeart(original, beats, which, tool, amount);
    drawn.forEach((v, i) => (made.signal[720 + i] = v));
    return made;
  }, [original, which, tool, amount, drawn]);
  const live = useLive(edit, async ({ signal, beats }) => {
    const rows = beats.map((_, i) => i).filter((i) => i > 0 && beats[i] >= 720 && beats[i] < 2520);
    const places = rows.map((i) => beats[i]);
    const [scores, network] = [await scoreBeats(pack, signal, places, rows.map((i) => beats[i - 1]), run), await scoreWindow(signal.slice(720, 2520), run)];
    return { scores, places, network, chosen: topMoments(network.moments) };
  });
  const line: Line = useMemo(() => ({ x: SECONDS, y: edit.signal.slice(720, 2520) }), [edit]);
  const changed = amount > 0 || drawn.size > 0;
  const reset = () => { setAmount(0); setDrawn(new Map()); };
  const out = live.out, bands: Band[] = [];
  let fact = "";
  if (out) {
    out.places.forEach((p, k) => {
      const votes = out.scores.ratio[k].filter((r) => r > 1).length;
      if (votes < 1) return;
      bands.push({ start: (p - 720) / 360 - 0.16, end: (p - 720) / 360 + 0.28, label: votes === 1 ? "1 check" : `${votes} checks` });
      const f = out.scores.facts[k];
      if (fact) return;
      const early = (info.facts.interval[0] - f.interval) / info.facts.interval[1] > info.facts.interval[2] * info.limits.L1;
      const high = Math.abs(f.height - info.facts.height[0]) / info.facts.height[1] > info.facts.height[2] * info.limits.L1;
      const reasons = [
        early && `It came ${f.interval.toFixed(2)} seconds after the beat before. The usual gap is ${info.facts.interval[0].toFixed(2)} seconds.`,
        high && `It is ${f.height.toFixed(1)} mV high. Usual is ${info.facts.height[0].toFixed(1)} mV.`,
        [1, 3, 4].some((c) => out.scores.ratio[k][c] > 1) && "Its shape is not like this person's normal beats."].filter(Boolean);
      fact = `The first marked beat: ${reasons.length ? reasons.join(" ") : "Its size, timing and shape are each almost usual, but together they are unusual enough for an alarm."}`;
    });
  }
  const seaAlarm = !!out && out.network.score > info.seanetLimit;
  const rows = out ? [...allChecks.map((c, k) => {
    const top = Math.max(0, ...out.scores.ratio.map((r) => r[k]));
    return { name: CHECK_WORDS[c].name, asks: CHECK_WORDS[c].heart, at: half(top), alarm: top > 1, text: `${top.toFixed(2)} times the limit` };
  }), { name: "SEA-Net", asks: "Looks at all 5 seconds at once", at: Math.min(1, Math.max(0, 0.5 + (out.network.score - info.seanetLimit) / 26)), alarm: seaAlarm, text: `score ${out.network.score.toFixed(1)}, limit ${info.seanetLimit.toFixed(1)}` }] : [];
  const top = Math.max(...original) , low = Math.min(...original), size = top - low;

  return (
    <>
      <div className="paper">
        <div className="paper-head"><h2>Five seconds of a real heartbeat</h2>{changed ? <span className="stamp edited">Edited by you</span> : <span className="stamp good">Real recording</span>}</div>
        <Strip line={line} from={0} to={5} kind="second" height={320} low={low - size * 0.75} high={top + size * 0.75} bands={bands} cursor="crosshair" drawing onPointer={onPointer} yTicks={false}
          label="The heartbeat. Drag to draw on it."
          under={(s) => tool && tool !== "noise" && !edit.gone ? <rect className="picked" x={s.x((edit.beats[which] - 720) / 360) - 22} y={s.height + 28} width={44} height={5} rx={2.5} /> : null}
          over={(s) => out && seaAlarm ? <g className="moments">{Array.from(out.chosen).map((c, i) => c ? <rect key={i} x={s.x(i / 180)} y={296} width={Math.max(2, s.width / 900)} height={6} /> : null)}</g> : null} />
        {seaAlarm && <p className="hint"><span className="key moments-key" />Where SEA-Net looked</p>}
        <div className="tools" role="group" aria-label="Tools">
          {(Object.keys(HEART_TOOLS) as HeartTool[]).map((t) => <button key={t} type="button" aria-pressed={t === tool} onClick={() => { setTool(t); setAmount(0.6); }}><strong>{HEART_TOOLS[t].name}</strong><small>{HEART_TOOLS[t].words}</small></button>)}
        </div>
        <div className="sliders">
          <label>How strong <input type="range" min={0} max={1} step={0.02} value={amount} onChange={(e) => setAmount(+e.target.value)} disabled={!tool} /></label>
          <label>Which beat <input type="range" min={0} max={inside.length - 1} step={1} value={Math.min(pick, inside.length - 1)} onChange={(e) => setPick(+e.target.value)} disabled={tool === "noise"} /></label>
          <button type="button" className="button plain" onClick={reset} disabled={!changed}>Undo all</button>
          <button type="button" className="button plain" onClick={() => { reset(); setSheet((sheet + 1) % info.windows.length); }}>Other recording</button>
        </div>
      </div>
      {live.error ? <p className="warn">The networks did not start in this browser. Reload the page to try again. ({live.error})</p> : !out ? <p className="hint" role="status">Loading the trained networks (about 15 MB, only once)…</p> :
        <div className="desk even">
          <Meters rows={rows} busy={live.busy} />
          <section className="why">
            <h2>Why?</h2>
            <p>{edit.gone ? `You removed a beat. The five checks look at one beat at a time. A missing beat gives them nothing to look at. SEA-Net sees the whole five seconds, so it could notice the gap. Here it ${seaAlarm ? "does" : "stays calm, so this mistake would be missed"}.`
              : fact || (seaAlarm ? "No single beat looks strange to the five checks. SEA-Net looks at all five seconds together, and it does find something." : changed ? "Every check stays below its limit. You fooled the inspector, or your change is still small enough to be normal." : "This is a calm piece of a real recording. Choose a tool above and watch what happens.")}</p>
            <h3>Three things to try</h3>
            <ul className="tries">
              <li><button type="button" className="link" onClick={() => { setDrawn(new Map()); setTool("missing"); setAmount(1); }}>Remove a beat</button> and see who notices.</li>
              <li><button type="button" className="link" onClick={() => { setDrawn(new Map()); setTool("early"); setAmount(0.24); }}>Move a beat a little</button> and find the point where the first alarm starts.</li>
              <li><button type="button" className="link" onClick={() => { setDrawn(new Map()); setTool("noise"); setAmount(0.5); }}>Shake the sensor</button>. Nothing is wrong with the heart, but is the inspector still calm?</li>
            </ul>
            <Maths><p>Each check gives every beat a score. The bar shows the highest score of the five seconds. Bar position = score ÷ (score + limit), so the limit is always in the middle.</p>{out && <table className="facts"><thead><tr><th>Check</th><th>Result</th></tr></thead><tbody>{rows.map((r) => <tr key={r.name}><td>{r.name}</td><td>{r.text}</td></tr>)}</tbody></table>}<p>The person is record {info.record} of the MIT-BIH database. SEA-Net never saw this person in training. The marker appears when at least one check calls a beat strange.</p></Maths>
          </section>
        </div>}
    </>
  );
}

function Points({ name }: { name: "taxi" | "machine" }) {
  const { data, error } = useLoad(() => loadPack<PointInfo>(name), name);
  return data ? <PointDesk pack={data} name={name} /> : <Waiting error={error} height={300} />;
}

function PointDesk({ pack, name }: { pack: Pack<PointInfo>; name: "taxi" | "machine" }) {
  const { info } = pack, value = pack.get("value"), words = CASES.find((c) => c.id === name)!;
  const day = 1440 / info.minutes, count = name === "taxi" ? 2 * day : day;
  // The first quiet stretch of the test part: no check raises an alarm and nothing is labelled.
  const first = useMemo(() => {
    const busy = [...pointAlerts(pack, words.windows!, allChecks, 1).alerts.map((a) => [a.start, a.end]), ...info.windows.map(([a, b]) => [pointTime(info, a), pointTime(info, b)])];
    for (let at = info.testStart + 4 * day; at + count < value.length; at += day) {
      const from = pointTime(info, at - 4), to = pointTime(info, at + count + 4);
      if (!busy.some(([a, b]) => a < to && b > from)) return at;
    }
    return info.testStart;
  }, [pack]);
  const [tool, setTool] = useState<PointTool | null>("spike");
  const [amount, setAmount] = useState(0);
  const x = useMemo(() => Float64Array.from({ length: count }, (_, i) => pointTime(info, first + i)), [first]);
  const { drawn, setDrawn, onPointer } = useDrawing(x, name === "taxi" ? 0 : 1);
  const calm = value.subarray(first, first + count), low = Math.min(...calm), high = Math.max(...calm);
  const size = name === "taxi" ? high - low : info.usual.L1[1] * 4;
  const edited = useMemo(() => {
    const out = editPoints(value, first, first + count, tool, amount, size);
    if (name === "taxi") for (let i = first; i < first + count; i++) out[i] = Math.max(0, out[i]);
    drawn.forEach((v, i) => (out[first + i] = v));
    return out;
  }, [first, tool, amount, drawn]);
  const live = useLive(edited, (v) => scorePoints(pack, name, v, first, first + count, run));
  const out = live.out, changed = amount > 0 || drawn.size > 0;
  const line: Line = { x, y: edited.slice(first, first + count) };
  const bands: Band[] = [];
  if (out) for (let i = 0; i < count; i++) {
    const votes = allChecks.filter((c) => out[c][i] > info.limits[c]).length;
    if (votes < 2) continue;
    const start = x[i] - info.minutes * 30000, end = x[i] + info.minutes * 30000, last = bands.at(-1);
    if (last && start - last.end <= info.minutes * 60000 * 2) last.end = end; else bands.push({ start, end });
  }
  let top = 0;
  const net = out && out.L5.every((s) => s <= info.limits.L5) && out.L4.some((s) => s > info.limits.L4) ? "L4" : "L5"; // the network that speaks
  if (out) for (let i = 0; i < count; i++) if (out[net][i] > out[net][top]) top = i;
  const highest = (c: Check) => out![c].reduce((a, b) => Math.max(a, b || 0), 0) / info.limits[c];
  const rows = out ? allChecks.map((c) => { const r = highest(c); return { name: CHECK_WORDS[c].name, asks: CHECK_WORDS[c].point, at: half(r), alarm: r > 1, text: `${r.toFixed(2)} times the limit` }; }) : [];
  const room = Math.max(size, high - low) * 0.8;
  return (
    <>
      <div className="paper">
        <div className="paper-head"><h2>{words.value}, {name === "taxi" ? "two calm days" : "one calm day"}</h2>{changed ? <span className="stamp edited">Edited by you</span> : <span className="stamp good">Real recording</span>}</div>
        <Strip line={line} from={x[0]} to={x[count - 1]} kind="date" height={320} low={name === "taxi" ? 0 : low - room} high={high + room} bands={bands} cursor="crosshair" drawing onPointer={onPointer} label={`${words.value}. Drag to draw on it.`} />
        <div className="tools" role="group" aria-label="Tools">{(Object.keys(POINT_TOOLS) as PointTool[]).filter((t) => t !== "shift" || name === "taxi").map((t) => <button key={t} type="button" aria-pressed={t === tool} onClick={() => { setTool(t); setAmount(0.6); }}><strong>{POINT_TOOLS[t].name}</strong><small>{POINT_TOOLS[t].words}</small></button>)}</div>
        <div className="sliders">
          <label>How strong <input type="range" min={0} max={1} step={0.02} value={amount} onChange={(e) => setAmount(+e.target.value)} /></label>
          <button type="button" className="button plain" onClick={() => { setAmount(0); setDrawn(new Map()); }} disabled={!changed}>Undo all</button>
        </div>
      </div>
      {live.error ? <p className="warn">The networks did not start in this browser. Reload the page to try again. ({live.error})</p> : !out ? <p className="hint" role="status">Loading the trained networks (about 15 MB, only once)…</p> :
        <div className="desk even">
          <Meters rows={rows} busy={live.busy} />
          <section className="why">
            <h2>Why?</h2>
            <p>{rows[3].alarm || rows[4].alarm ? `At the strangest moment the ${CHECK_WORDS[net].name.toLowerCase()} expected about ${Math.round(out.expected[net][top]).toLocaleString("en-GB")}, but the value was ${Math.round(line.y[top]).toLocaleString("en-GB")}.` : rows.some((r) => r.alarm) ? "The networks follow the change step by step, so each next value still looks expected to them. Another check looks further back and does notice." : changed ? "Every check stays below its limit. You fooled the inspector, or your change is still small enough to be normal." : "These are real, calm values. Choose a tool above and watch what happens."}</p>
            <h3>Good to know</h3>
            <p>{name === "taxi" ? "Try “Wrong time”. Every single value is ordinary, but it comes at the wrong hour. A check that only knows the usual range cannot see that." : "Try “Slow drift”. Real machines often break slowly. Networks that predict only the next value get used to a slow change."}</p>
            <Maths><p>Bar position = score ÷ (score + limit), so the limit is always in the middle. The marker appears when two checks agree on one moment.</p><table className="facts"><thead><tr><th>Check</th><th>Highest score</th></tr></thead><tbody>{rows.map((r) => <tr key={r.name}><td>{r.name}</td><td>{r.text}</td></tr>)}</tbody></table></Maths>
          </section>
        </div>}
    </>
  );
}

/** Many sensors, one cause. Choose a recording, look at the real readings, then let the inspector check them. */
import { useEffect, useMemo, useRef, useState } from "react";
import { day, hour } from "../../engine/alerts";
import { loadJson, loadPack } from "../../data/packs";
import { isDownloaded, prepare, run } from "../../engine/run";
import { partName, scoreParts, suspicion, times, type Kind, type Problem, type Real, type Recording, type Sample, type StorageInfo } from "../../engine/storage";
import type { CaseWords } from "../../catalog/checks";
import { Choice, useLoad, Waiting } from "../../ui/Bits";
import { Icon, Picture } from "../../ui/Icons";
import { AllSensors, Readings, ScoreMap, SIGNALS, type Signal } from "./Sensors";

const NAMES: Record<Kind, string> = { disk: "disk stopped reporting", cut: "server cut off", program: "storage program stopped", slow: "slow network" };
/** The signal that shows this kind of failure best. */
const BEST: Record<Kind, Signal> = { disk: "disks", cut: "traffic", program: "writing", slow: "waiting" };
const LOOK: Record<Kind, string> = {
  disk: "The line of this disk stops, while the other disks go on.", cut: "The line of this server is missing. The other two still report, but they may also get less data.",
  program: "This server writes less than the other two. The thick line shows it best.", slow: "This server waits much longer for answers than usual. The others also wait, because they need it." };
const MINUTE = 60000;
export const long = (ms: number) => { const m = Math.max(1, Math.round(ms / MINUTE)), h = Math.floor(m / 60), r = m % 60; return [h ? `${h} hour${h > 1 ? "s" : ""}` : "", r ? `${r} minute${r > 1 ? "s" : ""}` : ""].filter(Boolean).join(" "); };
const span = (a: number, b: number) => `${day(a)}, ${hour(a)} to ${hour(b)}`;

export function Storage({ words, first }: { words: CaseWords; /** the recording that is open first */ first?: string }) {
  const { data: samples, error } = useLoad(() => loadJson<Sample[]>("storage/index"), "storage");
  const [id, setId] = useState(first);
  const [results, setResults] = useState<Record<string, Float32Array>>({});
  const sample = samples?.find((s) => s.id === id) ?? samples?.[0];
  return (
    <div className="page board storage">
      <header className="board-head"><Picture id={words.id} /><div><h1>{words.question}</h1><p>{words.story}</p></div></header>
      {!samples || !sample ? <Waiting error={error} height={420} /> : <>
        <section className="panel" data-tour="samples" aria-label="Choose a recording">
          <div className="panel-head"><h2>1. Choose a recording</h2><p className="hint">Most of them hide a failure. The small line shows the downloads of customers.</p></div>
          <div className="samples">{samples.map((s) => (
            <button key={s.id} type="button" aria-pressed={s.id === sample.id} onClick={() => setId(s.id)}>
              <strong>{s.name}</strong><small>{day(s.start)}, {Math.round(s.hours)} hours</small>
              <svg viewBox="0 0 120 26" preserveAspectRatio="none" aria-hidden="true"><path className="pen" vectorEffect="non-scaling-stroke" d={`M${s.line.map((v, i) => `${((i / (s.line.length - 1)) * 120).toFixed(1)} ${(24 - v * 22).toFixed(1)}`).join("L")}`} /></svg>
              <span>{results[s.id] ? <><Icon name="tick" size={15} />Checked</> : "Not checked yet"}</span>
            </button>))}</div>
        </section>
        <Case key={sample.id} sample={sample} scores={results[sample.id]} onScores={(v) => setResults((old) => ({ ...old, [sample.id]: v }))}
          onNext={() => { setId(samples[(samples.indexOf(sample) + 1) % samples.length].id); document.querySelector(".samples")?.scrollIntoView({ block: "center" }); }} />
      </>}
      <p className="source">Data: {words.source} <a href="#/how">Licence and method</a></p>
    </div>
  );
}

function Case({ sample, scores, onScores, onNext }: { sample: Sample; scores?: Float32Array; onScores: (s: Float32Array) => void; onNext: () => void }) {
  const { data: pack, error } = useLoad(() => loadPack<StorageInfo>(`storage/${sample.id}`), sample.id);
  const [signal, setSignal] = useState<Signal>("traffic");
  const [chosen, setChosen] = useState(0);
  const [near, setNear] = useState(false);
  const [state, setState] = useState<{ busy?: "download" | "check"; error?: string }>({});
  const answer = useRef<HTMLElement>(null), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const time = useMemo(() => pack && times(pack), [pack]);
  if (!pack || !time) return <Waiting error={error} height={420} />;
  const { problems } = pack.info, problem = scores ? problems[chosen] : undefined;
  const show = (i: number) => { setChosen(i); setSignal(BEST[problems[i].kind]); setNear(true); };
  const check = async () => {
    try {
      if (!isDownloaded()) { setState({ busy: "download" }); await prepare("storage-servers"); }
      if (alive.current) setState({ busy: "check" });
      await new Promise((r) => setTimeout(r, 30)); // first draw the message
      const result = await scoreParts(pack, run);
      onScores(result);
      if (!alive.current) return;
      setState({});
      if (problems.length) setSignal(BEST[problems[0].kind]);
      requestAnimationFrame(() => { answer.current?.focus({ preventScroll: true }); answer.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
    } catch (e) { if (alive.current) setState({ error: String((e as Error).message ?? e) }); }
  };
  const first = time[0], last = time[time.length - 1] + MINUTE;
  const pad = problem ? Math.max(45 * MINUTE, (problem.end - problem.start) * 0.8) : 0;
  const zoom = near && problem ? [Math.max(first, problem.start - pad), Math.min(last, problem.end + pad)] as const : [first, last] as const;
  const info = SIGNALS[signal];
  return (
    <>
      <section className="panel" data-tour="readings" aria-label="Readings">
        <div className="panel-head"><h2>2. Look at the real readings</h2>
          {scores ? <span className="state real" data-tour="check"><Icon name="tick" size={18} />Checked. The answer is below.</span>
            : <button type="button" className="button go" data-tour="check" disabled={!!state.busy} onClick={check}><Icon name="target" />{state.busy === "download" ? "Getting ready…" : state.busy ? "Reading 171 sensors…" : "Check for anomalies"}</button>}</div>
        <p className="first-time" role="status">{state.busy === "download" && "The first check downloads the inspector to your browser. This can take 10 to 20 seconds. The next checks are much faster."}</p>
        {state.error && <p className="warn" role="alert">The check did not run. Reload the page and try again. ({state.error})</p>}
        <div className="panel-foot" data-tour="signals">
          <Choice label="Signal" options={(Object.keys(SIGNALS) as Signal[]).map((s) => ({ value: s, text: SIGNALS[s].name }))} value={signal} onChange={setSignal} />
          {problem && <Choice label="Time" options={[{ value: 0, text: "Whole recording" }, { value: 1, text: "Around the problem" }]} value={near ? 1 : 0} onChange={(v) => setNear(!!v)} />}
        </div>
        <p>{info.about} {!scores && <strong>{info.look}</strong>}{problem && signal === BEST[problem.kind] && <strong>{LOOK[problem.kind]}</strong>}</p>
        {signal === "all" ? <AllSensors pack={pack} time={time} from={zoom[0]} to={zoom[1]} problems={scores ? problems : []} />
          : <Readings pack={pack} time={time} signal={signal} from={zoom[0]} to={zoom[1]} problems={scores ? problems : []} />}
      </section>
      <section ref={answer} tabIndex={-1} className="answers" data-tour="answer" aria-label="Answer" aria-live="polite">
        {scores ? <Answer pack={pack} time={time} scores={scores} chosen={chosen} onChoose={show} onNext={onNext} /> : (
          <div className="panel ahead"><h2>3. Get the answer</h2>
            <ol><li><strong>When?</strong> The minutes in which something is wrong.</li><li><strong>Where?</strong> The part that broke, and how sure the inspector is.</li><li><strong>What does it mean?</strong> A short report that you can send to a colleague.</li></ol>
            <p className="hint">Can you see a problem in the readings? Make a guess first. Then press “Check for anomalies”.</p></div>)}
      </section>
    </>
  );
}

const isNear = (p: Problem, t: Real) => p.part === t.part && p.start <= t.end + 20 * MINUTE && p.end >= t.start - 3 * MINUTE;

function Answer({ pack, time, scores, chosen, onChoose, onNext }: { pack: Recording; time: Float64Array; scores: Float32Array; chosen: number; onChoose: (i: number) => void; onNext: () => void }) {
  const { problems, truth, severity, customers } = pack.info, p = problems[chosen] as Problem | undefined;
  const [real, setReal] = useState(true);
  const [copied, setCopied] = useState(false);
  const rank = useMemo(() => (p ? suspicion(pack, scores, p.start, p.end) : []), [pack, scores, p]);
  const highest = useMemo(() => scores.reduce((a, b) => Math.max(a, b), -Infinity) / pack.info.limit, [pack, scores]);
  const broken = p ? problems.filter((q) => q.start <= p.end && q.end >= p.start).map((q) => q.part) : [];
  const actions = [...new Set(problems.map((q) => q.first))];
  const report = [`Severity: ${severity}`, ...problems.map((q) => `${q.what}. ${span(q.start, q.end)} UTC (${long(q.end - q.start)}). ${q.why} How sure: ${q.sure}.`), `Customers: ${customers}`, ...actions.map((a) => `First check: ${a}`)].join("\n");
  const copy = () => navigator.clipboard?.writeText(report).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => undefined);
  const found = truth.filter((t) => t.found).length;
  return (
    <>
      <div className="verdict-line">
        <h2>{problems.length === 0 ? "The inspector found no problem." : problems.length === 1 ? `${problems[0].what}.` : `${problems.length} problems found.`}</h2>
        {problems.length > 1 && <div className="problem-tabs" role="group" aria-label="Problems">{problems.map((q, i) => (
          <button key={i} type="button" aria-pressed={i === chosen} onClick={() => onChoose(i)}><strong>{partName(q.part)}</strong><small>{hour(q.start)} to {hour(q.end)}</small></button>))}</div>}
      </div>
      <div className="answer-grid">
        <section className="map-panel" aria-label="When">
          <header><h2>{p ? "When did it happen?" : "Did anything happen?"}</h2>{truth.length > 0 && <label className="check"><input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} /> Show the real failure</label>}</header>
          {p ? <p><strong>{span(p.start, p.end)}</strong> ({long(p.end - p.start)}). Yellow means that the network raised an alarm for this part.</p>
            : <p>No part came close to an alarm. The highest score was only {Math.max(0, Math.round(highest * 100))}% of the limit.</p>}
          <ScoreMap pack={pack} time={time} scores={scores} truth={real ? truth : []} selected={p} />
        </section>
        <section className="panel" aria-label="Where">
          <h2>{p ? "Which part broke?" : "Is a part broken?"}</h2>
          <System broken={broken} main={p?.part} />
          {p ? <>
            <p>{p.why}</p>
            <h3>Most suspicious parts</h3>
            <ol className="rank">{rank.slice(0, 4).map((r) => (
              <li key={r.part} className={broken.includes(r.part) ? "hit" : ""}><span>{partName(r.part)}</span>
                <span className="bar"><i style={{ width: `${Math.min(100, r.times * 45)}%` }} /><b style={{ left: "45%" }} /></span></li>))}</ol>
            <p className="hint">The black line is the alarm limit.</p></> : <p>All 15 parts look healthy to the inspector.</p>}
        </section>
        <section className="panel" aria-label="What does it mean">
          <div className="panel-head"><h2>What does it mean?</h2>{p && <button type="button" className="button plain small" onClick={copy}><Icon name="file" size={17} />{copied ? "Copied" : "Copy report"}</button>}</div>
          {p ? <dl className="report">
            <div><dt>What happened</dt><dd>{p.what}. This lasted {long(p.end - p.start)}.</dd></div>
            <div><dt>How bad</dt><dd>Severity {severity}{problems.length > 1 ? ", for all problems together" : ""}. <small>SHAD sets this from the kind of failure and the number of parts, not from the downloads.</small></dd></div>
            <div><dt>Customers</dt><dd>{customers}</dd></div>
            <div><dt>Check first</dt><dd>{p.first}</dd></div>
            <div><dt>How sure</dt><dd>{p.sure === "sure" ? "Sure. In our tests, the named part was right in at least 97% of such reports." : `${p.sure[0].toUpperCase()}${p.sure.slice(1)}.`}</dd></div>
          </dl> : <p>Nothing to do. If customers still complain, look at the readings above yourself. The inspector can overlook weak failures.</p>}
        </section>
        <section className="panel" aria-label="Real answer">
          <h2>Was the inspector right?</h2>
          {!truth.length ? <p><span className="state real"><Icon name="tick" size={18} />Yes.</span> Nothing was broken in this recording.</p> : <>
            <p>{found === truth.length ? "Yes. It named every part that was really broken." : found ? `Only partly. It named ${found} of ${truth.length} broken parts.` : "No. There was a failure, and the inspector overlooked it."}</p>
            <ul className="truths">{truth.map((t) => { const mine = problems.find((q) => isNear(q, t)), late = mine ? Math.round((mine.start - t.start) / MINUTE) : 0; return (
              <li key={`${t.part}${t.start}`}><span className={`state ${t.found ? "real" : "missed"}`}><Icon name={t.found ? "tick" : "cross"} size={18} />{t.found ? "Found" : "Missed"}</span>
                <span><strong>{partName(t.part)}, {NAMES[t.kind]}</strong><small>Really broken {span(t.start, t.end)}.{mine ? late > 5 ? ` The alarm came ${long(late * MINUTE)} later.` : " The alarm came within 5 minutes." : t.kind === "slow" ? " The network was only slightly slower." : " Too few programs stopped to stand out."}</small></span></li>); })}</ul></>}
          <p className="hint">The network never saw this recording before. We picked these eight by hand to show good answers and mistakes. In the full test, about 1 in 8 failures was overlooked.</p>
          <p><button type="button" className="button" onClick={onNext}>Try the next recording</button></p>
        </section>
      </div>
    </>
  );
}

/** Three servers with four disks each. Broken parts are red and carry a word, so colour is not the only sign. */
function System({ broken, main }: { broken: string[]; main?: string }) {
  return (
    <div className="system" role="img" aria-label={broken.length ? `Broken: ${broken.map(partName).join("; ")}` : "No broken part"}>
      {["store1", "store2", "store3"].map((s, i) => (
        <div key={s} className={`box${broken.includes(s) ? " bad" : ""}${main === s ? " main" : ""}`}>
          <strong>Server {i + 1}</strong><small>{broken.includes(s) ? "Broken" : "Working"}</small>
          <div>{["g1disk01", "g1disk02", "g2disk01", "g2disk02"].map((d, k) => { const part = `${s}-${d}`, bad = broken.includes(part); return <span key={d} className={`${bad ? "bad" : ""}${main === part ? " main" : ""}`}>{bad && <Icon name="cross" size={14} />}Disk {k + 1}</span>; })}</div>
        </div>))}
    </div>
  );
}

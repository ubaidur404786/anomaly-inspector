import { useMemo, useState } from "react";
import { allChecks, heartAlerts, pointAlerts } from "../../engine/alerts";
import { loadJson, loadPack } from "../../data/packs";
import { CASES, CHECK_WORDS } from "../../catalog/checks";
import { Choice, useLoad, Waiting } from "../../ui/Bits";
import { Strip } from "../../ui/Strip";
import type { Results } from "../architecture/How";

interface Version { signal: number[]; score: number; chosen: number[]; beat: number | null }
interface Example { record: number; second: number; limit: number; before: Version; blamed: Version; other: Version }

export function Trust() {
  return (
    <div className="page trust">
      <h1>Can I trust it?</h1>
      <p className="lead">A good-looking explanation can still be wrong. So we tested the reasons, counted the mistakes, and show you where the inspector fails.</p>
      <Repair />
      <Sensitivity />
      <Reasons />
      <People />
      <section>
        <h2>What it cannot do</h2>
        <ul className="limits">
          <li><strong>It does not know the real cause.</strong> It can say “the temperature was far below normal”. It cannot say that a bearing is broken.</li>
          <li><strong>“Rare” can be wrong for new people.</strong> When SEA-Net said that only 5 of 100 normal pieces look this strange, for new people it was really 22 of 100.</li>
          <li><strong>Normal can change slowly.</strong> For one person we expected a normal beat to look this strange 1 time in 100. Later it was 17 to 44 times.</li>
          <li><strong>The same training can end differently.</strong> We trained SEA-Net three times. All three gave the same answer for only 80 of 100 pieces.</li>
          <li><strong>It is not a medical tool.</strong> The heart data is for study. Do not use this page to judge anybody's health.</li>
        </ul>
      </section>
    </div>
  );
}

function Repair() {
  const { data, error } = useLoad(() => loadJson<Example[]>("repairs"), "repairs");
  const [which, setWhich] = useState(0);
  const [view, setView] = useState<"before" | "blamed" | "other">("before");
  const x = useMemo(() => Float64Array.from({ length: 900 }, (_, i) => i / 180), []);
  if (!data) return <Waiting error={error} />;
  const example = data[which], v = example[view], alarm = v.score > example.limit;
  const [low, high] = [Math.min(...example.before.signal), Math.max(...example.before.signal)], room = (high - low) * 0.1;
  const bands: { start: number; end: number }[] = [];
  if (alarm) for (const i of v.chosen) { const last = bands.at(-1); if (last && i / 180 - last.end < 0.06) last.end = (i + 1) / 180; else bands.push({ start: i / 180, end: (i + 1) / 180 }); }
  const at = (score: number) => Math.min(100, Math.max(1, 50 + ((score - example.limit) / 26) * 100));
  return (
    <section>
      <h2>Repair the blamed beat. Does the alarm stop?</h2>
      <p className="lead">If a reason is true, then repairing that place must stop the alarm. Repairing another place must not.</p>
      <Choice label="Example" options={data.map((d, i) => ({ value: i, text: `Person ${i + 1}` }))} value={which} onChange={(i) => { setWhich(i); setView("before"); }} />
      <div className="paper">
        <Strip line={{ x, y: v.signal }} from={0} to={5} kind="second" height={250} low={low - room} high={high + room} bands={bands} yTicks={false} label="Five seconds of a heartbeat, before or after the repair"
          over={(s) => v.beat === null ? null : <g className="patch"><rect x={s.x(v.beat - 0.4)} y={8} width={s.x(0.75) - s.x(0)} height={s.height + 10} rx={4} /><text x={s.x(v.beat)} y={24} textAnchor="middle">Repaired</text></g>} />
        <div className="repair-row">
          <Choice label="Repair" options={[{ value: "before", text: "As recorded" }, { value: "blamed", text: "Repair the blamed beat" }, { value: "other", text: "Repair another beat" }]} value={view} onChange={setView} />
          <div className={`meter${alarm ? " alarm" : ""}`} aria-live="polite"><div className="bar"><i style={{ width: `${at(v.score)}%` }} /><b /></div><span className="verdict">{alarm ? "Alarm" : "Calm"}</span></div>
        </div>
      </div>
      <p>{view === "before" ? "The yellow marks show where the network looked." : view === "blamed" ? (alarm ? "The alarm is still on, so the reason was not complete." : "The alarm stops. The blamed beat really was the reason.") : alarm ? "The alarm stays on. This beat had nothing to do with it." : "The alarm stops here too, so the reason was not exact."} We did this for every alert, not only for these three. The table below shows how often it worked.</p>
    </section>
  );
}

const STRICT = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5, 3];

function Sensitivity() {
  const [id, setId] = useState("taxi");
  const [step, setStep] = useState(5);
  const words = CASES.find((c) => c.id === id)!, name = id === "heart" ? "heart_easy" : words.pack;
  const { data, error } = useLoad(() => loadPack<any>(name), name);
  const counts = useMemo(() => data && STRICT.map((s) => {
    const r = words.kind === "point" ? pointAlerts(data, words.windows!, allChecks, 2, s) : heartAlerts(data, allChecks, 2, s);
    return { caught: r.caught, total: r.truth.length, wrong: r.alerts.filter((a) => !a.right).length };
  }), [data]);
  const now = counts?.[step], most = counts ? Math.max(1, ...counts.map((c) => c.wrong)) : 1;
  return (
    <section>
      <h2>Every alarm has a price</h2>
      <p className="lead">Move the slider. A sensitive alarm finds more problems, but wakes you up more often for nothing. There is no perfect place, only one that fits your work.</p>
      <Choice label="Problem" options={["taxi", "machine", "server", "heart"].map((v) => ({ value: v, text: CASES.find((c) => c.id === v)!.short }))} value={id} onChange={setId} />
      {!now ? <Waiting error={error} height={170} /> : (
        <div className="tradeoff">
          <label><span>Very sensitive</span><input type="range" min={0} max={STRICT.length - 1} value={step} onChange={(e) => setStep(+e.target.value)} aria-label="Sensitivity" aria-valuetext={`${STRICT[step]} times the normal limit`} /><span>Very strict</span></label>
          <div className="balance" aria-live="polite">
            <p><strong>{now.caught} of {now.total}</strong> real problems found</p><div className="bar good"><i style={{ width: `${(now.caught / now.total) * 100}%` }} /></div>
            <p><strong>{now.wrong}</strong> false alarms</p><div className="bar bad"><i style={{ width: `${(now.wrong / most) * 100}%` }} /></div>
          </div>
          <p className="hint">{step === 5 ? "This is the limit we really use. It was set before the test." : `The limit is now ${STRICT[step]} times the one we use. This slider is only for learning. We did not use it to choose better numbers.`}</p>
        </div>)}
    </section>
  );
}

const PLACES: Record<string, string> = { "the minute": "the marked minute", "the named fact": "the named fact", "the red stretch": "the marked part of the beat", "the beat, one abnormal beat": "the marked beat, when one beat is abnormal", "the beat, several abnormal beats": "the marked beat, when several are abnormal", "the beat, false alarm": "the marked beat, when the alarm is false" };

function Reasons() {
  const { data, error } = useLoad(() => loadJson<Results>("results"), "results");
  return (
    <section>
      <h2>How often is the reason true?</h2>
      <p className="lead">We repaired the blamed place and counted how often the alarm stopped. Then we repaired a random place of the same size. The larger the difference, the more you can trust the reason.</p>
      {!data ? <Waiting error={error} /> : (
        <div className="scroll"><table className="big"><thead><tr><th>Data</th><th>Check</th><th>What it blames</th><th>Alarm stops</th><th>Random place</th><th>Trust the reason?</th></tr></thead><tbody>
          {data.trust.map((r, i) => { const [blamed, random] = r["alarm stops (blamed / random)"].split(" / "), verdict = r["is the reason true?"]; return (
            <tr key={i}><td>{r.data === "New patients" ? "New people" : r.data}</td><td>{CHECK_WORDS[r.method as "L1"]?.name ?? r.method}</td><td>{PLACES[r.blamed] ?? r.blamed}</td>
              <td className="share"><span className="mini"><i style={{ width: blamed }} /></span>{blamed}</td><td className="share"><span className="mini grey"><i style={{ width: random }} /></span>{random}</td><td><span className={`stamp ${verdict === "yes" ? "good" : verdict === "partly" ? "edited" : "false"}`}>{verdict === "yes" ? "Yes" : verdict === "partly" ? "Partly" : "Weak"}</span></td></tr>); })}
        </tbody></table></div>)}
      <p className="hint">This is why the “Odd one out” check never names a cause in this app.</p>
    </section>
  );
}

function People() {
  const { data, error } = useLoad(() => loadJson<Results>("results"), "results");
  const people = data && [...data.people].map((p) => ({ record: p.record as number, share: p["false alarms"] / p["normal windows"] })).sort((a, b) => a.share - b.share);
  return (
    <section>
      <h2>It works for most new people, but not for everybody</h2>
      <p className="lead">Each bar is one person whom SEA-Net has never seen. The bar shows how many of their normal 5-second pieces were marked by mistake.</p>
      {!people ? <Waiting error={error} /> : <div className="people" role="list">{people.map((p) => {
        const share = Math.round(p.share * 100);
        return <div role="listitem" key={p.record} aria-label={`Person ${p.record}: ${share}% false alarms`}><span>{share}%</span><i className={share > 15 ? "bad" : ""} style={{ height: `${Math.max(2, share)}%` }} /><small>{p.record}</small></div>; })}</div>}
      <p>For {people ? people.filter((p) => p.share <= 0.05).length : "many"} of {people?.length ?? 21} people at most 5% of the normal pieces are marked. For person 117 almost everything is. <a href="#/inspect/new-patient">Open “A new person”</a> and choose “A person it fails on” to see it.</p>
    </section>
  );
}

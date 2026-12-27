/** The user's own CSV file: choose it, check it, and look at it like any other recording. */
import { useState } from "react";
import type { Machine } from "../../data/source";
import { source } from "../../data";
import { CALM, MOST_BYTES, decode, example } from "./ownExample";
import { readView } from "../../lib/time";
import { History } from "../dashboard/History";
import type { Known } from "../start/Start";

interface Given { name: string; text: string }

export function Own({ machines, warnings, reports, onMark, view, onChange }: Known & { view?: string; onChange: () => void }) {
  const machine = machines.find((m) => m.own);
  const [file, setFile] = useState<Given | null>(null), [share, setShare] = useState(machine?.calm_share ?? 0.3);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [over, setOver] = useState(false), [checks, setChecks] = useState(0);
  const run = (work: () => Promise<unknown>) => {
    setBusy(true); setError("");
    // An old place in the address does not fit the new file.
    work().then(() => { location.hash = "#/own"; setChecks((n) => n + 1); onChange(); }, (e: Error) => setError(e.message)).finally(() => setBusy(false));
  };
  const check = (given: Given, calm: number) => { setFile(given); setShare(calm); run(() => source.checkOwn(given.name, given.text, calm)); };
  const take = async (chosen?: File) => {
    if (!chosen) return;
    if (chosen.size > MOST_BYTES) { setError(`This file is larger than ${MOST_BYTES / 1e6} MB. Take a shorter time, or fewer columns.`); return; }
    if (/\.(xlsx?|ods|pdf|zip)$/i.test(chosen.name)) { setError("This is no CSV file. In your table program choose “Save as” and then CSV."); return; }
    try { check({ name: chosen.name, text: decode(await chosen.arrayBuffer()) }, share); } catch { setError("The browser could not read this file."); }
  };
  return (
    <div className="page">
      <h1>My own data</h1>
      <p className="lead">Choose a CSV file. It is checked in your browser and is not sent anywhere. When you close or reload the page, it is gone.</p>
      <section className={`panel upload${over ? " over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}>
        <h2>{machine ? "Check another file" : "Your file"}</h2>
        <p>The first line holds the names. Every other line holds one moment: a time, and one or more numbers. Up to 8 columns with numbers are read.</p>
        <pre>time,temperature,pressure{"\n"}2026-03-02 00:00,47.2,6.05{"\n"}2026-03-02 00:30,46.9,5.98</pre>
        <div className="row">
          <label className="button go file">Choose a CSV file<input type="file" accept=".csv,.txt,.tsv,text/csv" disabled={busy} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} /></label>
          <button type="button" className="button plain" disabled={busy} onClick={() => check({ name: "Invented pump.csv", text: example() }, 0.3)}>Try an invented example</button>
          <span className="hint">or drop the file here</span>
        </div>
        <div className="calm"><p id="calm">Which part of the file was calm, without a problem? The method learns from it what is normal.</p>
          <div className="choice" role="group" aria-labelledby="calm">{CALM.map((c) => <button type="button" key={c.share} disabled={busy} aria-pressed={c.share === share} onClick={() => (file ? check(file, c.share) : setShare(c.share))}>{c.name}</button>)}</div>
          {!file && machine && <p className="hint">To check the open file with another calm part, choose the file again.</p>}</div>
        <div aria-live="polite">{busy ? <p className="hint">Checking the file…</p> : error && <p className="warn">{error}</p>}</div>
      </section>
      {machine && <Result key={`${checks} ${machine.title} ${machine.checked_from}`} machine={machine} view={view} busy={busy} onDelete={() => { setFile(null); run(() => source.deleteOwn()); }}
        warnings={warnings.filter((w) => w.machine === machine.name)} reports={reports.filter((r) => r.machine === machine.name)} onMark={onMark} />}
    </div>
  );
}

function Result({ machine, view, busy, onDelete, ...known }: Omit<Known, "machines"> & { machine: Machine; view?: string; busy: boolean; onDelete: () => void }) {
  return (
    <>
      <header className="page-head"><h2>{machine.title}</h2><span className="stamp">Your file</span><button type="button" className="button plain" disabled={busy} onClick={onDelete}>Remove this file</button></header>
      {!!machine.notes?.length && <section className="panel"><h3>How we read it</h3><ul className="steps">{machine.notes.map((n) => <li key={n}>{n}</li>)}</ul></section>}
      <History machine={machine} asked={readView(view)} {...known} />
    </>
  );
}

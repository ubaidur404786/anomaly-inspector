/** All anomalies of one recording, by time: warnings, false alarms, and the problems we missed. */
import { useEffect, useRef } from "react";
import type { Machine, Report, Warning } from "../../data/source";
import { moment, parse } from "../../lib/time";
import { rowsOf } from "./rows";

export function List({ machine, warnings, reports, picked, onPick }: { machine: Machine; warnings: Warning[]; reports: Report[]; picked: number | null; onPick: (id: number) => void }) {
  const rows = rowsOf(machine, warnings, reports), box = useRef<HTMLUListElement>(null), most = Math.max(...rows.map((r) => r.strength ?? 0));
  // Equal strengths say nothing, so then there is no bar.
  const bars = new Set(rows.flatMap((r) => r.strength ?? [])).size > 1;
  useEffect(() => {
    const ul = box.current, on = ul?.querySelector<HTMLElement>("[aria-pressed=true]")?.parentElement;
    if (ul && on && (on.offsetTop < ul.scrollTop || on.offsetTop + on.offsetHeight > ul.scrollTop + ul.clientHeight)) ul.scrollTop = on.offsetTop - ul.clientHeight / 2;
  }, [picked]);
  return (
    <section className="panel finds" aria-label="Anomalies">
      <div className="panel-head"><h2>Anomalies <small>{rows.length}</small></h2>{bars && <small className="hint">Bar: strength</small>}</div>
      {rows.length ? <ul ref={box}>{rows.map((r) => (
        <li key={r.id}><button type="button" aria-pressed={r.id === picked} onClick={() => onPick(r.id)}>
          <i className={r.look} /><span><strong>{r.name}</strong><small>{moment(parse(r.start), machine.axis)}</small></span>
          <span className="find-side">{r.truth && <small className={r.look}>{r.truth}</small>}{bars && r.strength != null && <span className="find-bar" title={`Strength ${r.strength.toFixed(1)}`}><b style={{ width: `${(100 * r.strength) / most}%` }} /></span>}</span>
        </button></li>))}</ul> : <p className="hint">None found.</p>}
    </section>
  );
}

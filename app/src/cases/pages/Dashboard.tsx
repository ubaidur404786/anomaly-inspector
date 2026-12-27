/** The one page for every domain: Past, Current and Future of the chosen problem. Only data and words change. */
import { useState } from "react";
import { caseLink, readPlace, type Phase } from "../lib/domains";
import { readView } from "../lib/time";
import { Phases } from "../parts/Phases";
import { ConnectPopup } from "../parts/Popup";
import { Future } from "./Future";
import { History } from "./History";
import { Replay } from "./Replay";
import type { Known } from "./Start";

export function Dashboard({ route, ...known }: Known & { route: string[] }) {
  const { domain, one, phase } = readPlace(route), [popup, setPopup] = useState(false);
  const machine = known.machines.find((m) => m.name === one.id);
  if (!machine) return <p className="page">This recording is not part of the website.</p>;
  const [text, look] = phase !== "future" ? ["Replay", ""] : machine.forecast?.length ? ["Forecast", ""] : ["No forecast", "bad"];
  const own = { warnings: known.warnings.filter((w) => w.machine === one.id), reports: known.reports.filter((r) => r.machine === one.id), onMark: known.onMark };
  const shown: Phase = phase === "checks" ? "past" : phase;
  return (
    <div className="page">
      <p className="hint">{domain.name}</p>
      <header className="page-head"><h1>{machine.title}</h1><span className={`stamp ${look}`}>{text}</span>{one.weak && <span className="stamp bad">Method not ready</span>}</header>
      <p className="lead">{machine.about}</p>
      <Phases one={one} phase={shown} />
      {shown === "past" ? <History key={one.id} machine={machine} asked={readView(route[3])} {...own} />
        : shown === "current" ? <Replay key={one.id} machine={machine} {...own} onConnect={() => setPopup(true)} />
        : machine.forecast?.length ? <Future key={one.id} machine={machine} warnings={own.warnings} />
        : <section className="panel"><h2>There is no forecast here</h2><p>{domain.noFuture ?? "It is not tested yet: too little is recorded. Until then we show nothing instead of a guess."}</p><p><a href={caseLink(one.id)}>Look at the past</a></p></section>}
      {popup && <ConnectPopup onClose={() => setPopup(false)} />}
    </div>
  );
}

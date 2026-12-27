/** The one page for every domain: History, Live and Future of the chosen problem. Only data and words change. */
import { useState } from "react";
import { caseLink, reasonOf, readPlace, type Phase } from "../../catalog/domains";
import { readView } from "../../lib/time";
import { datasetOf } from "../../catalog/datasets";
import { About } from "./About";
import { Phases } from "./Phases";
import { ConnectPopup } from "./ConnectPopup";
import { Future, NoFuture } from "./Future";
import { History } from "./History";
import { Replay } from "./Replay";
import type { Known } from "../start/Start";

export function Dashboard({ route, ...known }: Known & { route: string[] }) {
  const { domain, one, phase } = readPlace(route), [popup, setPopup] = useState(false);
  const machine = known.machines.find((m) => m.name === one.id);
  if (!machine) return <p className="page">This recording is not part of the website.</p>;
  const [text, look] = phase === "live" ? ["Replay", ""] : phase !== "future" ? ["Recorded", ""] : machine.forecast?.length ? ["Forecast", ""] : ["No forecast", "bad"];
  const own = { warnings: known.warnings.filter((w) => w.machine === one.id), reports: known.reports.filter((r) => r.machine === one.id), onMark: known.onMark };
  const shown: Phase = phase === "checks" ? "history" : phase;
  return (
    <div className="page">
      <header className="page-head"><h1>{machine.title}</h1><span className={`stamp ${look}`}>{text}</span>{one.weak && <span className="stamp bad">Method not ready</span>}<span className="hint">{datasetOf(one.id).name}, {domain.name.toLowerCase()}</span></header>
      <Phases one={one} phase={shown} />
      <div className="under"><About key={one.id} machine={machine} />{one.checks && <a href={caseLink(one.id, "checks")}>Change the checks</a>}</div>
      {shown === "history" ? <History key={one.id} machine={machine} asked={readView(route[3])} {...own} />
        : shown === "live" ? <Replay key={one.id} machine={machine} {...own} onConnect={() => setPopup(true)} />
        : machine.forecast?.length ? <Future key={one.id} machine={machine} warnings={own.warnings} />
        : <NoFuture machine={machine} reason={reasonOf(domain)} />}
      {popup && <ConnectPopup onClose={() => setPopup(false)} />}
    </div>
  );
}

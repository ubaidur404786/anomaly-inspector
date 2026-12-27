/** The same four views for every problem. One that does not fit stays visible in grey, with the reason. */
import { toast } from "../../parts/Toast";
import { PHASES, caseLink, closed, findCase, reasonOf, type Case, type Phase } from "../lib/domains";

export const Phases = ({ one, phase }: { one: Case; phase: Phase }) => (
  <nav className="phases" aria-label="View">{PHASES.map((p) => {
    const why = closed(findCase(one.id)!.domain, one, p.id);
    return why ? <button key={p.id} type="button" className="off" aria-disabled="true" onClick={() => toast(`“${p.name}” is not possible here. ${reasonOf(findCase(one.id)!.domain, one, p.id)}`)}>{p.name}<small>{why}</small></button> : <a key={p.id} href={caseLink(one.id, p.id)} aria-current={p.id === phase ? "page" : undefined}>{p.name}</a>;
  })}</nav>
);

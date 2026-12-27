/** History, Live and Future of one problem, each with a small moving picture. A view that does not fit stays in grey, with the reason. */
import type { ReactNode } from "react";
import { toast } from "../../ui/Toast";
import { PHASES, caseLink, closed, findCase, reasonOf, type Case, type Phase } from "../../catalog/domains";

/** 72 by 36. Each picture also makes sense when nothing moves. */
const PICTURES: Record<(typeof PHASES)[number]["id"], ReactNode> = {
  history: <><rect className="v-mark" x="40" y="3" width="13" height="30" rx="2" /><path className="v-line" d="M3 24l8-5 7 5 8-6 8 5 6-2 6-16 6 20 7-6 10 4" /><rect className="v-lens" x="3" y="2" width="20" height="32" rx="3" /></>,
  live: <><path className="v-line v-draw" pathLength="1" d="M3 22l8-6 7 8 8-12 8 13 8-9 8 5 8-5" /><circle className="v-dot" cx="60" cy="16" r="4" /></>,
  future: <><path className="v-range" d="M34 20L69 5V33z" /><path className="v-line" d="M3 24l8-8 8 7 8-9 7 6" /><path className="v-line v-ahead" d="M34 20l12-4 11 3 12-5" /></>,
};
const Look = ({ id, name, line }: { id: (typeof PHASES)[number]["id"]; name: string; line: string }) => <>
  <svg viewBox="0 0 72 36" aria-hidden="true">{PICTURES[id]}</svg><span><strong>{name}</strong><small>{line}</small></span></>;

export function Phases({ one, phase }: { one: Case; phase: Phase }) {
  const { domain } = findCase(one.id)!;
  return (
    <nav className="phases" aria-label="View">
      {PHASES.map((p) => {
        const why = closed(domain, one, p.id);
        return why ? <button key={p.id} type="button" className="view off" aria-disabled="true" onClick={() => toast(`“${p.name}” is not possible here. ${reasonOf(domain)}`)}><Look {...p} line={why} /></button>
          : <a key={p.id} className="view" href={caseLink(one.id, p.id)} aria-current={p.id === phase ? "page" : undefined}><Look {...p} /></a>;
      })}
    </nav>
  );
}

/** Past, Current and Future. "Checks" follows where the same data has the page that calculates in the browser. */
import { PHASES, caseLink, type Case, type Phase } from "../lib/domains";

export const Phases = ({ one, phase }: { one: Case; phase: Phase }) => (
  <nav className="phases" aria-label="View">{PHASES.filter((p) => p.id !== "checks" || one.checks).map((p) => <a key={p.id} href={caseLink(one.id, p.id)} aria-current={p.id === phase ? "page" : undefined}>{p.name}</a>)}</nav>
);

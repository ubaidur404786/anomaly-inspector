/** The four numbers above every dashboard. */
import { Icon, type IconName } from "./Icons";

export interface Cell { icon: IconName; name: string; value: string; note?: string; tone?: string }
export const Numbers = ({ cells }: { cells: Cell[] }) => (
  <dl className={`numbers${cells.some((c) => c.note) ? "" : " short"}`} data-tour="numbers" aria-live="polite">{cells.map((c) => (
    <div key={c.name} className={c.tone}><dt><Icon name={c.icon} />{c.name}</dt><dd>{c.value}</dd>{c.note && <dd className="note">{c.note}</dd>}</div>))}</dl>
);

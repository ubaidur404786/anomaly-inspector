/** A closed section. Its content is built when it is opened for the first time, so a page starts short and fast. */
import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "./Icons";

export function Fold({ icon, title, sub, children }: { icon: IconName; title: string; sub?: string; children: ReactNode }) {
  const [seen, setSeen] = useState(false);
  return (
    <details className="panel folded" onToggle={(e) => { if (e.currentTarget.open) setSeen(true); }}>
      <summary><Icon name={icon} size={24} /><h2>{title}</h2>{sub && <span>{sub}</span>}<Icon name="down" /></summary>
      {seen && <div className="folded-in">{children}</div>}
    </details>
  );
}

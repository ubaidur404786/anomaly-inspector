/** The way from the readings to the answer, about 1.5 seconds. It says openly that the result was saved before. */
import { useEffect, useRef, useState } from "react";

const STEPS = ["Read data", "Run checks", "Find place", "Explain"], EACH = 380;

export function Progress({ own, onDone }: { own?: boolean; onDone: () => void }) {
  const [at, setAt] = useState(0), done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { done.current(); return; }
    const timer = setTimeout(() => (at < STEPS.length ? setAt(at + 1) : done.current()), at < STEPS.length ? EACH : 60);
    return () => clearTimeout(timer);
  }, [at]);
  return (
    <section className="panel progress" aria-label="Investigating">
      <div className="progress-bar" role="progressbar" aria-label="Investigating" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={at}><b style={{ width: `${(100 * Math.min(at + 1, STEPS.length)) / STEPS.length}%` }} /></div>
      <ol>{STEPS.map((s, i) => <li key={s} className={i < at ? "done" : i === at ? "now" : undefined}>{s}</li>)}</ol>
      <p className="hint">{own ? "Saved result: your file was checked in this browser when you opened it." : "Saved result: the checks ran before, on our computer."}</p>
    </section>
  );
}

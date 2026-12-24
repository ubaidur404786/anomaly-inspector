import { useEffect, useState, type ReactNode } from "react";

/** Load something once. Shows a clear message when it fails. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key });
  useEffect(() => {
    let active = true;
    load().then((data) => active && setState({ key, data }), (e) => active && setState({ key, error: String(e.message ?? e) }));
    return () => { active = false; };
  }, [key]);
  return state.key === key ? state : { key, data: undefined, error: undefined };
}

export function Waiting({ error, height = 260 }: { error?: string; height?: number }) {
  return <div className="strip waiting" style={{ height }} role="status">{error ? `The data did not load. Check your connection and reload the page. (${error})` : "Loading real data…"}</div>;
}

export function Maths({ children, title = "Show the maths" }: { children: ReactNode; title?: string }) {
  return <details className="maths"><summary>{title}</summary><div>{children}</div></details>;
}

export function Choice<T extends string | number>({ label, options, value, onChange }: { label: string; options: { value: T; text: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.text}</button>)}
    </div>
  );
}

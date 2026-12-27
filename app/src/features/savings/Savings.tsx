import { useEffect, useState } from "react";
import type { Machine, Prices } from "../../data/source";
import { source, useLoad } from "../../data";
import { money } from "../../lib/format";

const FIELDS: { key: keyof Prices; name: string; unit: string }[] = [
  { key: "per_hour", name: "Loss for each hour of a stop", unit: "money" }, { key: "stop_hours", name: "Length of an emergency stop", unit: "hours" },
  { key: "planned_hours", name: "Production hours lost in a planned repair", unit: "hours" }, { key: "emergency_repair", name: "Emergency repair", unit: "money" },
  { key: "planned_repair", name: "Planned repair", unit: "money" }, { key: "check", name: "One check of the machine", unit: "money" }];

export function Savings({ machines }: { machines: Machine[] }) {
  const { value: client, error } = useLoad(() => source.client(), []);
  if (!client) return <div className="page"><h1>What a stop costs you</h1><p className={error ? "warn" : undefined}>{error ?? "Loading…"}</p></div>;
  const machine = machines.find((m) => client.machines[m.name]);
  return <Calculator prices={machine ? client.machines[machine.name] : { per_hour: 0, stop_hours: 0, planned_hours: 0, emergency_repair: 0, planned_repair: 0, check: 0 }} currency={client.currency} example={client.example_prices} />;
}

function Calculator({ prices: first, currency, example }: { prices: Prices; currency: string; example: boolean }) {
  const [text, setText] = useState(() => Object.fromEntries(Object.entries(first).map(([k, v]) => [k, String(v)])) as Record<keyof Prices, string>);
  const [counts, setCounts] = useState({ prevented: "1", false_alarms: "3" });
  const [edited, setEdited] = useState(false), [needs, setNeeds] = useState("");
  // Wait until the typing stops.
  useEffect(() => { const timer = setTimeout(() => setNeeds(JSON.stringify([text, counts])), 250); return () => clearTimeout(timer); }, [text, counts]);
  const valid = [...Object.values(text), ...Object.values(counts)].every((v) => v.trim() !== "" && Number(v) >= 0) && Object.values(counts).every((v) => Number.isInteger(Number(v)));
  const { value, error } = useLoad(async () => (valid && needs ? source.savings(Object.fromEntries(Object.entries(text).map(([k, v]) => [k, Number(v)])) as Prices, Number(counts.prevented), Number(counts.false_alarms)) : null), [needs, valid]);
  const input = (name: string, unit: string, now: string, change: (v: string) => void, step: string) => (
    <label key={name}><span>{name}</span><input type="number" min="0" step={step} value={now} onChange={(e) => { change(e.target.value); setEdited(true); }} /><small>{unit}</small></label>);
  return (
    <div className="page">
      <h1>What a stop costs you</h1>
      <p className="lead">Enter your own numbers and see what planned repairs could save.</p>
      <div className="worth">
        <form className="panel" onSubmit={(e) => e.preventDefault()}>
          <h2>Your numbers</h2>
          {example && !edited && <p className="stamp edited">Example prices. Replace them with yours.</p>}
          {FIELDS.map((f) => input(f.name, f.unit === "money" ? currency : f.unit, text[f.key], (v) => setText({ ...text, [f.key]: v }), "any"))}
          {input("Emergency stops that became planned repairs", "stops", counts.prevented, (v) => setCounts({ ...counts, prevented: v }), "1")}
          {input("False alarms in the same time", "alarms", counts.false_alarms, (v) => setCounts({ ...counts, false_alarms: v }), "1")}
        </form>
        <section className="panel" aria-live="polite">
          <h2>Avoided loss (estimate)</h2>
          {!valid ? <p className="warn">Every field needs a number of 0 or more. Stops and alarms must be whole numbers.</p> : error ? <p className="warn">{error}</p> : value && <>
            <p className={`sum${value.avoided < 0 ? " bad" : ""}`}>{money(value.avoided, currency)}</p>
            <p className="formula">{value.formula}</p>
            <p>Stops prevented x (hours saved x loss per hour + emergency repair - planned repair) - false alarms x one check.</p>
            {value.avoided < 0 && <p>With these numbers the false alarms cost more than the warnings save.</p>}</>}
          <p className="hint">We have not yet shown that a warning prevents a stop. A warning that comes too late saves nothing. In our final test on one compressor there were about 1.3 false alarms per month.</p>
        </section>
      </div>
    </div>
  );
}

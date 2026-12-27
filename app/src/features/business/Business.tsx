import { useState } from "react";
import { Choice } from "../../ui/Bits";
import { Picture } from "../../ui/Icons";

const FIELDS = [
  { name: "Factory", id: "machine", pain: "A machine stops and the whole line waits.", need: "One sensor value every few minutes: temperature, vibration, pressure or current.", get: "A warning when the value leaves its usual path, with the expected value next to the real one." },
  { name: "Online shop", id: "taxi", pain: "Orders drop on a Tuesday and nobody sees it until Friday.", need: "Orders, visits or payments per hour, for at least a few weeks.", get: "An alert that knows your busy hours, so a quiet night is not a problem but a quiet noon is." },
  { name: "IT team", id: "server", pain: "Customers report the failure before your own tools do.", need: "Response time, errors or load, every minute or every five minutes.", get: "Early jumps before the complete failure, and a list to work through." },
  { name: "Production cycles", id: "heart", pain: "One bad press cycle among thousands, and every value is inside its limits.", need: "The signal of many repeated cycles, and a period in which all was fine.", get: "The cycle with the wrong shape or timing, drawn over a normal one." },
  { name: "Quality control", id: "new-patient", pain: "You know that a batch was bad, but not when it went wrong.", need: "Recordings with a simple label: good or bad.", get: "The seconds that made the batch look bad. Test it well first, because new machines can behave differently." },
];

export function Business() {
  const [field, setField] = useState(0), f = FIELDS[field];
  return (
    <div className="page business">
      <h1>Will this work for my business?</h1>
      <p className="lead">If you measure something again and again, probably yes. Find a problem like yours, then try it with your own file.</p>
      <section className="panel">
        <h2>Find a problem like yours</h2>
        <Choice label="Your field" options={FIELDS.map((x, i) => ({ value: i, text: x.name }))} value={field} onChange={setField} />
        <div className="field"><Picture id={f.id} /><dl><div><dt>The problem</dt><dd>{f.pain}</dd></div><div><dt>What you need</dt><dd>{f.need}</dd></div><div><dt>What you get</dt><dd>{f.get}</dd></div></dl></div>
        <p><a className="button" href={`#/inspect/${f.id}`}>See it on real data</a></p>
      </section>
      <section className="panel" id="own">
        <h2>Check your own file</h2>
        <p>Your file stays on your computer. It is read in this browser and never sent anywhere.</p>
        <p><a className="button" href="#/own">Choose a file</a></p>
      </section>
      <section className="panel">
        <h2>What could it be worth?</h2>
        <p>Enter what a stop, a repair and a false alarm cost you.</p>
        <p><a className="button" href="#/savings">Calculate with your numbers</a></p>
      </section>
      <section className="panel">
        <h2>From a first file to daily use</h2>
        <ol className="path">
          <li><strong>Send one file.</strong> A few weeks of data, and the dates of problems you already know.</li>
          <li><strong>Learn what is normal.</strong> The checks are trained only on your calm periods.</li>
          <li><strong>Test on your past.</strong> You see which known problems it catches and how many false alarms you would get.</li>
          <li><strong>Run it beside your team.</strong> For some weeks it only watches. You switch it on when the numbers convince you.</li>
        </ol>
        <p className="hint">This website is a demonstration. Steps 2 to 4 are how a real project would continue.</p>
      </section>
    </div>
  );
}

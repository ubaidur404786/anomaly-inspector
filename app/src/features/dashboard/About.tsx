/** Everything about the recording that a visitor does not need at first. Closed until asked for. */
import type { Machine } from "../../data/source";
import { date, duration, moment, parse } from "../../lib/time";

export function About({ machine }: { machine: Machine }) {
  const axis = machine.axis ?? "date", first = parse(machine.first), last = parse(machine.last), learned = machine.checked_from && parse(machine.checked_from), { method } = machine;
  return (
    <details className="about"><summary>About this data</summary>
      <div>
        <p>{machine.about}</p>
        <dl>
          <div><dt>Recorded</dt><dd>{axis === "date" ? `${date(first)} to ${date(last)}` : `${duration(last - first, axis)}, no date`}</dd></div>
          {learned && <div><dt>Learned until</dt><dd>{axis === "date" ? date(learned) : moment(learned, axis)}. Problems are searched after that.</dd></div>}
          {method && <><div><dt>Method</dt><dd><strong>{method.name}.</strong> {method.how}</dd></div>
            <div><dt>Result here</dt><dd>{method.result}</dd></div>
            {method.tested && <div><dt>Test</dt><dd>{method.tested}</dd></div>}</>}
        </dl>
      </div>
    </details>
  );
}

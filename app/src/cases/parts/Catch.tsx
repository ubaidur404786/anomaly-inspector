/** The anomaly catcher above the past and the replay, with a short explanation of the open warning. */
import { useMemo, useState } from "react";
import { Nets } from "../../parts/Nets";
import { source, useLoad } from "../data";
import type { Machine, Report, Warning } from "../data/source";
import { architectureLink, findCase } from "../lib/domains";
import { FIVE, agreed, netsOf, pulseOf, savedRain, sayOf, tally, whatOf } from "../lib/nets";
import { DAY, moment, parse } from "../lib/time";
import { reportOf } from "../lib/words";

interface Props { machine: Machine; warnings: Warning[]; reports: Report[]; /** the warning to explain */ open?: Warning | null; onOpen: (id: number) => void; onThink?: (id: number | null) => void; /** the replay does not know the end yet */ playing?: boolean }

/** A calm piece of the recording for the top of the picture. */
export function usePulse(machine: Machine) {
  const from = parse(machine.first), sensor = machine.rule?.sensor ?? Object.keys(machine.sensors)[0];
  const { value: line } = useLoad(() => source.readings(machine.name, sensor, from, Math.min(parse(machine.last), from + (machine.axis === "elapsed" ? 5000 : 5 * DAY)), 180), [machine.name]);
  return useMemo(() => pulseOf(line?.high ?? []), [line]);
}

export function Catch({ machine, warnings, reports, open, onOpen, onThink, playing }: Props) {
  const nets = netsOf(machine), [on, setOn] = useState(() => nets.map(() => true)), pulse = usePulse(machine);
  const which = warnings.map((w) => w.id).join(), rain = useMemo(() => {
    const all = savedRain(machine, warnings, reports, on);
    // While a replay runs, nobody knows yet what will be missed.
    return playing ? { ...all, missed: 0, drops: all.drops.filter((d) => !d.tag || d.tag.id! >= 0) } : all;
  }, [machine.name, which, reports.length, on]);
  const five = nets.every((n) => !n.why), { missed } = rain, off = on.includes(false), real = open && reportOf(open, reports), causes = open?.answer.possible_causes ?? [], sum = tally(machine, warnings, reports);
  const votes = open ? agreed(machine, open) : [], count = votes.filter(Boolean).length;
  // A saved answer explains one stretch. The whole card stays below.
  return (
    <Nets rain={rain} signal={pulse} nets={nets} on={on} say={sayOf(machine)} words={machine.method ? undefined : ["reported", "not reported"]}
      onToggle={(i) => setOn(on.map((v, k) => (k === i ? !v : v)))} onOpen={onOpen} onThink={onThink}
      foot={<p><b className="dot red" />{playing ? (warnings.length ? "Caught so far in this replay" : "Nothing caught so far in this replay") : missed === 0 ? "No real problem fell through" : `${missed} real ${missed === 1 ? "problem" : "problems"} fell through`}
        {!playing && <small>{machine.method ? machine.method.result : `${sum.warnings} warnings, ${sum.warnings - sum.wrong} of them at the reported air leak.`}{machine.axis === "elapsed" && " In the nets, neighbouring places count as one ball."}{off && " A net is off, so this shows what the others would still catch. The warnings below do not change."}</small>}
        <small><a href={architectureLink(findCase(machine.name)?.domain.id)}>See how each check works inside</a></small></p>}
      help={five ? "A warning needs two checks that agree. It is counted at the first net that catches it. Switch a net off to see where the ball goes." : "This recording was checked with one method. The grey nets did not run here. Press one to read why."}>
      {open && <div className="caught"><h3>{whatOf(machine, open)}, {moment(parse(open.since), machine.axis)}</h3>
        <p className="votes-row"><span className="vote-dots" aria-hidden="true">{votes.map((v, i) => <i key={i} className={nets[i].why ? "none" : v ? "yes" : ""} title={nets[i].name} />)}</span>
          {five ? `${count} of ${FIVE.length} checks agree` : `Found by “${nets.find((n) => !n.why)!.name}”`}</p>
        <p>{open.answer.why}</p>
        {causes.length > 0 && <p><strong>Possible cause:</strong> {causes.join(", ")}. <em>A guess, not proven.</em></p>}
        {open.answer.steps[0] && <p><strong>Do first:</strong> {open.answer.steps[0].do}</p>}
        <p className="row"><button type="button" className="button go small" onClick={() => document.querySelector("#root .card")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}>Read the full answer</button>
          <span>{real ? "Real problem" : machine.method ? "False alarm" : "No failure reported"}</span></p></div>}
    </Nets>
  );
}

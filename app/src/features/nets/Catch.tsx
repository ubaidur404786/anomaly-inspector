/** The anomaly catcher beside the chart of History and Live. */
import { useMemo, useState } from "react";
import { Nets } from "./Nets";
import { source, useLoad } from "../../data";
import type { Machine, Report, Warning } from "../../data/source";
import { architectureLink, findCase } from "../../catalog/domains";
import { netsOf, pulseOf, savedRain, sayOf } from "./savedNets";
import { DAY, parse } from "../../lib/time";

interface Props { machine: Machine; warnings: Warning[]; reports: Report[]; onOpen: (id: number) => void; onPoint?: (id: number | null) => void; picked?: number | null; /** the replay does not know the end yet */ playing?: boolean }

/** A calm piece of the recording for the top of the picture. */
export function usePulse(machine: Machine) {
  const from = parse(machine.first), sensor = machine.rule?.sensor ?? Object.keys(machine.sensors)[0];
  const { value: line } = useLoad(() => source.readings(machine.name, sensor, from, Math.min(parse(machine.last), from + (machine.axis === "elapsed" ? 5000 : 5 * DAY)), 180), [machine.name]);
  return useMemo(() => pulseOf(line?.high ?? []), [line]);
}

export function Catch({ machine, warnings, reports, onOpen, onPoint, picked, playing }: Props) {
  const nets = netsOf(machine), [on, setOn] = useState(() => nets.map(() => true)), pulse = usePulse(machine);
  const which = warnings.map((w) => w.id).join(), rain = useMemo(() => {
    const all = savedRain(machine, warnings, reports, on);
    // While a replay runs, nobody knows yet what will be missed.
    return playing ? { ...all, missed: 0, drops: all.drops.filter((d) => !d.tag || d.tag.id! >= 0) } : all;
  }, [machine.name, which, reports.length, on]);
  const five = nets.every((n) => !n.why), { missed } = rain, off = on.includes(false);
  return (
    <Nets rain={rain} signal={pulse} nets={nets} on={on} say={sayOf(machine)} words={machine.method ? undefined : ["reported", "not reported"]}
      onToggle={(i) => setOn(on.map((v, k) => (k === i ? !v : v)))} onOpen={onOpen} onPoint={onPoint} picked={picked}
      foot={<p><b className="dot red" />{playing ? (warnings.length ? "Caught so far in this replay" : "Nothing caught so far in this replay") : missed === 0 ? "No real problem fell through" : `${missed} real ${missed === 1 ? "problem" : "problems"} fell through`}
        {off && <small>A net is off, so this shows what the others would still catch. The warnings do not change.</small>}
        <small><a href={architectureLink(findCase(machine.name)?.domain.id)}>See how each check works inside</a></small></p>}
      help={(machine.axis === "elapsed" ? "Neighbouring places count as one ball. " : "") + (five ? "A warning needs two checks that agree. It is counted at the first net that catches it. Switch a net off to see where the ball goes." : "This recording was checked with one method. The grey nets did not run here. Press one to read why.")} />
  );
}

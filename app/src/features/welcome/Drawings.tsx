/** A moving drawing for each dataset and each problem, 120 by 84. Colours come from the classes of Picture.
 *  Every drawing also makes sense when nothing moves. */
import type { ReactNode } from "react";
import { Picture } from "../../ui/Icons";

/** Heartbeats from left to right. A beat is [place, height, width]. */
const beats = (list: [number, number, number][]) => `M4 52${list.map(([x, h, w]) => `H${x - 2 * w}l${w} -5 ${w * 0.6} 7 ${w * 0.7} ${-h} ${w * 0.7} ${h + 8} ${w * 0.6} -10`).join("")}H116`;
const Trace = ({ d, odd, width }: { d: string; odd: number; width: number }) => <>
  <rect className="p-yellow glow" x={odd - width / 2} y="10" width={width} height="62" rx="4" />
  <path className="p-line d-draw" pathLength="1" d={d} /></>;

const Tower = ({ x, dark, lamp = "p-green" }: { x: number; dark?: boolean; lamp?: string }) => (
  <g><rect className={dark ? "p-ink" : "p-soft"} x={x} y="34" width="26" height="40" rx="3" />
    {[41, 52, 63].map((y) => <g key={y}><rect className="p-white" x={x + 4} y={y} width="18" height="7" rx="1.500" /><circle className={lamp} cx={x + 18} cy={y + 3.500} r="2" /></g>)}</g>);

/** Data on its way from the top to a server. */
const Packet = ({ x, slow }: { x: number; slow?: boolean }) => <circle className={slow ? "p-red d-fall d-slow" : "p-green d-fall"} cx={x} cy="14" r="3.200" />;

const DRAWINGS: Record<string, () => ReactNode> = {
  kpi: () => <>
    <rect className="p-soft" x="10" y="10" width="100" height="66" rx="6" /><rect className="p-white" x="15" y="24" width="90" height="47" rx="2" />
    <circle className="p-red" cx="18" cy="17" r="2.400" /><circle className="p-yellow" cx="26" cy="17" r="2.400" /><circle className="p-green" cx="34" cy="17" r="2.400" />
    <rect className="p-yellow glow" x="66" y="26" width="16" height="43" rx="2" /><path className="p-blue d-draw" pathLength="1" d="M18 56l8-6 8 5 8-7 8 6 8-5 8 5 6-24 6 26 8-6 8 5 8-6" /></>,
  metro: () => <>
    <path className="p-line" d="M4 75h112" />
    <g className="move"><path className="p-soft" d="M16 66V30q0-8 8-8h62q16 6 20 26v18z" /><rect className="p-white" x="24" y="31" width="16" height="14" rx="2" /><rect className="p-white" x="46" y="31" width="16" height="14" rx="2" /><path className="p-white" d="M70 31h14q9 4 12 14H70z" /><path className="p-ink" d="M16 52h91v7H16z" />
      <circle className="p-ink" cx="32" cy="68" r="6" /><circle className="p-ink" cx="50" cy="68" r="6" /><circle className="p-ink" cx="88" cy="68" r="6" /></g>
    <g className="p-pale"><path className="d-puff" d="M14 60q-6-2-6-7" /><path className="d-puff d-late" d="M12 66q-8 0-9-6" /></g></>,
  nab: () => <>
    <path className="p-line" d="M4 74h112" />
    <g className="move"><path className="p-yellow" d="M6 68v-7l7-2 5-8h15l6 8 8 2v7z" /><circle className="p-ink" cx="15" cy="69" r="4.500" /><circle className="p-ink" cx="37" cy="69" r="4.500" /></g>
    <g className="turn" style={{ transformOrigin: "62px 30px" }}>{[0, 45, 90, 135].map((a) => <rect key={a} className="p-ink" x="58.500" y="13" width="7" height="34" rx="1.500" transform={`rotate(${a} 62 30)`} />)}<circle className="p-ink" cx="62" cy="30" r="12" /><circle className="p-white" cx="62" cy="30" r="5" /></g>
    <rect className="p-soft" x="84" y="38" width="28" height="36" rx="3" />{[44, 54, 64].map((y, i) => <g key={y}><rect className="p-white" x="88" y={y} width="20" height="6" rx="1.500" /><circle className={i === 1 ? "p-red blink" : "p-green"} cx="104" cy={y + 3} r="1.900" /></g>)}</>,
  rats: () => <>
    <g className="turn" style={{ transformOrigin: "60px 42px" }}>{["p-soft", "p-yellow", "p-ink", "p-green", "p-red"].map((c, i) => {
      const at = (k: number) => `${(60 + 35 * Math.cos((k * 2 * Math.PI) / 5)).toFixed(1)} ${(42 + 35 * Math.sin((k * 2 * Math.PI) / 5)).toFixed(1)}`;
      return <path key={c} className={c} d={`M60 42L${at(i)}A35 35 0 0 1 ${at(i + 1)}z`} stroke="#fff" strokeWidth="2.500" />;
    })}</g>
    <circle className="p-white" cx="60" cy="42" r="17" /><path className="p-blue" d="M48 43l6-5 5 8 5-11 4 8 4-2" /></>,
  "storage disk": () => <>
    <rect className="p-soft" x="26" y="8" width="68" height="68" rx="4" />
    {[14, 29, 44, 59].map((y, i) => <g key={y} className={i === 2 ? "d-out" : undefined}><rect className={i === 2 ? "p-ink" : "p-white"} x="32" y={y} width="56" height="11" rx="2" /><path className={i === 2 ? "p-pale" : "p-line"} d={`M38 ${y + 5.500}h24`} /><circle className={i === 2 ? "p-red blink" : "p-green"} cx="81" cy={y + 5.500} r="2.800" /></g>)}</>,
  "storage cut": () => <>
    <path className="p-line" d="M19 34V14h82v20M60 14v4" /><path className="p-hot" d="M60 27v7" /><path className="p-hot blink" d="M54 19l12 7M66 19l-12 7" />
    <Tower x={6} /><Tower x={47} dark lamp="p-red" /><Tower x={88} /></>,
  "storage slow": () => <><Tower x={6} /><Tower x={47} dark lamp="p-yellow" /><Tower x={88} /><Packet x={19} /><Packet x={60} slow /><Packet x={101} /></>,
  "storage program": () => <>
    <path className="p-line" d="M10 74h100" />{[[18, 44], [48, 12], [78, 48]].map(([x, h], i) => <g key={x}><rect className={i === 1 ? "p-red" : "p-soft"} x={x} y={74 - h} width="24" height={h} /><rect className={i === 1 ? "p-red d-sink" : "p-ink d-grow"} style={{ transformOrigin: `0 ${74 - h + 5}px` }} x={x} y={74 - h - 5} width="24" height="5" /></g>)}
    <path className="p-line" strokeDasharray="4 5" d="M48 28h24" /></>,
  "storage missed": () => <>
    <path className="p-line" d="M10 44h32M78 44h32M18 44v18M34 44v18M86 44v18M102 44v18M10 53h32M78 53h32" />
    <circle className="p-red d-through" cx="60" cy="18" r="9" /><text x="60" y="80" textAnchor="middle">?</text></>,
  "heart easy": () => <Trace odd={62} width={30} d={beats([[20, 24, 4], [62, 34, 8], [100, 24, 4]])} />,
  "heart medium": () => <Trace odd={48} width={22} d={beats([[18, 26, 4], [48, 26, 4], [102, 26, 4]])} />,
  "heart hard": () => <Trace odd={76} width={22} d={beats([[18, 26, 4], [47, 26, 4], [76, 20, 4.5], [104, 26, 4]])} />,
  "example weather": () => <>
    <circle className="p-yellow beat" style={{ transformOrigin: "40px 34px" }} cx="40" cy="34" r="16" /><path className="p-white" stroke="#14283c" strokeWidth="2.500" d="M30 66a11 11 0 0 1 2-22 15 15 0 0 1 27 4 9 9 0 0 1 1 18z" />
    <rect className="p-soft" x="86" y="12" width="12" height="50" rx="6" /><circle className="p-red" cx="92" cy="66" r="10" /><rect className="p-red d-grow" style={{ transformOrigin: "0 62px" }} x="89.500" y="26" width="5" height="38" rx="2" /></>,
  "example traffic": () => <>
    <rect className="p-soft" y="38" x="4" width="112" height="36" rx="3" /><path className="p-pale" strokeDasharray="9 8" d="M8 56h104" />
    <g className="move"><rect className="p-yellow" x="22" y="42" width="24" height="10" rx="3" /><rect className="p-ink" x="56" y="42" width="24" height="10" rx="3" /></g><rect className="p-red" x="66" y="60" width="24" height="10" rx="3" />
    <rect className="p-ink" x="94" y="6" width="13" height="30" rx="4" /><circle className="p-red blink" cx="100.500" cy="13" r="3.400" /><circle className="p-yellow" cx="100.500" cy="21" r="3.400" /><circle className="p-green" cx="100.500" cy="29" r="3.400" /></>,
  "example finance": () => <>
    <path className="p-line" d="M12 8v66h100" /><rect className="p-yellow glow" x="58" y="10" width="18" height="60" rx="3" /><path className="p-blue d-draw" pathLength="1" d="M16 60l10-5 10 6 10-7 14 4 8-38 10 6 10-5 12 4 10-5" /></>,
  "example iot": () => <>
    <path className="p-line" d="M42 34h-8M42 46h-8M42 58h-8M78 34h8M78 46h8M78 58h8" /><rect className="p-ink" x="42" y="26" width="36" height="40" rx="4" /><rect className="p-soft" x="50" y="36" width="20" height="20" rx="2" />
    <path className="p-blue blink" d="M50 18q10-9 20 0M44 11q16-14 32 0" /></>,
  "example social": () => <>
    <path className="p-soft" d="M12 14h56a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H32L20 62V50h-8a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6z" /><path className="p-line" d="M18 27h42M18 37h28" />
    <path className="p-red beat" style={{ transformOrigin: "92px 54px" }} d="M92 74c-17-11-18-20-14-25 4-4 11-3 14 3 3-6 10-7 14-3 4 5 3 14-14 25z" /></>,
};
/** Drawings that the rest of the website already has. */
const SAME: Record<string, string> = { shad: "storage", heart: "heart", "city taxis": "taxi", "machine temperature": "machine", "cloud server": "server", "compressor 1": "metro", "new patient": "new-patient", "new patient failed": "new-patient" };

export const hasDrawing = (id: string) => id in DRAWINGS || id in SAME;
export function Drawing({ id }: { id: string }) {
  const own = DRAWINGS[id] ?? DRAWINGS[SAME[id]];
  return own ? <svg className="picture" viewBox="0 0 120 84" aria-hidden="true">{own()}</svg> : <Picture id={SAME[id] ?? id} />;
}

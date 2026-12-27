/** The whole recording in one small strip: real problems, false alarms and missed ones. A click travels there. */
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { source, useLoad } from "../data";
import type { Machine, Report, Warning } from "../data/source";
import { moment, parse, ticks, type View } from "../lib/time";
import { reportOf } from "../lib/words";
import { missedId, whatOf } from "../lib/nets";
import { linePath } from "./Chart";

const H = 62, LANE = 20;
interface Props { machine: Machine; sensor: string; warnings: Warning[]; reports: Report[]; view: View; all: View; /** the cloud thinks about this one */ thinking: number | null; onPlace: (at: number) => void; onOpen: (id: number) => void }

export function MiniMap({ machine, sensor, warnings, reports, view, all, thinking, onPlace, onOpen }: Props) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0), [drag, setDrag] = useState<number | null>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const { value: line } = useLoad(() => source.readings(machine.name, sensor, all.from, all.to, 600), [machine.name, sensor]);
  const x = (t: number) => ((t - all.from) / (all.to - all.from)) * width;
  const path = useMemo(() => {
    if (!line || !width) return "";
    const known = [...line.low, ...line.high].filter((v) => v !== null), low = Math.min(...known), high = Math.max(...known);
    return linePath(line, x, (v) => 4 + (1 - (v - low) / (high - low || 1)) * (H - 8));
  }, [line, width]);
  const marks = [...warnings.map((w) => ({ id: w.id, from: parse(w.since), look: reportOf(w, reports) ? "real" : "wrong", name: whatOf(machine, w) })),
    ...reports.map((r, i) => ({ id: missedId(i), from: parse(r.start), look: "missed", name: `Missed: ${r.text}`, r })).filter(({ r }) => !warnings.some((w) => reportOf(w, [r])) && (!machine.checked_from || parse(r.end) >= parse(machine.checked_from)))];
  const half = (view.to - view.from) / 2, middle = Math.min(all.to - half, Math.max(all.from + half, drag ?? view.from + half));
  const at = (e: PointerEvent) => { const r = box.current!.getBoundingClientRect(); return all.from + (Math.min(r.width, Math.max(0, e.clientX - r.left)) / r.width) * (all.to - all.from); };
  const learned = machine.checked_from ? x(parse(machine.checked_from)) : 0, axis = machine.axis ?? "date";
  return (
    <div className="minimap">
      <div ref={box}>{width > 0 && <svg width={width} height={H + LANE} role="img" aria-label={`The whole recording with ${marks.length} marks. Use the arrows below to go through the warnings.`}
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag(at(e)); }} onPointerMove={(e) => { if (drag !== null) setDrag(at(e)); }}
        onPointerUp={(e) => { if (drag === null) return; setDrag(null); const hit = marks.map((m) => ({ m, far: Math.abs(x(m.from) - x(at(e))) })).sort((a, b) => a.far - b.far)[0]; hit && hit.far < 7 && e.clientY > box.current!.getBoundingClientRect().top + H - 4 ? onOpen(hit.m.id) : onPlace(at(e)); }} onPointerCancel={() => setDrag(null)}>
        <rect width={width} height={H} rx={4} className="map-paper" />
        {learned > 0 && <><rect width={learned} height={H} rx={4} className="map-learned" />{learned > 120 && <text x={8} y={16}>Learned what is normal</text>}</>}
        <path d={path} className="pen" />
        <rect className="lens" x={x(middle - half)} width={Math.max(6, x(middle + half) - x(middle - half))} y={1} height={H - 2} rx={3} />
        {marks.map((m) => <g key={m.id} className={`mark ${m.look}${m.id === thinking ? " thinking" : ""}`} transform={`translate(${Math.min(width - 6, Math.max(6, x(m.from)))} ${H + 9})`}>
          {m.id === thinking && <circle r="5" className="ring" />}<circle r="5" /><title>{m.name}, {moment(m.from, axis)}</title></g>)}
        {ticks(all, Math.min(width, 500), axis).slice(1, -1).map((t) => <text key={t.at} x={x(t.at)} y={H - 5} textAnchor="middle" className="map-tick">{t.text}</text>)}
      </svg>}</div>
      <p className="hint map-key"><span><i className="real" />{machine.method ? "Real problem" : "Reported failure"}</span><span><i className="wrong" />{machine.method ? "False alarm" : "Nothing reported"}</span><span><i className="missed" />Missed</span><span>Click to go there.</span></p>
    </div>
  );
}

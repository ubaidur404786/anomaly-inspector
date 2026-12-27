/** The paper strip: readings in blue ink, warnings under a yellow marker, reported failures below. */
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { Axis, Readings } from "../data/source";
import { clock, day, moment, seconds, ticks, type View } from "../lib/time";
import { number } from "../lib/format";

/** Drawn right of `at`: the likely range, the forecast, the simple one beside it, and what really came. */
export interface Ahead { at: number; time: number[]; low: number[]; high: number[]; middle: number[]; simple: number[] | null; real: (number | null)[] | null }
export interface Band extends View { label: string; /** the one that the visitor selected: its label is always there */ picked?: boolean }
interface Props {
  readings?: Readings; view: View; unit: string; label: string; height?: number;
  warnings?: Band[]; reports?: Band[]; limit?: number; percent?: boolean; empty?: string; axis?: Axis; /** who marked the lower lane */ truth?: string;
  ahead?: Ahead; chosen?: View | null; onChoose?: (view: View | null) => void;
}

/** Down to the lowest and up to the highest reading of each stretch. The pen lifts at a pause. */
export function linePath({ time, low, high }: Readings, x: (t: number) => number, y: (v: number) => number) {
  let path = "", pen = "M";
  time.forEach((t, i) => {
    const a = low[i], b = high[i];
    if (a === null || b === null) { pen = "M"; return; }
    path += `${pen}${x(t).toFixed(1)} ${y(a).toFixed(1)}`;
    // A lone reading between two pauses still needs a visible dot.
    if (a !== b || pen === "M") path += `L${x(t).toFixed(1)} ${y(b).toFixed(1)}`;
    pen = "L";
  });
  return path;
}

export function Chart({ readings, view, unit, label, height = 300, warnings = [], reports = [], limit, percent, empty = "No data in this stretch", axis = "date", truth = "Reported by the operator", ahead, chosen, onChoose }: Props) {
  const box = useRef<HTMLDivElement>(null), begin = useRef<number | null>(null);
  const [width, setWidth] = useState(0), [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const lane = reports.length ? 40 : 0, top = 30, bottom = 26, plot = height - top - bottom - lane;
  const [min, max] = useMemo(() => {
    if (percent) return [0, 100];
    const more = ahead ? [...ahead.low, ...ahead.high, ...(ahead.simple ?? []), ...(ahead.real ?? []), ...(limit === undefined ? [] : [limit])] : [];
    const low = [...(readings?.low ?? []), ...more].filter((v) => v !== null), high = [...(readings?.high ?? []), ...more].filter((v) => v !== null);
    if (!low.length) return [0, 1];
    const a = Math.min(...low), b = Math.max(...high), room = (b - a || Math.abs(b) * 0.1 || 1) * 0.06;
    return [a - room, b + room];
  }, [readings, percent, ahead, limit]);
  const x = (t: number) => ((t - view.from) / (view.to - view.from)) * width;
  const y = (v: number) => top + (1 - (v - min) / (max - min)) * plot;
  const path = useMemo(() => (readings && width ? linePath(readings, x, y) : ""), [readings, width, view.from, view.to, min, max, height, lane]);
  const place = (b: View, least = 4) => { const a = Math.max(0, x(b.from)), c = Math.min(width, x(b.to)), w = Math.max(least, c - a); return { x: a, width: w }; };
  const seen = (b: View) => b.to > view.from && b.from < view.to;
  // The selected one is placed first. A label that would touch another one is left out.
  const taken: [number, number][] = [];
  const labels = [...warnings, ...reports.filter((r) => r.picked)].filter(seen).sort((a, b) => Number(!!b.picked) - Number(!!a.picked) || a.from - b.from).map((b) => { const at = Math.max(6, x(b.from)); return { ...b, at, end: at + b.label.length * 7.6 + 12 > width }; })
    .filter((b) => { const long = b.label.length * 7.6 + 12, start = Math.max(0, Math.min(b.at, width - long)); if (taken.some(([from, to]) => start < to && start + long > from)) return false; taken.push([start, start + long]); return true; });
  const at = (e: PointerEvent) => { const r = box.current!.getBoundingClientRect(); return view.from + (Math.min(r.width, Math.max(0, e.clientX - r.left)) / r.width) * (view.to - view.from); };

  const near = useMemo(() => {
    if (hover === null || !readings?.time.length) return null;
    let best = 0;
    readings.time.forEach((t, i) => { if (Math.abs(t - hover) < Math.abs(readings.time[best] - hover)) best = i; });
    return best;
  }, [hover, readings]);
  const next = ahead && hover !== null && hover >= ahead.at ? Math.max(0, ahead.time.filter((t) => t <= hover).length - 1) : null;
  const line = (values: (number | null)[]) => linePath({ time: ahead!.time, low: values, high: values }, x, y);
  const told = near === null || !readings ? null : { t: readings.time[near], low: readings.low[near], high: readings.high[near] };
  const when = (t: number) => (axis !== "date" ? moment(t, axis) : view.to - view.from < 7200000 ? `${day(t)}, ${seconds(t)}` : moment(t));

  const move = (e: PointerEvent) => {
    const t = at(e);
    setHover(t);
    if (begin.current !== null && Math.abs(x(t) - x(begin.current)) > 4) onChoose?.({ from: Math.min(t, begin.current), to: Math.max(t, begin.current) });
  };
  return (
    <div className="chart">
      <div ref={box} className="strip" style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className={onChoose ? "can-choose" : undefined}
            onPointerDown={(e) => { if (!onChoose || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); begin.current = at(e); onChoose(null); }}
            onPointerMove={move} onPointerUp={() => { begin.current = null; }} onPointerCancel={() => { begin.current = null; }} onPointerLeave={() => setHover(null)}>
            {warnings.filter(seen).map((b) => <rect key={b.from} className={b.picked ? "marker picked" : "marker"} y={top - 6} height={plot + 12} {...place(b)} />)}
            {reports.filter((b) => b.picked && seen(b)).map((b) => <rect key={b.from} className="marker missed" y={top - 6} height={plot + 12} {...place(b)} />)}
            {ahead && width > 0 && <polygon className="range" points={[...ahead.time.map((t, i) => [x(t), y(ahead.high[i])]), ...ahead.time.map((t, i) => [x(t), y(ahead.low[i])]).reverse()].map((p) => p.map((n) => n.toFixed(1)).join(" ")).join(" ")} />}
            {limit !== undefined && <g className="limit"><line x1={0} x2={width} y1={y(limit)} y2={y(limit)} /><text x={width - 8} y={y(limit) - 6} textAnchor="end">{ahead ? "Limit" : "Warning limit"} {number(limit, unit)}</text></g>}
            <path d={path} className="pen" />
            {ahead && <>{ahead.simple && <path d={line(ahead.simple)} className="beside" />}<path d={line(ahead.middle)} className="ahead" />{ahead.real && <path d={line(ahead.real)} className="pen" />}
              <line className="border" x1={x(ahead.at)} x2={x(ahead.at)} y1={top - 6} y2={top + plot + 6} /><text className="tag" x={x(ahead.at) + 6} y={16}>Forecast</text></>}
            {labels.map((b) => <text key={`${b.from} ${b.label}`} className={b.picked ? "tag picked" : "tag"} x={b.end ? width - 6 : b.at} y={16} textAnchor={b.end ? "end" : "start"}>{b.label}</text>)}
            {ticks(view, width, axis).map(({ at: t, text }) => x(t) > 24 && x(t) < width - 24 && <g key={t} className="tick"><line x1={x(t)} x2={x(t)} y1={top + plot + 6} y2={top + plot + 11} /><text x={x(t)} y={top + plot + 23} textAnchor="middle">{text}</text></g>)}
            {[min + (max - min) * 0.05, min + (max - min) * 0.95].map((v) => <text key={v} className="ytick" x={6} y={y(v) + 4}>{number(v, unit)}</text>)}
            {lane > 0 && <g className="lane"><rect y={height - lane} width={width} height={lane} className="lane-back" />{reports.filter(seen).map((b) => <rect key={b.from} className="reported" y={height - 14} height={9} rx={2} {...place(b)} />)}<text x={6} y={height - 22}>{truth}</text></g>}
            {chosen && <rect className="chosen" y={top - 6} height={plot + 12} {...place(chosen, 1)} />}
            {next !== null ? <line className="cross" x1={x(ahead!.time[next])} x2={x(ahead!.time[next])} y1={top - 6} y2={top + plot + 6} /> : told && <line className="cross" x1={x(told.t)} x2={x(told.t)} y1={top - 6} y2={top + plot + 6} />}
          </svg>
        )}
        {readings && !readings.time.length && <p className="nothing">{empty}</p>}
      </div>
      <p className="told" aria-hidden="true">{next !== null ? <><strong>{when(ahead!.time[next])}</strong> Forecast {number(ahead!.middle[next], unit)}, range {number(ahead!.low[next])} to {number(ahead!.high[next], unit)}{ahead!.real?.[next] != null && `, really ${number(ahead!.real[next]!, unit)}`}</> : told ? <><strong>{when(told.t)}</strong> {told.low === null || told.high === null ? "No data" : told.low === told.high ? number(told.low, unit) : `${number(told.low, unit)} to ${number(told.high, unit)}`}</>
        : axis !== "date" ? `${moment(view.from, axis)} to ${moment(view.to, axis)}` : view.to - view.from > 2 * 86400000 ? `${day(view.from)} to ${day(view.to)}` : `${day(view.from)}, ${clock(view.from)} to ${day(view.to)}, ${clock(view.to)}`}</p>
    </div>
  );
}

/** The paper strip: a signal in blue ink, alerts under a yellow highlighter, and the experts' labels below it. */
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { day, hour } from "../engine/alerts";

export type Phase = "down" | "move" | "up" | "cancel";
export interface Line { x: ArrayLike<number>; y: ArrayLike<number> }
export interface Band { start: number; end: number; label?: string; id?: number; strong?: boolean }
export interface Scale { x: (v: number) => number; y: (v: number) => number; width: number; height: number; back: (px: number) => number; value: (py: number) => number }

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    if (ref.current) watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

/** An SVG path. With more points than pixels, it keeps the lowest and highest point of each pixel. */
export function pathOf(line: Line, scale: Scale): string {
  const { x, y } = line, n = x.length;
  const out: string[] = [];
  let pen = "M";
  const put = (px: number, py: number) => { out.push(`${pen}${px.toFixed(1)} ${py.toFixed(1)}`); pen = "L"; };
  if (n <= scale.width * 3) {
    for (let i = 0; i < n; i++) if (Number.isFinite(y[i])) put(scale.x(x[i]), scale.y(y[i])); else pen = "M";
    return out.join("");
  }
  let pixel = -1, low = 0, high = 0;
  for (let i = 0; i < n; i++) {
    const p = Math.floor(scale.x(x[i]));
    if (p !== pixel) {
      if (pixel >= 0) { put(pixel, scale.y(y[low])); put(pixel, scale.y(y[high])); }
      pixel = p; low = high = i;
    } else { if (y[i] < y[low]) low = i; if (y[i] > y[high]) high = i; }
  }
  return out.join("");
}

export function ticksOf(from: number, to: number, kind: "date" | "second" | "row", width: number): { at: number; text: string }[] {
  const H = 3600000;
  const steps = kind === "date" ? [H, 3 * H, 6 * H, 12 * H, 24 * H, 48 * H, 168 * H, 336 * H, 672 * H] : [0.2, 0.5, 1, 2, 5, 10, 30, 60, 120, 300];
  const room = Math.max(2, width / 85), step = steps.find((s) => (to - from) / s <= room) ?? steps.at(-1)!;
  const out = [];
  if (kind === "row") {
    const rough = (to - from) / Math.max(2, width / 110), ten = 10 ** Math.floor(Math.log10(rough)), jump = Math.max(1, [1, 2, 5, 10].find((m) => m * ten >= rough)! * ten);
    for (let at = Math.ceil(from / jump) * jump; at <= to; at += jump) out.push({ at, text: `Row ${at.toLocaleString("en-GB")}` });
    return out;
  }
  for (let at = Math.ceil(from / step - 1e-6) * step; at <= to + 1e-6; at += step)
    out.push({ at, text: kind === "date" ? (step < 24 * H && at % (24 * H) ? hour(at) : day(at))
      : to - from > 100 ? `${Math.round(at / 60)} min` : from > 60 ? `${Math.floor(at / 60 + 1e-9)}:${String(Math.round((at % 60) * 10) / 10).padStart(2, "0")}` : `${Math.round(at * 10) / 10} s` });
  return out;
}

interface Props {
  line: Line; from: number; to: number; kind: "date" | "second" | "row"; height?: number; label: string;
  low?: number; high?: number; bands?: Band[]; selected?: number; onSelect?: (id: number) => void; truth?: Band[]; truthName?: string;
  onPointer?: (event: PointerEvent<SVGSVGElement>, scale: Scale, phase: Phase) => void;
  under?: (scale: Scale) => ReactNode; over?: (scale: Scale) => ReactNode; draw?: boolean; drawing?: boolean; quiet?: boolean; cursor?: string; yTicks?: boolean;
}

export function Strip({ line, from, to, kind, height = 260, label, low, high, bands = [], selected, onSelect, truth, truthName = "Real problems", onPointer, under, over, draw, drawing, quiet, cursor, yTicks = true }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const lane = truth ? 42 : 0, bottom = quiet ? 8 : 24, top = bands.some((b) => b.label) ? 34 : 14;
  const [min, max] = useMemo(() => {
    let a = low ?? Infinity, b = high ?? -Infinity;
    if (low === undefined || high === undefined)
      for (let i = 0; i < line.y.length; i++) {
        const v = line.y[i];
        if (low === undefined && v < a) a = v;
        if (high === undefined && v > b) b = v;
      }
    if (!Number.isFinite(a) || !Number.isFinite(b)) return [0, 1];
    const room = (b - a || 1) * 0.06;
    return [low ?? a - room, high ?? b + room];
  }, [line, low, high]);
  const plot = height - top - bottom - lane;
  const scale: Scale = {
    width, height: plot, x: (v) => ((v - from) / (to - from)) * width, y: (v) => top + (1 - (v - min) / (max - min)) * plot,
    back: (px) => from + (px / Math.max(1, width)) * (to - from), value: (py) => min + (1 - (py - top) / plot) * (max - min),
  };
  const path = useMemo(() => (width ? pathOf(line, scale) : ""), [line, width, from, to, min, max, height, top]);
  const seen = bands.filter((b) => b.end > from && b.start < to);
  const box = (b: Band, least: number) => {
    const a = scale.x(b.start), c = scale.x(b.end), w = Math.max(least, c - a);
    return { x: (a + c) / 2 - w / 2, w };
  };
  // Labels that would touch move to a second row.
  const last = [-99, -99];
  const pointer = (phase: Phase) => onPointer && ((e: PointerEvent<SVGSVGElement>) => onPointer(e, scale, phase));

  return (
    <div ref={ref} className={`strip${quiet ? " quiet" : ""}`} style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label} style={{ cursor, touchAction: drawing ? "none" : onPointer ? "pan-y" : undefined }}
          onPointerDown={pointer("down")} onPointerMove={pointer("move")} onPointerUp={pointer("up")} onPointerCancel={pointer("cancel")}>
          <defs>
            <clipPath id={`${id}c`}>{seen.map((b, i) => { const { x, w } = box(b, 5); return <rect key={i} x={x} y={0} width={w} height={height - lane} />; })}</clipPath>
          </defs>
          {under?.(scale)}
          {seen.map((b, i) => {
            const { x, w } = box(b, 5), y = top - 6, h = plot + 12;
            return (
              <path key={`h${i}`} className={`marker${b.strong || b.id === undefined || b.id === selected ? " on" : ""}`}
                d={`M${x} ${y + 2}L${x + w * 0.5} ${y - 1}L${x + w} ${y + 1}L${x + w - 1} ${y + h}L${x + w * 0.4} ${y + h + 2}L${x + 1} ${y + h - 1}Z`}
                onClick={b.id !== undefined && onSelect ? () => onSelect(b.id!) : undefined} style={{ cursor: onSelect ? "pointer" : undefined }} />
            );
          })}
          <path d={path} className={`pen${draw ? " drawing" : ""}`} pathLength={draw ? 1 : undefined} />
          {seen.length > 0 && <path d={path} className="pen hot" clipPath={`url(#${id}c)`} />}
          {over?.(scale)}
          {seen.filter((b) => b.label).map((b, i) => {
            const { x, w } = box(b, 5), middle = Math.min(width - 14, Math.max(14, x + w / 2)), half = b.label!.length * 4 + 7;
            const row = middle - half > last[0] ? 0 : middle - half > last[1] ? 1 : -1;
            if (row < 0) return null;
            last[row] = middle + half;
            const on = b.id === selected;
            return (
              <g key={`t${i}`} transform={`translate(${middle} ${12 + row * 15})`} className={`tag${on ? " on" : ""}`} onClick={onSelect && b.id !== undefined ? () => onSelect(b.id!) : undefined}>
                <rect x={-half + 2} y={-9} width={half * 2 - 4} height={16} rx={3} /><text textAnchor="middle" y={4}>{b.label}</text>
              </g>
            );
          })}
          {!quiet && ticksOf(from, to, kind, width).map(({ at, text }) => {
            const x = scale.x(at);
            return x > 18 && x < width - 18 ? <g key={at} className="tick"><line x1={x} x2={x} y1={height - lane - bottom + 2} y2={height - lane - bottom + 6} /><text x={x} y={height - lane - 5} textAnchor="middle">{text}</text></g> : null;
          })}
          {!quiet && yTicks && [min + (max - min) * 0.1, min + (max - min) * 0.9].map((v) => (
            <text key={v} className="ytick" x={6} y={scale.y(v) + 4}>{Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}k` : Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(1)}</text>
          ))}
          {truth && (
            <g className="truth">
              <rect x={0} y={height - lane} width={width} height={lane} className="lane" />
              {truth.filter((b) => b.end > from && b.start < to).map((b, i) => { const { x, w } = box(b, 4); return <rect key={i} x={x} y={height - 17} width={w} height={11} rx={2} className="real"><title>{b.label}</title></rect>; })}
              <text x={6} y={height - 25}>{truthName}</text>
            </g>
          )}
        </svg>
      )}
    </div>
  );
}

/** The place for a scene: one canvas for everything that moves, normal HTML above it, and the open detail on top. */
import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "../../../ui/Icons";

export const WIDE = 1200, HIGH = 646;
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export interface Station { id: string; name: string; sub?: string; x: number; /** from the top, when it is not a column */ y?: number; w: number; /** opens something */ more?: string }

/** `paint` is called for every picture while `moving`, and once after every other change. */
export function Stage({ label, paint, moving, stations, open, onOpen, detail, children }: {
  label: string; paint: (g: CanvasRenderingContext2D, seconds: number) => void; moving: boolean; stations: Station[]; open: string | null; onOpen: (id: string | null) => void; detail?: ReactNode; children: ReactNode;
}) {
  const canvas = useRef<HTMLCanvasElement>(null), road = useRef<HTMLDivElement>(null), draw = useRef(paint), last = useRef<HTMLElement | null>(null), sheet = useRef<HTMLElement>(null);
  draw.current = paint;
  const show = (now: number) => {
    const c = canvas.current;
    if (!c) return;
    const by = Math.min(2, devicePixelRatio || 1) * (c.clientWidth / WIDE), w = Math.round(WIDE * by), h = Math.round(HIGH * by);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext("2d")!;
    g.setTransform(by, 0, 0, by, 0, 0); g.clearRect(0, 0, WIDE, HIGH);
    draw.current(g, now / 1000);
  };
  useEffect(() => {
    if (!moving) { show(0); return; }
    let id = requestAnimationFrame(function next(now) { show(now); id = requestAnimationFrame(next); });
    return () => cancelAnimationFrame(id);
  }, [moving]);
  useEffect(() => { if (!moving) show(0); });
  useEffect(() => {
    const size = () => { const r = road.current; if (r) r.style.setProperty("--by", `${(canvas.current?.clientWidth ?? WIDE) / WIDE}`); show(0); };
    const watch = new ResizeObserver(size);
    watch.observe(canvas.current!); void document.fonts?.ready.then(size);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!open) { last.current?.focus({ preventScroll: true }); last.current = null; return; }
    sheet.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onOpen(null); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [open]);
  const walk = (s: Station) => { const r = road.current!; r.scrollTo({ left: (s.x - 14) * (canvas.current!.clientWidth / WIDE) + parseFloat(getComputedStyle(canvas.current!.parentElement!).marginLeft), behavior: still() ? "auto" : "smooth" }); };
  return (
    <div className="stage">
      <nav className="stage-ways" aria-label="Go to a part of the picture">{stations.map((s) => <button key={s.id} type="button" onClick={() => walk(s)}>{s.name}</button>)}</nav>
      <div className={open ? "stage-road aside" : "stage-road"} ref={road} tabIndex={-1}>
        <div className="stage-floor">
          <canvas ref={canvas} role="img" aria-label={label} />
          <div className="stage-top" inert={open !== null} onClickCapture={(e) => { last.current = (e.target as Element).closest("button"); }}>
            {stations.map((s) => <div key={s.id} className="station" style={{ left: s.x, top: s.y, width: s.w }}><strong>{s.name}{s.more && <button type="button" className="plus" aria-label={s.more} title={s.more} onClick={() => onOpen(s.id)}><Plus /></button>}</strong>{s.sub && <span>{s.sub}</span>}</div>)}
            {children}
          </div>
        </div>
      </div>
      {open && <><button type="button" className="stage-veil" aria-label="Close the details" tabIndex={-1} onClick={() => onOpen(null)} />
        <section className="sheet" ref={sheet} tabIndex={-1} aria-label="Details">
          <button type="button" className="sheet-close" aria-label="Close" onClick={() => onOpen(null)}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          {detail}</section></>}
    </div>
  );
}
export const Plus = () => <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>;

export function Player({ playing, onPlay, onStep, children }: { playing: boolean; onPlay: () => void; onStep: (by: number) => void; children: ReactNode }) {
  return (
    <div className="player">
      <button type="button" className="player-play" aria-label={playing ? "Pause" : "Play"} onClick={onPlay}><Icon name={playing ? "pause" : "play"} /></button>
      <button type="button" className="player-step" aria-label="One step back" onClick={() => onStep(-1)}><Icon name="left" /></button>
      <button type="button" className="player-step" aria-label="One step forward" onClick={() => onStep(1)}><Icon name="right" /></button>
      {children}
    </div>
  );
}

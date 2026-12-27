/**
 * The anomaly catcher. Points leave the signal and fall through one net for each check. It is the same for every problem:
 * always five nets, and one that did not run on this recording stays in grey.
 * The size of a ball shows how obvious a problem is: the first net has large holes and only stops large balls.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Rain } from "../lib/rain";
import { heightOf, Sky, type Ball } from "../lib/sky";
import { Icon } from "./Icons";
import { toast } from "./Toast";

export interface Net { name: string; /** why it did not run on this recording */ why?: string }
interface Props {
  rain: Rain; signal: number[]; nets: Net[]; on: boolean[]; /** one sentence about this problem */ say: string;
  /** words for the two kinds of caught balls */ words?: [string, string];
  onToggle?: (net: number) => void; /** a click on the thinking cloud */ onOpen?: (id: number) => void; /** what the cloud thinks about now */ onThink?: (id: number | null) => void;
  foot: ReactNode; help: string; children?: ReactNode;
}
const KEY = "animation";
const wanted = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };

export function Nets(props: Props) {
  const { rain, nets, on, say, words = ["real", "false"], onToggle, foot, help, children } = props;
  const [shown, setShown] = useState(wanted), [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const show = (next: boolean) => { setShown(next); try { localStorage.setItem(KEY, next ? "on" : "off"); } catch { /* not important */ } };
  const running = nets.map((n) => !n.why), left = on.filter((v, i) => v && running[i]).length;
  const press = (i: number) => {
    if (nets[i].why) toast(nets[i].why!);
    else if (!onToggle) toast("Switching checks on and off is not possible in this view.");
    else if (on[i] && left === 1) toast(`${nets[i].name} is the only check that is on here, so it stays on.`);
    else onToggle(i);
  };
  return (
    <section className="nets" data-tour="nets" aria-label="Anomaly catcher">
      <header><h2>Anomaly catcher</h2><div>
        {shown && <button type="button" className="round" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause the animation" : "Play the animation"}><Icon name={playing ? "pause" : "play"} size={16} /></button>}
        <button type="button" className="ghost" onClick={() => show(!shown)}>{shown ? "Hide animation" : "Show animation"}</button></div></header>
      <p className="nets-say">{say}</p>
      <div className={`nets-body${shown ? "" : " still"}`}>
        {shown && <Picture {...props} running={running} playing={playing} />}
        {nets.map((net, i) => (
          <div key={i} className={`net-word${net.why ? " unused" : on[i] ? "" : " off"}`} style={shown ? { top: `${heightOf(i) * 100}%` } : undefined}>
            <label data-tour={i === 0 ? "nets-toggle" : undefined}><input type="checkbox" checked={!net.why && on[i]} aria-disabled={!!net.why} onChange={() => press(i)} /><strong>{net.name}</strong></label>
            {net.why ? <span>not used here</span> : <span><b className="dot red" />{rain.real[i]} {words[0]} <b className="dot" />{rain.wrong[i]} {words[1]}</span>}
          </div>))}
        {shown && <span className="net-calm">Normal data</span>}
      </div>
      <div className="nets-foot">{foot}</div>
      {children}
      <details><summary>What do the balls mean?</summary>
        <p>Small grey balls are normal data and fall through. Red balls are real problems. A large ball is an obvious problem, a small one is hard to see. A grey ball in a net is a false alarm. A red ball on the green line at the bottom was missed. The labels come one after the other. Point at a ball to see its label at once.</p>
        <p>{help}</p></details>
    </section>
  );
}

function Picture({ rain, signal, on, running, playing, onOpen, onThink }: Props & { running: boolean[]; playing: boolean }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), cloud = useRef<HTMLButtonElement>(null);
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 }), [thought, setThought] = useState<Ball | null>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ width: Math.round(e.contentRect.width), height: Math.round(e.contentRect.height) }));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  // The cloud must not run away from the mouse.
  const [held, setHeld] = useState(false), sky = useRef<Sky | null>(null), run = useRef(true), tell = useRef(onThink);
  run.current = playing && !held; tell.current = onThink;
  useEffect(() => {
    const c = canvas.current?.getContext("2d");
    if (!c || !width) return;
    const sharp = Math.min(2, devicePixelRatio || 1);
    canvas.current!.width = width * sharp; canvas.current!.height = height * sharp;
    c.setTransform(sharp, 0, 0, sharp, 0, 0);
    const s = new Sky(width, height, rain, running, on, signal);
    sky.current = s;
    for (let i = 0; i < 300; i++) s.step(1 / 30); // start with some balls already caught
    let frame = 0, last = 0, seen = true, now: Ball | null = null;
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    watch.observe(canvas.current!);
    const loop = (at: number) => {
      const dt = Math.min(0.04, (at - last) / 1000);
      if (run.current && seen) s.step(dt); else s.settle(dt);
      last = at; frame = requestAnimationFrame(loop);
      if (s.thought !== now) { now = s.thought; setThought(now); setHeld(false); tell.current?.(now?.drop?.tag?.id ?? null); }
      if (!seen) return;
      // The words of a new label need one moment to appear. Until then there is no cloud.
      const e = now ? cloud.current : null, size = { w: e?.offsetWidth ?? 0, h: e?.offsetHeight ?? 0 }, place = e ? s.cloud(size.w, size.h) : null;
      s.paint(c, place);
      if (e && place) {
        e.style.transform = `translate(${place.x - size.w / 2}px, ${place.y - size.h / 2}px)`;
        e.style.opacity = String(s.grown); e.style.pointerEvents = s.grown > 0.9 ? "auto" : "none";
      }
    };
    frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); setThought(null); setHeld(false); tell.current?.(null); };
  }, [width, height, rain, signal]);
  const point = (e: React.PointerEvent<HTMLCanvasElement>) => { const at = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.cursor = sky.current?.pick(e.clientX - at.left, e.clientY - at.top) ? "help" : ""; };
  const caught = rain.real.reduce((a, b) => a + b, 0), total = caught + rain.missed, tag = thought?.drop?.tag;
  return (
    <div ref={box} className="nets-sky"><canvas ref={canvas} style={{ width, height }} onPointerMove={(e) => { if (e.pointerType === "mouse") point(e); }} onPointerDown={point} role="img" aria-label={`Data points fall through the nets. ${caught} of ${total} real problems are caught by at least one net.`} />
      {/* For the mouse only: the same warnings are reached with the arrows below the chart. */}
      {tag && <button ref={cloud} type="button" tabIndex={-1} aria-hidden="true" className="thought" disabled={!onOpen || tag.id === null} style={{ opacity: 0 }}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") setHeld(true); }} onPointerLeave={() => setHeld(false)} onClick={() => tag.id !== null && onOpen?.(tag.id)}>
        <strong className={thought!.real ? "real" : undefined}>{tag.what}</strong>{tag.when && <small>{tag.when}</small>}<span>{tag.more}</span></button>}
    </div>
  );
}

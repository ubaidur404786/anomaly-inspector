/**
 * The anomaly catcher in three columns: model names, nets with falling data, labels of the anomalies.
 * It is the same for every problem: always five nets, and one that did not run on this recording stays in grey.
 * The size of a ball shows how obvious a problem is: the first net has large holes and only stops large balls.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Rain } from "./rain";
import { GROUND, labelsOf, ROW, spread, type Label } from "./labels";
import { heightOf, Sky } from "./sky";
import { Icon } from "../../ui/Icons";
import { toast } from "../../ui/Toast";

export interface Net { /** the model */ name: string; /** the same in plain words, as the answers call it */ plain?: string; /** why it did not run on this recording */ why?: string }
interface Props {
  rain: Rain; signal: number[]; nets: Net[]; on: boolean[]; /** one sentence about this problem */ say: string;
  /** words for the two kinds of caught balls */ words?: [string, string]; /** the selected anomaly, it always has a label */ picked?: number | null;
  onToggle?: (net: number) => void; /** a click on a label */ onOpen?: (id: number) => void; /** the label under the pointer */ onPoint?: (id: number | null) => void;
  foot: ReactNode; help: string;
}
const KEY = "animation", WIDE = 680, ROOMY = 480;
const wanted = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };

export function Nets({ rain, signal, nets, on, say, words = ["real", "false"], picked = null, onToggle, onOpen, onPoint, foot, help }: Props) {
  const [shown, setShown] = useState(wanted), [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const show = (next: boolean) => { setShown(next); try { localStorage.setItem(KEY, next ? "on" : "off"); } catch { /* not important */ } };
  const body = useRef<HTMLDivElement>(null), [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ width: Math.round(e.contentRect.width), height: Math.round(e.contentRect.height) }));
    watch.observe(body.current!);
    return () => watch.disconnect();
  }, []);
  /** In a narrow place the labels stand below the nets. */
  const wide = shown && size.width >= WIDE;
  // A selection inside the labels must not change them.
  const usual = useMemo(() => labelsOf(rain), [rain]), kept = picked === null || usual.labels.some((l) => l.drop.tag!.id === picked);
  const { labels, more } = useMemo(() => (kept ? usual : labelsOf(rain, picked)), [usual, kept || picked]);
  const ends = useMemo(() => (wide ? spread(labels.map((l) => heightOf(l.net) * size.height), ROW, 30, size.height) : null), [labels, wide, size.height]);
  /** Labels whose ball has landed. The others wait in a weak colour. */
  const [lit, setLit] = useState<string[]>([]), [pointed, setPointed] = useState<string | null>(null);
  const point = (l: Label | undefined) => { setPointed(l?.key ?? null); onPoint?.(l?.drop.tag!.id ?? null); };
  const hot = pointed ?? labels.find((l) => picked !== null && l.drop.tag!.id === picked)?.key ?? null;
  const running = nets.map((n) => !n.why), left = on.filter((v, i) => v && running[i]).length;
  const press = (i: number) => {
    if (nets[i].why) toast(nets[i].why!);
    else if (!onToggle) toast("Switching checks on and off is not possible in this view.");
    else if (on[i] && left === 1) toast(`${nets[i].name} is the only check that is on here, so it stays on.`);
    else onToggle(i);
  };
  const list = labels.length > 0 && (
    <ul className="net-labels" aria-label="Anomalies in the nets">{labels.map((l, i) => {
      const { id, what, when, more: note } = l.drop.tag!, look = l.net === GROUND ? "missed" : l.drop.real ? "real" : "wrong";
      const state = id === null ? note : look === "wrong" && what !== "False alarm" ? note : "";
      return (
        <li key={l.key} style={ends ? { top: ends[i], height: ROW } : undefined}>
          <button type="button" className={`${look}${l.key === hot ? " hot" : ""}${shown && !lit.includes(l.key) ? " waiting" : ""}`} disabled={!onOpen || id === null} title={`${what}. ${note}`} onClick={() => onOpen?.(id!)}
            onPointerEnter={() => point(l)} onPointerLeave={() => point(undefined)} onFocus={() => point(l)} onBlur={() => point(undefined)}>
            <strong>{l.many > 1 && `${l.many} × `}{what}</strong><small>{[state, when, !ends && l.net < GROUND && nets[l.net].name].filter(Boolean).join(" · ")}</small></button></li>);
    })}</ul>);
  return (
    <section className="nets" data-tour="nets" aria-label="Anomaly catcher">
      <header><h2>Anomaly catcher</h2><div>
        {shown && <button type="button" className="round" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause the animation" : "Play the animation"}><Icon name={playing ? "pause" : "play"} size={16} /></button>}
        <button type="button" className="ghost" onClick={() => show(!shown)}>{shown ? "Hide animation" : "Show animation"}</button></div></header>
      <p className="nets-say">{say}</p>
      <div ref={body} className={`nets-body${shown ? "" : " still"}${shown && size.width >= ROOMY ? " roomy" : ""}${wide ? " wide" : ""}`}>
        {shown && size.width > 0 && <Picture {...{ rain, signal, on, running, playing, labels, ends, hot, onOpen }} onPoint={point} onLand={setLit} />}
        {nets.map((net, i) => (
          <div key={i} className={`net-word${net.why ? " unused" : on[i] ? "" : " off"}`} style={shown ? { top: `${heightOf(i) * 100}%` } : undefined}>
            <label data-tour={i === 0 ? "nets-toggle" : undefined}><input type="checkbox" checked={!net.why && on[i]} aria-disabled={!!net.why} onChange={() => press(i)} /><strong>{net.name}</strong></label>
            {net.why ? <span>not used here</span> : <>{net.plain && <span className="net-plain">{net.plain}</span>}<span><b className="dot red" />{rain.real[i]} {words[0]} <b className="dot" />{rain.wrong[i]} {words[1]}</span></>}
          </div>))}
        {shown && <span className="net-calm">Normal data</span>}
        {wide && list}
      </div>
      {!wide && list}
      <div className="nets-foot">{foot}{more > 0 && <small>{more} more without a label here.</small>}</div>
      <details><summary>What do the balls mean?</summary>
        <p>Small grey balls are normal data and fall through. A red ball in a net is a real problem. A large ball is an obvious problem, a small one is hard to see. A grey ball in a net is a false alarm. A red ball on the green line at the bottom was missed. Click a label to open that anomaly.</p>
        <p>{help}</p></details>
    </section>
  );
}

interface Scene { rain: Rain; signal: number[]; on: boolean[]; running: boolean[]; playing: boolean; labels: Label[]; ends: number[] | null; hot: string | null; onOpen?: (id: number) => void; onPoint: (l: Label | undefined) => void; onLand: (keys: string[]) => void }
function Picture({ rain, signal, on, running, playing, labels, ends, hot, onOpen, onPoint, onLand }: Scene) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ width: Math.round(e.contentRect.width), height: Math.round(e.contentRect.height) }));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const sky = useRef<Sky | null>(null), run = useRef(playing), mark = useRef(hot), landed = useRef(new Set<string>()), over = useRef<Label | undefined>(undefined);
  run.current = playing; mark.current = hot;
  useEffect(() => {
    const c = canvas.current?.getContext("2d");
    if (!c || !width) return;
    const sharp = Math.min(2, devicePixelRatio || 1);
    canvas.current!.width = width * sharp; canvas.current!.height = height * sharp;
    c.setTransform(sharp, 0, 0, sharp, 0, 0);
    // A ball that already lies in its net stays there when another one is added.
    landed.current = new Set(labels.filter((l) => landed.current.has(l.key)).map((l) => l.key));
    const s = new Sky(width, height, rain, running, on, signal, labels, landed.current, ends);
    sky.current = s;
    let frame = 0, last = 0, seen = true, told = -1;
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    watch.observe(canvas.current!);
    const loop = (at: number) => {
      const dt = Math.min(0.04, (at - last) / 1000);
      last = at; frame = requestAnimationFrame(loop);
      if (!run.current) s.finish(); else if (seen) s.step(dt);
      if (landed.current.size !== told) { told = landed.current.size; onLand([...landed.current]); }
      s.hot = mark.current;
      if (seen) s.paint(c);
    };
    frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); };
  }, [width, height, rain, signal, labels, ends]);
  const find = (e: React.MouseEvent<HTMLCanvasElement>) => { const at = e.currentTarget.getBoundingClientRect(); return sky.current?.pick(e.clientX - at.left, e.clientY - at.top); };
  const move = (l: Label | undefined) => { if (l === over.current) return; over.current = l; onPoint(l); };
  const caught = rain.real.reduce((a, b) => a + b, 0), total = caught + rain.missed;
  return (
    <div ref={box} className="nets-sky"><canvas ref={canvas} style={{ width, height }} role="img" aria-label={`Data points fall through the nets. ${caught} of ${total} real problems are caught by at least one net.`}
      onPointerMove={(e) => { const l = find(e); e.currentTarget.style.cursor = l ? "pointer" : ""; move(l); }} onPointerLeave={() => move(undefined)}
      onClick={(e) => { const id = find(e)?.drop.tag!.id; if (id != null) onOpen?.(id); }} /></div>
  );
}

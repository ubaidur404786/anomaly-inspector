/**
 * The falling data. Points leave the signal and fall through one net for each check.
 * The size of a ball shows how obvious a problem is: the first net has large holes and only stops large balls.
 */
import { useEffect, useRef, useState } from "react";
import { CHECKS, type Check } from "../lib/data";
import type { Drop, Rain } from "../lib/rain";
import { CHECK_WORDS } from "../lib/words";
import { Icon } from "./Icons";

const HOLES = [21, 15.5, 11.5, 8.5, 6];
const RED = "#ff6262", GREY = "#a9b8c6";
interface Ball { x: number; y: number; speed: number; r: number; net: number; real: boolean; rest: number; slot: number; from: number; fade: number }

const top = (i: number, n: number) => (n === 1 ? 0.5 : 0.27 + (i * 0.6) / (n - 1));

class Sky {
  balls: Ball[] = []; time = 0; nextGrey = 0; nextDrop = 0.4; turn = 0;
  slots: number[] = HOLES.map(() => 0);
  constructor(public width: number, public height: number, public rain: Rain, public on: boolean[], public signal: number[]) {}
  get n() { return this.on.length; }
  get cx() { return this.width / 2; }
  get rx() { return Math.min(this.width * 0.47, 118); }
  hole(k: number) { return this.n === 1 ? 9 : HOLES[k]; }
  /** Height of the net under x. The middle hangs lower. */
  floor(k: number, x: number, v = 0) {
    const u = (x - this.cx) / this.rx;
    return top(k, this.n) * this.height + Math.sin(this.time * 0.9 + k * 1.3) * 3 + 15 * Math.max(0, 1 - u * u - v * v) + v * this.rx * 0.24;
  }
  pen(x: number) {
    const n = this.signal.length, at = (((x / this.width) * 90 + this.time * 7) % n + n) % n, a = Math.floor(at), mix = at - a;
    return 40 - (this.signal[a] * (1 - mix) + this.signal[(a + 1) % n] * mix) * 28;
  }
  add(drop?: Drop) {
    const x = this.cx + (Math.random() * 2 - 1) * this.rx * 0.8, net = drop?.net ?? -1;
    const r = net >= 0 ? (this.hole(net) * 1.16) / 2 : drop ? 2.9 : 2.1;
    this.balls.push({ x, y: this.pen(x), speed: 20, r, net, real: !!drop?.real, rest: -1, slot: 0, from: x, fade: 1 });
  }
  step(dt: number) {
    this.time += dt;
    if ((this.nextGrey -= dt) < 0) { this.nextGrey = 0.05; this.add(); }
    if ((this.nextDrop -= dt) < 0 && this.rain.drops.length) { this.nextDrop = 0.62; this.add(this.rain.drops[this.turn++ % this.rain.drops.length]); }
    for (const b of this.balls) {
      if (b.rest >= 0) {
        b.rest += dt;
        if (b.fade < 1) b.fade -= dt * 1.6;
        const s = b.slot, side = s % 2 ? (s + 1) / 2 : -s / 2, target = this.cx + side * b.r * 2.1, go = 1 - Math.exp(-3 * b.rest);
        b.x = b.from + (target - b.from) * go;
        b.y = this.floor(b.net, b.x) - b.r - Math.abs(Math.sin(b.rest * 9)) * 11 * Math.exp(-4.5 * b.rest);
        continue;
      }
      b.speed = Math.min(170, b.speed + 260 * dt);
      b.y += b.speed * dt;
      if (b.net >= 0 && b.y >= this.floor(b.net, b.x) - b.r) {
        const room = Math.max(3, Math.floor((this.rx * 1.25) / (b.r * 2.1)));
        if (this.slots[b.net] >= room) { this.slots[b.net] = 0; for (const o of this.balls) if (o.rest >= 0 && o.net === b.net && o.fade === 1) o.fade = 0.99; }
        b.slot = this.slots[b.net]++; b.rest = 0; b.from = b.x;
      }
    }
    this.balls = this.balls.filter((b) => b.y < this.height + 8 && b.fade > 0);
  }
  paint(c: CanvasRenderingContext2D) {
    c.clearRect(0, 0, this.width, this.height);
    c.lineJoin = "round";
    c.beginPath();
    for (let x = 0; x <= this.width; x += 2) c.lineTo(x, this.pen(x));
    c.strokeStyle = "#8db4ff"; c.lineWidth = 2; c.stroke();
    const dot = (b: Ball) => {
      c.globalAlpha = Math.max(0, b.fade) * (b.y > this.height - 16 ? Math.max(0, (this.height - b.y) / 16) : 1);
      c.fillStyle = b.real ? RED : GREY;
      c.beginPath(); c.arc(b.x, b.y, b.r, 0, 7); c.fill();
      if (b.r > 3.5) { c.fillStyle = "rgba(255,255,255,.4)"; c.beginPath(); c.arc(b.x - b.r * 0.3, b.y - b.r * 0.35, b.r * 0.26, 0, 7); c.fill(); }
      c.globalAlpha = 1;
    };
    for (let k = 0; k < this.n; k++) this.net(c, k);
    for (const b of this.balls) if (b.rest < 0) dot(b);
    for (const b of this.balls) if (b.rest >= 0) dot(b);
    for (let k = 0; k < this.n; k++) this.rim(c, k, 0, Math.PI);
  }
  net(c: CanvasRenderingContext2D, k: number) {
    const { rx, cx } = this, gap = this.hole(k) / rx, on = this.on[k];
    c.strokeStyle = on ? "rgba(205,222,238,.5)" : "rgba(205,222,238,.13)"; c.lineWidth = 0.9;
    c.beginPath();
    for (let a = -Math.floor(1 / gap) * gap; a < 1; a += gap) {
      const end = Math.sqrt(Math.max(0, 1 - a * a));
      for (let s = 0; s <= 10; s++) { const v = -end + (2 * end * s) / 10, x = cx + a * rx; s ? c.lineTo(x, this.floor(k, x, v)) : c.moveTo(x, this.floor(k, x, v)); }
      for (let s = 0; s <= 10; s++) { const x = cx + (-end + (2 * end * s) / 10) * rx; s ? c.lineTo(x, this.floor(k, x, a)) : c.moveTo(x, this.floor(k, x, a)); }
    }
    c.stroke();
    this.rim(c, k, Math.PI, 2 * Math.PI);
  }
  rim(c: CanvasRenderingContext2D, k: number, a: number, b: number) {
    c.beginPath();
    for (let s = 0; s <= 24; s++) { const t = a + ((b - a) * s) / 24, x = this.cx + Math.cos(t) * this.rx; c.lineTo(x, this.floor(k, x, Math.sin(t))); }
    c.strokeStyle = this.on[k] ? "#f2f6fa" : "rgba(242,246,250,.25)"; c.lineWidth = 2.4; c.stroke();
  }
}

export function Nets({ rain, signal, enabled, need, onToggle }: { need: number; rain: Rain; signal: number[]; enabled: Check[]; onToggle?: (c: Check) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ width: Math.round(e.contentRect.width), height: Math.round(e.contentRect.height) }));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const run = useRef(playing);
  run.current = playing;
  const single = rain.real.length === 1, on = single ? [true] : CHECKS.map((c) => enabled.includes(c));
  useEffect(() => {
    const c = canvas.current?.getContext("2d");
    if (!c || !width) return;
    const sharp = Math.min(2, devicePixelRatio || 1);
    canvas.current!.width = width * sharp; canvas.current!.height = height * sharp;
    c.setTransform(sharp, 0, 0, sharp, 0, 0);
    const sky = new Sky(width, height, rain, on, signal);
    for (let i = 0; i < 260; i++) sky.step(1 / 30); // start with some balls already caught
    sky.paint(c);
    let frame = 0, last = 0, seen = true;
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    watch.observe(canvas.current!);
    const loop = (now: number) => {
      if (run.current && seen) { sky.step(Math.min(0.04, (now - last) / 1000)); sky.paint(c); }
      last = now; frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); };
  }, [width, height, rain, signal]);
  const caught = rain.real.reduce((a, b) => a + b, 0), total = caught + rain.missed;
  return (
    <section className="nets" data-tour="nets" aria-label="The nets that catch problems">
      <header><h2>{single ? "One trained net" : "Five nets, finer each time"}</h2>
        <button type="button" className="round" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause the animation" : "Play the animation"}><Icon name={playing ? "pause" : "play"} size={16} /></button></header>
      <div className="nets-body">
        <div ref={box} className="nets-sky"><canvas ref={canvas} style={{ width, height }} role="img" aria-label={`Data points fall through the nets. ${caught} of ${total} real problems are caught by at least one net.`} /></div>
        {on.map((active, i) => {
          const c = CHECKS[i];
          return (
            <div key={c} className={`net-word${active ? "" : " off"}`} style={{ top: `${top(i, on.length) * 100}%` }}>
              {single ? <strong>SEA-Net</strong> : <label data-tour={i === 0 ? "nets-toggle" : undefined}><input type="checkbox" checked={active} disabled={active && enabled.length === 1} onChange={() => onToggle?.(c)} /><strong>{CHECK_WORDS[c].name}</strong></label>}
              <span><b className="dot red" />{rain.real[i]} real <b className="dot" />{rain.wrong[i]} false</span>
            </div>);
        })}
      </div>
      <p className="nets-foot"><b className="dot red" />{rain.missed === 0 ? "No real problem fell through" : `${rain.missed} real ${rain.missed === 1 ? "problem" : "problems"} fell through every net`}{!single && need > 1 && <small>Here one net is enough. An alert needs {need} checks to agree, so “Caught” can be lower.</small>}</p>
      <details><summary>What do the balls mean?</summary>
        <p>Small grey balls are normal data. Red balls are real problems. A large ball is an obvious problem, a small one is hard to see. A grey ball in a net is a false alarm.</p>
        <p>{single ? "This network learned from yes/no labels of other people." : "Each problem counts for the first net that catches it."}</p></details>
    </section>
  );
}

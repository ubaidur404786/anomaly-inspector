/** The moving picture of the anomaly catcher: falling data, five nets, and a thin line from each caught ball to its label. It draws only what `Rain` says. */
import type { Drop, Rain } from "./rain";
import { GROUND, type Label } from "./labels";

const HOLES = [21, 15.5, 11.5, 8.5, 6], NETS = GROUND;
const RED = "#ff6262", GREY = "#a9b8c6", GROW = 0.5;
interface Ball { x: number; y: number; speed: number; r: number; /** where it stops: a net, NETS for the ground, -1 for nowhere */ net: number; real: boolean; /** seconds since it stopped, or -1 */ rest: number; slot: number; fade: number; label?: Label }

/** Height of a net, as a share of the picture. */
export const heightOf = (net: number) => (net === NETS ? 0.95 : 0.24 + (net * 0.58) / (NETS - 1));

interface Wave { net: number; x: number; age: number; power: number }

export class Sky {
  balls: Ball[] = []; waves: Wave[] = []; time = 0; nextGrey = 0; nextDrop = 0.3; turn = 0;
  slots = Array<number>(NETS + 1).fill(0);
  /** anomalies with a label fall first and stay; all others fall again and again */
  waiting: Label[]; loose: Drop[];
  /** the label that is selected or pointed at */
  hot: string | null = null;
  constructor(public width: number, public height: number, public rain: Rain, /** false: this net did not run here */ public used: boolean[], public on: boolean[], public signal: number[],
    public labels: Label[], /** labels whose ball already lies in its net */ public landed: Set<string>, /** where each label stands at the right edge, or nothing if the labels are below */ public ends: number[] | null) {
    const labelled = new Set(labels.map((l) => l.drop));
    this.loose = rain.drops.filter((d) => !labelled.has(d));
    this.waiting = labels.filter((l) => !landed.has(l.key));
    for (const l of labels) if (landed.has(l.key)) this.lay(l);
  }
  get cx() { return this.width / 2; }
  get rx() { return Math.min(this.width * 0.47, 165); }
  get ground() { return this.height - 22; }

  /** Height of the net under x. The middle hangs lower, and a ball that lands shakes it. */
  floor(k: number, x: number, v = 0) {
    if (k === NETS) return this.ground - this.tide(x);
    const u = (x - this.cx) / this.rx;
    let y = heightOf(k) * this.height + Math.sin(this.time * 0.9 + k * 1.3) * 2.5 + 15 * Math.max(0, 1 - u * u - v * v) + v * this.rx * 0.22;
    for (const w of this.waves) if (w.net === k) {
      const far = Math.abs(x - w.x) / 34;
      y += w.power * Math.exp(-3.2 * w.age - far * far * 0.6) * Math.cos(15 * w.age - far * 1.6);
    }
    return y;
  }
  wave(x: number, speed: number) {
    const n = this.signal.length, at = (((x / this.width) * 90 + this.time * speed) % n + n) % n, a = Math.floor(at), mix = at - a;
    return this.signal[a] * (1 - mix) + this.signal[(a + 1) % n] * mix;
  }
  pen(x: number) { return 38 - this.wave(x, 7) * 28; }
  tide(x: number) { return this.wave(x, 4) * 7; }

  add(drop?: Drop, label?: Label) {
    const x = this.cx + (Math.random() * 2 - 1) * this.rx * 0.8, net = drop ? (drop.net >= 0 ? drop.net : drop.real ? NETS : -1) : -1;
    const r = net >= 0 && net < NETS ? Math.max(4.2, (HOLES[net] * 1.16) / 2) : drop ? 4.2 : 2;
    const ball: Ball = { x, y: this.pen(x), speed: 20, r, net, real: !!drop?.real, rest: -1, slot: 0, fade: 1, label };
    this.balls.push(ball);
    return ball;
  }
  /** A ball that is already in its net, without the fall. */
  lay(label: Label) { const b = this.add(label.drop, label); b.x = this.aim(b); b.rest = 9; b.y = this.floor(b.net, b.x) - b.r; this.landed.add(label.key); }
  /** While the picture stands still, no anomaly may hang in the air. */
  finish() {
    if (!this.waiting.length && !this.balls.some((b) => b.label && b.rest < 0)) return;
    this.balls = this.balls.filter((b) => !b.label || b.rest >= 0);
    for (const l of this.labels) if (!this.balls.some((b) => b.label === l)) this.lay(l);
    this.waiting = [];
  }
  /** Balls with a label lie side by side in the order of time, the others left and right of them. */
  aim(b: Ball) {
    const row = this.labels.filter((l) => l.net === b.net), gap = Math.min(30, (this.rx * 1.5) / Math.max(1, row.length));
    if (b.label) return this.cx + (row.indexOf(b.label) - (row.length - 1) / 2) * gap;
    const side = b.slot % 2 ? 1 : -1;
    return this.cx + side * Math.min(this.rx * 0.88, (row.length * gap) / 2 + (Math.floor(b.slot / 2) + 0.5) * b.r * 2.1);
  }
  land(b: Ball) {
    b.rest = 0;
    this.waves.push({ net: b.net, x: b.x, age: 0, power: 3 + b.r * 0.9 });
    if (b.label) { this.landed.add(b.label.key); return; }
    const taken = this.labels.filter((l) => l.net === b.net).length * 15, room = Math.max(2, 2 * Math.floor((this.rx * 0.75 - taken) / (b.r * 2.1)));
    if (this.slots[b.net] >= room) {
      this.slots[b.net] = 0;
      for (const o of this.balls) if (o !== b && o.rest >= 0 && o.net === b.net && !o.label && o.fade === 1) o.fade = 0.99;
    }
    b.slot = this.slots[b.net]++;
  }
  /** The label of the ball under the pointer. */
  pick(x: number, y: number) {
    const far = (b: Ball) => Math.hypot(b.x - x, b.y - y);
    return this.balls.filter((b) => b.label && b.rest >= 0 && far(b) < b.r + 8).sort((a, b) => far(a) - far(b))[0]?.label;
  }
  step(dt: number) {
    this.time += dt;
    if ((this.nextGrey -= dt) < 0) { this.nextGrey = 0.045; this.add(); }
    if ((this.nextDrop -= dt) < 0) {
      const next = this.waiting.shift();
      this.nextDrop = next ? 0.45 : 0.8;
      if (next) this.add(next.drop, next);
      else if (this.loose.length) this.add(this.loose[this.turn++ % this.loose.length]);
    }
    for (const w of this.waves) w.age += dt;
    this.waves = this.waves.filter((w) => w.age < 1.6);
    for (const b of this.balls) {
      if (b.rest >= 0) {
        b.rest += dt;
        if (b.fade < 1) b.fade -= dt * 1.6;
        b.x += (this.aim(b) - b.x) * Math.min(1, 3 * dt);
        b.y = this.floor(b.net, b.x) - b.r - Math.abs(Math.sin(b.rest * 9)) * 13 * Math.exp(-4.2 * b.rest);
        continue;
      }
      b.speed = Math.min(180, b.speed + 260 * dt);
      b.y += b.speed * dt;
      if (b.net >= 0 && b.y >= this.floor(b.net, b.x) - b.r) this.land(b);
    }
    this.balls = this.balls.filter((b) => (b.rest >= 0 || b.y < this.ground - this.tide(b.x)) && b.fade > 0);
  }

  paint(c: CanvasRenderingContext2D) {
    c.clearRect(0, 0, this.width, this.height);
    c.lineJoin = "round"; c.lineCap = "round";
    const line = (y: (x: number) => number, color: string, width: number) => { c.beginPath(); for (let x = 0; x <= this.width; x += 2) c.lineTo(x, y(x)); c.strokeStyle = color; c.lineWidth = width; c.stroke(); };
    line((x) => this.pen(x), "rgba(141,180,255,.22)", 7);
    line((x) => this.pen(x), "#8db4ff", 2);
    for (let k = 0; k < NETS; k++) this.net(c, k);
    for (const b of this.balls) if (b.rest < 0) { this.trail(c, b); this.ball(c, b); }
    line((x) => this.ground - this.tide(x) + 1, "#7fcfa8", 2);
    for (const b of this.balls) if (b.rest >= 0) this.ball(c, b);
    for (let k = 0; k < NETS; k++) this.rim(c, k, 0, Math.PI);
    for (const b of this.balls) if (b.label && b.rest >= 0) this.join(c, b);
  }
  ball(c: CanvasRenderingContext2D, b: Ball) {
    c.globalAlpha = Math.max(0, b.fade);
    if (b.real && b.rest >= 0) { c.fillStyle = "rgba(255,98,98,.16)"; c.beginPath(); c.arc(b.x, b.y, b.r * 1.75 + Math.sin(this.time * 3 + b.slot) * 0.8, 0, 7); c.fill(); }
    c.fillStyle = b.real ? RED : GREY;
    c.beginPath(); c.arc(b.x, b.y, b.r, 0, 7); c.fill();
    if (b.r > 3.2) { c.fillStyle = "rgba(255,255,255,.45)"; c.beginPath(); c.arc(b.x - b.r * 0.3, b.y - b.r * 0.35, b.r * 0.26, 0, 7); c.fill(); }
    c.globalAlpha = 1;
  }
  trail(c: CanvasRenderingContext2D, b: Ball) {
    const long = b.speed * (b.r > 3 ? 0.22 : 0.09), fade = c.createLinearGradient(0, b.y - long, 0, b.y);
    fade.addColorStop(0, "rgba(169,184,198,0)"); fade.addColorStop(1, b.real ? "rgba(255,98,98,.55)" : "rgba(169,184,198,.4)");
    c.strokeStyle = fade; c.lineWidth = b.r * 1.3; c.beginPath(); c.moveTo(b.x, b.y - long); c.lineTo(b.x, b.y); c.stroke();
  }
  /** A thin line to the label on the right, and a ring when it is selected. */
  join(c: CanvasRenderingContext2D, b: Ball) {
    const hot = b.label!.key === this.hot, end = this.ends?.[this.labels.indexOf(b.label!)];
    c.save();
    if (hot) { c.strokeStyle = "#ffe14a"; c.lineWidth = 2; c.beginPath(); c.arc(b.x, b.y, b.r + 4, 0, 7); c.stroke(); }
    if (end !== undefined) {
      const top = b.y - b.r - 1, long = Math.hypot(this.width - b.x, end - top) * 1.4;
      if (b.rest < GROW) c.setLineDash([(long * b.rest) / GROW, long]);
      c.strokeStyle = hot ? "#ffe14a" : b.real ? "rgba(255,130,130,.6)" : "rgba(169,184,198,.55)"; c.lineWidth = hot ? 2 : 1.1;
      c.beginPath(); c.moveTo(b.x, top); c.bezierCurveTo(b.x + 8, top - 26, this.width - 70, end, this.width, end); c.stroke();
    }
    c.restore();
  }
  net(c: CanvasRenderingContext2D, k: number) {
    const { rx, cx } = this, gap = HOLES[k] / rx;
    if (this.used[k]) {
      c.strokeStyle = this.on[k] ? "rgba(205,222,238,.5)" : "rgba(205,222,238,.13)"; c.lineWidth = 0.9;
      c.beginPath();
      for (let a = -Math.floor(1 / gap) * gap; a < 1; a += gap) {
        const end = Math.sqrt(Math.max(0, 1 - a * a));
        for (let s = 0; s <= 10; s++) { const v = -end + (2 * end * s) / 10, x = cx + a * rx; s ? c.lineTo(x, this.floor(k, x, v)) : c.moveTo(x, this.floor(k, x, v)); }
        for (let s = 0; s <= 10; s++) { const x = cx + (-end + (2 * end * s) / 10) * rx; s ? c.lineTo(x, this.floor(k, x, a)) : c.moveTo(x, this.floor(k, x, a)); }
      }
      c.stroke();
    }
    this.rim(c, k, Math.PI, 2 * Math.PI);
    // The net hangs on the name to its left.
    const x = this.cx - this.rx;
    if (x > 3) { c.strokeStyle = this.used[k] && this.on[k] ? "rgba(242,246,250,.45)" : "rgba(242,246,250,.18)"; c.lineWidth = 1; c.beginPath(); c.moveTo(0, heightOf(k) * this.height); c.lineTo(x, this.floor(k, x)); c.stroke(); }
  }
  rim(c: CanvasRenderingContext2D, k: number, a: number, b: number) {
    c.beginPath();
    for (let s = 0; s <= 24; s++) { const t = a + ((b - a) * s) / 24, x = this.cx + Math.cos(t) * this.rx; c.lineTo(x, this.floor(k, x, Math.sin(t))); }
    c.strokeStyle = !this.used[k] ? "rgba(242,246,250,.2)" : this.on[k] ? "#f2f6fa" : "rgba(242,246,250,.3)";
    c.lineWidth = this.used[k] ? 2.4 : 1.2; c.setLineDash(this.used[k] ? [] : [3, 6]); c.stroke(); c.setLineDash([]);
  }
}

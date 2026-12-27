/** The moving picture of the anomaly catcher: falling data, five nets, and one thinking cloud. It draws only what `Rain` says. */
import type { Drop, Rain } from "./rain";

const HOLES = [21, 15.5, 11.5, 8.5, 6], NETS = HOLES.length;
const RED = "#ff6262", GREY = "#a9b8c6";
export interface Ball { x: number; y: number; speed: number; r: number; /** where it stops: a net, NETS for the ground, -1 for nowhere */ net: number; real: boolean; /** seconds since it stopped, or -1 */ rest: number; slot: number; fade: number; drop?: Drop }
/** One thought stays long enough to be read and clicked. It comes and goes softly (seconds). */
const READ = 6.5, COME = 0.45, GO = 0.35, PAUSE = 0.15;

/** Height of a net, as a share of the picture. */
export const heightOf = (net: number) => 0.24 + (net * 0.58) / (NETS - 1);

interface Wave { net: number; x: number; age: number; power: number }
interface Cloud { x: number; y: number; w: number; h: number }

export class Sky {
  balls: Ball[] = []; waves: Wave[] = []; time = 0; nextGrey = 0; nextDrop = 0.4; turn = 0;
  slots = Array<number>(NETS + 1).fill(0);
  /** the ball we think about now. There is never more than one. */
  thought: Ball | null = null; age = 0; calm = 0;
  /** how often each problem had its turn, so that every one gets a label */
  said = new Map<Drop, number>(); spot: { x: number; y: number } | null = null;
  constructor(public width: number, public height: number, public rain: Rain, /** false: this net did not run here */ public used: boolean[], public on: boolean[], public signal: number[]) {}
  get cx() { return this.width / 2; }
  get rx() { return Math.min(this.width * 0.47, 130); }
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

  add(drop?: Drop) {
    const x = this.cx + (Math.random() * 2 - 1) * this.rx * 0.8, net = drop ? (drop.net >= 0 ? drop.net : drop.real ? NETS : -1) : -1;
    const r = net >= 0 && net < NETS ? (HOLES[net] * 1.16) / 2 : drop ? 3.4 : 2;
    this.balls.push({ x, y: this.pen(x), speed: 20, r, net, real: !!drop?.real, rest: -1, slot: 0, fade: 1, drop });
  }
  land(b: Ball) {
    const room = b.net === NETS ? 7 : Math.max(3, Math.floor((this.rx * 1.25) / (b.r * 2.1)));
    if (this.slots[b.net] >= room) {
      this.slots[b.net] = 0;
      // The ball we think about stays, all others make room.
      for (const o of this.balls) if (o.rest >= 0 && o.net === b.net && o.fade === 1) { if (o === this.thought) o.slot = this.slots[b.net]++; else o.fade = 0.99; }
    }
    b.slot = this.slots[b.net]++; b.rest = 0;
    this.waves.push({ net: b.net, x: b.x, age: 0, power: 3 + b.r * 0.9 });
  }
  think(dt: number) {
    if (this.thought) {
      this.age += dt;
      if (this.age < READ) return;
      this.thought = null; this.calm = 0;
    }
    if ((this.calm += dt) < PAUSE) return;
    const ready = this.balls.filter((b) => b.rest > 0.5 && b.fade === 1 && b.drop?.tag);
    if (!ready.length) return;
    const turns = (b: Ball) => this.said.get(b.drop!) ?? 0;
    this.about(ready.reduce((a, b) => (turns(b) < turns(a) ? b : a)));
  }
  about(b: Ball) {
    this.thought = b; this.age = 0; this.spot = null;
    this.said.set(b.drop!, (this.said.get(b.drop!) ?? 0) + 1);
  }
  /** The reader points at a ball: its label comes at once. */
  pick(x: number, y: number) {
    const near = this.balls.filter((b) => b.drop?.tag && b.rest >= 0 && b.fade === 1 && Math.hypot(b.x - x, b.y - y) < b.r + 7);
    const found = near.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    if (found && found !== this.thought) this.about(found);
    return !!found;
  }
  /** While the picture stands still, a new label still comes in softly. */
  settle(dt: number) { if (this.thought && this.age < COME) this.age = Math.min(COME, this.age + dt); }
  step(dt: number) {
    this.time += dt;
    if ((this.nextGrey -= dt) < 0) { this.nextGrey = 0.045; this.add(); }
    if ((this.nextDrop -= dt) < 0 && this.rain.drops.length) { this.nextDrop = this.rain.drops.length < 12 ? 1.5 : 0.7; this.add(this.rain.drops[this.turn++ % this.rain.drops.length]); }
    for (const w of this.waves) w.age += dt;
    this.waves = this.waves.filter((w) => w.age < 1.6);
    for (const b of this.balls) {
      if (b.rest >= 0) {
        b.rest += dt;
        if (b.fade < 1) b.fade -= dt * 1.6;
        const side = b.slot % 2 ? (b.slot + 1) / 2 : -b.slot / 2, gap = b.net === NETS ? 26 : b.r * 2.1;
        b.x += (this.cx + side * gap - b.x) * Math.min(1, 3 * dt);
        b.y = this.floor(b.net, b.x) - b.r - Math.abs(Math.sin(b.rest * 9)) * 13 * Math.exp(-4.2 * b.rest);
        continue;
      }
      b.speed = Math.min(180, b.speed + 260 * dt);
      b.y += b.speed * dt;
      if (b.net >= 0 && b.y >= this.floor(b.net, b.x) - b.r) this.land(b);
    }
    this.balls = this.balls.filter((b) => (b.rest >= 0 || b.y < this.ground - this.tide(b.x)) && b.fade > 0);
    if (this.thought && !this.balls.includes(this.thought)) this.thought = null;
    this.think(dt);
  }

  /** From 0 to 1: how clearly the label is seen. */
  get grown() { const t = Math.min(1, this.age / COME, (READ - this.age) / GO), u = Math.max(0, t); return this.thought ? u * u * (3 - 2 * u) : 0; }
  /** The place of the cloud for a text of this size. Always inside the picture. It follows the ball slowly, so it never shakes. */
  cloud(w: number, h: number): Cloud | null {
    const b = this.thought;
    if (!b) return null;
    const away = 34, above = b.y - b.r - away - h > 14;
    const x = Math.min(this.width - w / 2 - 16, Math.max(w / 2 + 16, b.x + (b.x < this.cx ? 26 : -26))), y = above ? b.y - b.r - away - h / 2 : b.y + b.r + away + h / 2;
    const s = this.spot && Math.abs(this.spot.y - y) < 60 ? this.spot : { x, y };
    this.spot = { x: s.x + (x - s.x) * 0.06, y: s.y + (y - s.y) * 0.06 };
    return { ...this.spot, w, h };
  }

  paint(c: CanvasRenderingContext2D, place: Cloud | null) {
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
    this.drawThought(c, place);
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
  /** The thinking cloud: a thin ring around the ball, two bubbles, and one soft shape. The words are real text above it. */
  drawThought(c: CanvasRenderingContext2D, place: Cloud | null) {
    const b = this.thought;
    if (!b || !place) return;
    const { x, y, w, h } = place, up = y < b.y ? -1 : 1, start = b.y + up * (b.r + 9), edge = y - (up * h) / 2 - up * 8;
    c.save();
    c.globalAlpha = this.grown;
    c.strokeStyle = "rgba(255,225,74,.85)"; c.lineWidth = 1.5; c.beginPath(); c.arc(b.x, b.y, b.r + 4, 0, 7); c.stroke();
    c.fillStyle = "#f7fafc"; c.shadowColor = "rgba(4,14,26,.35)"; c.shadowBlur = 14; c.shadowOffsetY = 3;
    for (const [t, r] of [[0.12, 2.4], [0.62, 4.2]]) { c.beginPath(); c.arc(b.x + (x - b.x) * t * 0.55, start + (edge - start) * t, r, 0, 7); c.fill(); }
    // One path, so the shadow lies around the whole cloud. The bows are wide and low.
    const left = x - w / 2 - 9, top = y - h / 2 - 5, wide = w + 18, high = h + 10;
    c.beginPath(); c.roundRect(left, top, wide, high, Math.min(24, high / 2));
    for (const [px, py, rx, ry] of [[0.3, 0, 0.21, 9], [0.64, 0, 0.25, 12], [0.36, 1, 0.24, 8], [0.72, 1, 0.18, 6]]) {
      const cx = left + wide * px, cy = top + high * py + (py ? -3 : 3);
      c.moveTo(cx + wide * rx, cy); c.ellipse(cx, cy, wide * rx, ry, 0, 0, 7);
    }
    c.fill();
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
  }
  rim(c: CanvasRenderingContext2D, k: number, a: number, b: number) {
    c.beginPath();
    for (let s = 0; s <= 24; s++) { const t = a + ((b - a) * s) / 24, x = this.cx + Math.cos(t) * this.rx; c.lineTo(x, this.floor(k, x, Math.sin(t))); }
    c.strokeStyle = !this.used[k] ? "rgba(242,246,250,.2)" : this.on[k] ? "#f2f6fa" : "rgba(242,246,250,.3)";
    c.lineWidth = this.used[k] ? 2.4 : 1.2; c.setLineDash(this.used[k] ? [] : [3, 6]); c.stroke(); c.setLineDash([]);
  }
}

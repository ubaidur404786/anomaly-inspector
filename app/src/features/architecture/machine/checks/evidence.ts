/** The small picture that each check makes of one beat or one moment. */
import { HOT, INK, PAPER, PEN, SOFT, box, css, word } from "../paint";
import { SHOWN, closestOf, drawnOf, sameScale, shapeOf, treesOf, type Subject } from "./think";

type Paint = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, /** 0 to 1 */ done: number) => void;
const GREY = "#7d8f9e";
export function range(...lines: ArrayLike<number>[]): [number, number] { let a = Infinity, b = -Infinity; for (const l of lines) for (let i = 0; i < l.length; i++) if (Number.isFinite(l[i])) { a = Math.min(a, l[i]); b = Math.max(b, l[i]); } return a < b ? [a, b] : [a - 1, a + 1]; }
/** A line over the width of a box, drawn from left to right. */
export function line(g: CanvasRenderingContext2D, v: ArrayLike<number>, [low, high]: [number, number], x: number, y: number, w: number, h: number, colour: string, wide = 1.5, done = 1, dash: number[] = []) {
  const n = v.length; let pen = false; g.beginPath();
  for (let i = 0; i < n * done; i++) { if (!Number.isFinite(v[i])) { pen = false; continue; } const px = x + ((i + 0.5) / n) * w, py = y + h - 4 - ((Math.max(low, Math.min(high, v[i])) - low) / (high - low)) * (h - 8); pen ? g.lineTo(px, py) : g.moveTo(px, py); pen = true; }
  g.strokeStyle = colour; g.lineWidth = wide; g.lineJoin = "round"; g.setLineDash(dash); g.stroke(); g.setLineDash([]);
}
export const dot = (g: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = colour; g.fill(); };

export interface Evidence { minis: Paint[]; /** the line that is looked at */ line: Float32Array; notes: string[] }
export function evidence(s: Subject, k: number): Evidence {
  const { row } = s.items[k];
  if (s.kind === "beat") {
    const shape = shapeOf(s, row), a = sameScale(shape), b = sameScale(closestOf(s, row)), few = Float32Array.from({ length: shape.length / 3 }, (_, i) => shape[i * 3]), f = s.pack.get("factScores").subarray(row * 3, row * 3 + 3), known = s.flow.known!, me = s.flow.facts![row];
    const redrawn = (check: "L4" | "L5"): Paint => { const d = drawnOf(s, row, check), r = range(few, d); return (g, x, y, w, h, done) => { box(g, x, y, w, h, 3, PAPER); line(g, few, r, x, y, w, h, GREY, 3); line(g, d, r, x, y, w, h, PEN, 1.6, done); }; };
    return { line: shape, notes: ["height, width, timing", "grey: the closest normal beat", "blue dots: normal beats", "grey: real, blue: redrawn", "grey: real, blue: redrawn"], minis: [
      (g, x, y, w, h, done) => { box(g, x, y, w, h, 3, PAPER); const most = Math.max(1.5, ...f); ["height", "width", "too early"].forEach((name, i) => { const by = y + 5 + i * ((h - 8) / 3), len = Math.max(0, Math.min(1, f[i] / most)) * (w - 72); word(g, name, x + 5, by + 11, { size: 11, colour: SOFT }); g.fillStyle = f[i] > s.limits[0] ? HOT : PEN; g.fillRect(x + 62, by + 2, len * done, 11); }); const lx = x + 62 + (s.limits[0] / most) * (w - 72); g.fillStyle = INK; g.fillRect(lx, y + 3, 1.5, h - 6); },
      (g, x, y, w, h, done) => { const r = range(a, b); box(g, x, y, w, h, 3, PAPER); line(g, b, r, x, y, w, h, GREY, 3); line(g, a, r, x, y, w, h, PEN, 1.6, done); },
      (g, x, y, w, h, done) => { box(g, x, y, w, h, 3, PAPER); const [xs, ys] = [0, 1].map((i) => { const [lo, hi] = range(known.map((p) => p[i]), [me[i]]); return (v: number) => (v - lo) / (hi - lo); }); for (const p of known) dot(g, x + 7 + xs(p[0]) * (w - 14), y + h - 7 - ys(p[1]) * (h - 14), 1.4, css([29, 87, 196], 0.35)); if (done > 0.3) { const hot = s.items[k].ratio[2] > 1; dot(g, x + 7 + xs(me[0]) * (w - 14), y + h - 7 - ys(me[1]) * (h - 14), 5, INK); dot(g, x + 7 + xs(me[0]) * (w - 14), y + h - 7 - ys(me[1]) * (h - 14), 3.4, hot ? HOT : "#ffe14a"); } },
      redrawn("L4"), redrawn("L5")] };
  }
  const p = s.pack, value = p.get("value"), rows = s.items[k].rows, cut = (l: Float32Array, at: number) => l.slice(at - SHOWN + 1, at + 1), real = cut(value, rows[0]), [middle, wide] = p.info.usual.L1, { ways, usual } = treesOf(s, rows[2]), lengths = ways.map((w) => w.length).sort((a, b) => a - b);
  const expected = (check: "L2" | "L4" | "L5"): Paint => { const at = rows[+check[1] - 1], real = cut(value, at), e = cut(p.get(`expected_${check}`), at), r = range(real, e); return (g, x, y, w, h, done) => { box(g, x, y, w, h, 3, PAPER); line(g, e, r, x, y, w, h, GREY, 3); line(g, real, r, x, y, w, h, PEN, 1.5, done); if (done >= 1) mark(g, x, y, w, h); }; };
  const mark = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => { g.fillStyle = "#ffe14a"; g.globalAlpha = 0.7; g.fillRect(x + w - 4, y, 4, h); g.globalAlpha = 1; };
  return { line: cut(value, row), notes: ["green: the usual range", "grey: the same time on earlier days", "questions in each of the trees", "grey: expected, blue: real", "grey: expected, blue: real"], minis: [
    (g, x, y, w, h, done) => { const edge = s.limits[0] * wide, r = range(real, [middle - edge, middle + edge]), at = (v: number) => y + h - 4 - ((v - r[0]) / (r[1] - r[0])) * (h - 8); box(g, x, y, w, h, 3, "#f6eeee"); g.fillStyle = "#cfe8d8"; g.fillRect(x, at(middle + edge), w, at(middle - edge) - at(middle + edge)); line(g, real, r, x, y, w, h, PEN, 1.5, done); if (done >= 1) mark(g, x, y, w, h); },
    expected("L2"),
    (g, x, y, w, h, done) => { box(g, x, y, w, h, 3, PAPER); const top = Math.max(usual * 1.5, lengths.at(-1)!), step = (w - 8) / lengths.length; lengths.forEach((v, i) => { if (i > lengths.length * done) return; const bh = (v / top) * (h - 8); g.fillStyle = v < usual ? css([200, 32, 47], 0.75) : PEN; g.fillRect(x + 4 + i * step, y + h - 4 - bh, step - 0.4, bh); }); const uy = y + h - 4 - (usual / top) * (h - 8); g.strokeStyle = INK; g.lineWidth = 1.2; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, uy); g.lineTo(x + w, uy); g.stroke(); g.setLineDash([]); },
    expected("L4"), expected("L5")] };
}

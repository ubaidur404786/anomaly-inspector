/** Small helpers to paint the scenes on one canvas. All sizes are in scene units, not in pixels. */
export const INK = "#14283c", SOFT = "#4b5d6e", RULE = "#cdd8d3", PEN = "#1d57c4", HOT = "#c8202f", PAPER = "#e6f1ea", LINES = "#cfe3d7", MARKER = "#ffe14a";
/** The three views, and the three filters. */
export const VIEW_COLOURS = ["#1d57c4", "#0f7f86", "#b4620a"], FILTER_COLOURS = ["#b4620a", "#0f7f86", "#1d57c4"];
type RGB = [number, number, number];
const between = (stops: RGB[], v: number): RGB => {
  const at = Math.max(0, Math.min(1, v || 0)) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(at)), f = at - k;
  return stops[k].map((a, i) => Math.round(a + (stops[k + 1][i] - a) * f)) as RGB;
};
const BLUES: RGB[] = [[244, 248, 250], [168, 198, 238], [29, 87, 196], [16, 34, 78]], HEAT: RGB[] = [[230, 241, 234], [255, 225, 74], [226, 104, 38], [176, 18, 36]];
const BOTH: RGB[] = [[180, 98, 10], [240, 206, 160], [246, 249, 250], [160, 192, 236], [29, 87, 196]];
export const blue = (v: number) => between(BLUES, v), heat = (v: number) => between(HEAT, v), both = (v: number) => between(BOTH, (v + 1) / 2);
export const css = (c: RGB, a = 1) => `rgba(${c.join(",")},${a})`;

/** One pixel for each value: rows from top to bottom, minutes from left to right. */
export function picture(values: ArrayLike<number>, rows: number, columns: number, colour: (v: number) => RGB) {
  const c = document.createElement("canvas");
  c.width = columns; c.height = rows;
  const g = c.getContext("2d")!, image = g.createImageData(columns, rows);
  for (let i = 0; i < rows * columns; i++) { const [r, gr, b] = colour(values[i]); image.data.set([r, gr, b, 255], i * 4); }
  g.putImageData(image, 0, 0);
  return c;
}
/** A high value of a list, without the few extreme ones. */
export function high(values: ArrayLike<number>, share = 0.995) {
  const step = Math.max(1, Math.floor(values.length / 4000)), some: number[] = [];
  for (let i = 0; i < values.length; i += step) some.push(Math.abs(values[i]));
  return some.sort((a, b) => a - b)[Math.floor((some.length - 1) * share)] || 1;
}

export type Pipe = [x1: number, y1: number, x2: number, y2: number];
const trace = (g: CanvasRenderingContext2D, [x1, y1, x2, y2]: Pipe) => { const m = (x1 + x2) / 2; g.moveTo(x1, y1); g.bezierCurveTo(m, y1, m, y2, x2, y2); };
export const along = ([x1, y1, x2, y2]: Pipe, s: number): [number, number] => {
  const m = (x1 + x2) / 2, r = 1 - s;
  return [r ** 3 * x1 + 3 * r * r * s * m + 3 * r * s * s * m + s ** 3 * x2, r ** 3 * y1 + 3 * r * r * s * y1 + 3 * r * s * s * y2 + s ** 3 * y2];
};
export function pipe(g: CanvasRenderingContext2D, p: Pipe, width: number, colour: string) {
  g.beginPath(); trace(g, p); g.lineWidth = width; g.strokeStyle = colour; g.stroke();
}
/** A ribbon that is wide on one side and narrow on the other. */
export function ribbon(g: CanvasRenderingContext2D, [x1, y1, x2, y2]: Pipe, w1: number, w2: number, colour: string) {
  const m = (x1 + x2) / 2;
  g.beginPath(); g.moveTo(x1, y1 - w1 / 2); g.bezierCurveTo(m, y1 - w1 / 2, m, y2 - w2 / 2, x2, y2 - w2 / 2);
  g.lineTo(x2, y2 + w2 / 2); g.bezierCurveTo(m, y2 + w2 / 2, m, y1 + w1 / 2, x1, y1 + w1 / 2); g.closePath(); g.fillStyle = colour; g.fill();
}
export function drops(g: CanvasRenderingContext2D, p: Pipe, clock: number, colour: string, size = 2.2, count = 3) {
  g.fillStyle = colour;
  for (let k = 0; k < count; k++) { const [x, y] = along(p, (((clock + k / count) % 1) + 1) % 1); g.beginPath(); g.arc(x, y, size, 0, 7); g.fill(); }
}
export function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill?: string, line?: string, width = 1) {
  g.beginPath(); g.roundRect(x, y, w, h, r);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (line) { g.strokeStyle = line; g.lineWidth = width; g.stroke(); }
}
export function word(g: CanvasRenderingContext2D, text: string, x: number, y: number, { size = 12, weight = 400, colour = INK, align = "left" as CanvasTextAlign } = {}) {
  g.font = `${weight} ${size}px "Atkinson Hyperlegible Next Variable", system-ui, sans-serif`; g.fillStyle = colour; g.textAlign = align; g.textBaseline = "alphabetic"; g.fillText(text, x, y);
}

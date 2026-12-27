/** Sums and lines for the details behind a "+". */
export const n2 = (v: number) => (Math.abs(v) < 0.005 ? "0.00" : v.toFixed(2)).replace("-", "−");
/** One number of a sum, as a box. */
export const Term = ({ v, name, colour, strong }: { v: string; name: string; colour?: string; strong?: boolean }) => <span className={strong ? "term strong" : "term"} style={{ borderColor: colour }}><b>{v}</b><small>{name}</small></span>;
export const Op = ({ children }: { children: string }) => <span className="op-sign">{children}</span>;
/** A line over the whole width. Missing values make a hole. */
export const path = (line: ArrayLike<number>, from: number, count: number, y: (v: number) => number, x0 = 0, width = 560) => {
  let d = "", pen = false;
  for (let i = 0; i < count; i++) { const v = line[from + i]; if (v === undefined || Number.isNaN(v)) { pen = false; continue; } d += `${pen ? "L" : "M"}${(x0 + ((i + 0.5) * width) / count).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; }
  return d;
};

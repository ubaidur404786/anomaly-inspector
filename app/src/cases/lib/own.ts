/** The user's own file: reading it in the browser, and an invented example that shows the form. */
export const MOST_BYTES = 20_000_000;
export const CALM = [{ share: 0.1, name: "First 10%" }, { share: 0.3, name: "First 30%" }, { share: 0.5, name: "First half" }];

/** Older programs on Windows do not write UTF-8. */
export function decode(bytes: ArrayBuffer) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

/** Two weeks of an invented pump, one line each half hour: a daily rhythm, and two problems after day 9. */
export function example() {
  const lines = ["time,temperature,pressure"], begin = Date.UTC(2026, 2, 2);
  // Always the same small "noise", so the example gives the same answer every time.
  let seed = 7;
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let i = 0; i < 48 * 14; i++) {
    const hour = (i % 48) / 2, hot = i >= 460 && i < 472 ? 14 : 0, low = i >= 590 && i < 598 ? -1.6 : 0;
    lines.push(`${new Date(begin + i * 1800000).toISOString().slice(0, 16).replace("T", " ")},${(52 + 6 * Math.sin(((hour - 8) / 24) * 2 * Math.PI) + noise() * 1.6 + hot).toFixed(1)},${(6 + noise() * 0.3 + low).toFixed(2)}`);
  }
  return lines.join("\n");
}

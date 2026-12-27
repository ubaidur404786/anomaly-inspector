/** Where the light, the card and the arrow go. Only geometry, so it can be tested without a page. */
export interface Box { left: number; top: number; right: number; bottom: number }
export type Side = "below" | "above" | "right" | "left";
export interface Spot { light: Box; card: { left: number; top: number }; side: Side; /** from the card to the light */ arrow: string }

const EDGE = 12, ROUND = 14;
/** The way of the arrow between card and light. A phone has less room. */
export const gapFor = (W: number) => (W < 760 ? 46 : 76);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(Math.max(a, b), v));

/** null: nothing of the target is on the screen. */
export function spotFor(target: Box, size: { w: number; h: number }, W: number, H: number): Spot | null {
  const gap = gapFor(W), light = { left: Math.max(4, target.left - 8), top: Math.max(4, target.top - 8), right: Math.min(W - 4, target.right + 8), bottom: Math.min(H - 4, target.bottom + 8) };
  if (light.right - light.left < 8 || light.bottom - light.top < 8) return null;
  const tall = size.h + gap + EDGE, broad = size.w + gap + EDGE, side: Side | null = H - light.bottom >= tall ? "below" : light.top >= tall ? "above" : W - light.right >= broad ? "right" : light.left >= broad ? "left" : null;
  if (side) return place(light, side, size, W, H);
  // Too large: the light covers only a part, so the card never lies on the thing it explains.
  const cutBelow = { ...light, bottom: Math.max(light.top + 40, H - tall) }, cutAbove = { ...light, top: Math.min(light.bottom - 40, tall) };
  // The beginning of a thing says most, so it stays if there is some room.
  const room = H - tall - light.top;
  return room >= 200 || room >= light.bottom - tall ? place(cutBelow, "below", size, W, H) : place(cutAbove, "above", size, W, H);
}

function place(light: Box, side: Side, { w, h }: { w: number; h: number }, W: number, H: number): Spot {
  const gap = gapFor(W), upright = side === "below" || side === "above";
  const x = (light.left + light.right) / 2, y = (light.top + light.bottom) / 2;
  const left = clamp(side === "right" ? light.right + gap : side === "left" ? light.left - gap - w : x - w * 0.3, EDGE, W - w - EDGE);
  const top = clamp(side === "below" ? light.bottom + gap : side === "above" ? light.top - gap - h : y - h * 0.3, EDGE, H - h - EDGE);
  // The arrow starts a little beside its end, so it bends.
  const aim = upright ? clamp(clamp(x, left + 20, left + w - 20), light.left + 16, light.right - 16) : clamp(clamp(y, top + 20, top + h - 20), light.top + 16, light.bottom - 16);
  const from = upright ? clamp(aim + 54, left + 26, left + w - 26) : clamp(aim + 46, top + 26, top + h - 26);
  const [start, end] = side === "below" ? [top - 6, light.bottom + 9] : side === "above" ? [top + h + 6, light.top - 9] : side === "right" ? [left - 6, light.right + 9] : [left + w + 6, light.left - 9];
  const bend = (end - start) * 0.6, r = Math.round;
  const arrow = upright ? `M${r(from)} ${r(start)}C${r(from)} ${r(start + bend)} ${r(aim)} ${r(end - bend)} ${r(aim)} ${r(end)}` : `M${r(start)} ${r(from)}C${r(start + bend)} ${r(from)} ${r(end - bend)} ${r(aim)} ${r(end)} ${r(aim)}`;
  return { light, card: { left, top }, side, arrow };
}

/** A large picture on a large screen: all of it is lit. The card stands at the bottom right, where our pictures are empty. */
export function wholeSpot(target: Box, size: { w: number; h: number }, W: number, H: number): Spot | null {
  const spot = spotFor(target, size, W, H);
  if (!spot || W < 760) return spot;
  const light = { left: Math.max(4, target.left - 8), top: Math.max(4, target.top - 8), right: Math.min(W - 4, target.right + 8), bottom: Math.min(H - 4, target.bottom + 8) };
  return { light, card: { left: clamp(light.right - size.w - EDGE, EDGE, W - size.w - EDGE), top: H - size.h - EDGE }, side: "below", arrow: "" };
}

/** The whole screen with a round hole in it. */
export function hole({ left, top, right, bottom }: Box, W: number, H: number) {
  const r = Math.min(ROUND, (right - left) / 2, (bottom - top) / 2), f = (n: number) => n.toFixed(1), arc = (x: number, y: number) => `A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y)}`;
  return `M0 0H${W}V${H}H0ZM${f(left + r)} ${f(top)}H${f(right - r)}${arc(right, top + r)}V${f(bottom - r)}${arc(right - r, bottom)}H${f(left + r)}${arc(left, bottom - r)}V${f(top + r)}${arc(left + r, top)}Z`;
}

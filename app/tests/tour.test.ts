import { describe, expect, it } from "vitest";
import { gapFor, hole, spotFor } from "../src/features/tour/place";

const SCREENS = [[1440, 900], [768, 1024], [375, 812], [375, 667]];
const box = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h });

describe("the guide", () => {
  it("never puts the card on the clear place, and keeps it on the screen", () => {
    for (const [W, H] of SCREENS) {
      const size = { w: Math.min(376, W - 24), h: 210 };
      for (let x = 0; x < W - 40; x += 90) for (let y = 0; y < H - 40; y += 90) for (const w of [40, 300, W]) for (const h of [40, 300, 2000]) {
        const spot = spotFor(box(x, y, w, h), size, W, H)!, { light, card } = spot, at = JSON.stringify({ W, x, y, w, h, spot });
        expect(card.left >= 0 && card.top >= 0 && card.left + size.w <= W && card.top + size.h <= H, at).toBe(true);
        expect(card.left >= light.right || card.left + size.w <= light.left || card.top >= light.bottom || card.top + size.h <= light.top, at).toBe(true);
        expect(light.bottom - light.top, at).toBeGreaterThan(20);
      }
    }
  });
  it("leaves room for the arrow", () => {
    const spot = spotFor(box(300, 100, 200, 50), { w: 376, h: 210 }, 1440, 900)!;
    expect(spot.side).toBe("below");
    expect(spot.card.top - spot.light.bottom).toBe(gapFor(1440));
  });
  it("says when nothing is on the screen", () => expect(spotFor(box(0, -500, 200, 100), { w: 300, h: 200 }, 1440, 900)).toBeNull());
  it("cuts one hole out of the whole screen", () => expect(hole(box(10, 10, 100, 50), 800, 600).match(/M/g)).toHaveLength(2));
});

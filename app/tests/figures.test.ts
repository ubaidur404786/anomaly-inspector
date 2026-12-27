import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Architecture } from "../src/data/source";
import { SEANET, TCN, TWINS, allFigures, figuresOf, type Layers, type Shot } from "../src/features/architecture/figures";

const layers = JSON.parse(readFileSync("public/data/cases/layers.json", "utf8")) as Layers;
const { numbers } = JSON.parse(readFileSync("public/data/cases/architecture.json", "utf8")) as Architecture;
const size = (name: string) => Number(numbers[name].text.replaceAll(",", ""));
const linear = (a: number, b: number) => a * b + b, conv = (a: number, b: number, k: number) => a * b * k + b;
const block = (p: { width: number; narrow: number; filters: number[] }) => p.filters.reduce((sum, k) => sum + p.width * k + p.width, 0) + conv(p.width, p.narrow, 1) + conv(p.narrow, p.width, 1) + 2 * p.width;
const height = (s: Shot) => s.real[0];

describe("the drawings of the models", () => {
  it("draw networks with exactly as many weights as the real ones", () => {
    const d = layers.server.dense, t = layers.server.tcn, b = layers.beat_dense, c = layers.beat_cnn;
    expect(linear(d.input.length, height(d.maps.relu)) + linear(height(d.maps.relu), height(d.maps.relu_1)) + linear(height(d.maps.relu_1), 1)).toBe(size("size_dense"));
    expect(conv(1, TCN.width, 1) + TCN.gaps.length * conv(TCN.width, TCN.width, TCN.filter) + linear(TCN.width, 1)).toBe(size("size_tcn"));
    expect(height(t.maps.conv1d)).toBe(TCN.width);
    const path = [b.input.length, height(b.maps.relu), height(b.maps.linear_1), height(b.maps.relu_1), b.drawn.length];
    expect(path.slice(1).reduce((sum, w, i) => sum + linear(path[i], w), 0)).toBe(size("size_beat_dense"));
    const f = [c.maps.relu, c.maps.relu_1, c.maps.relu_2].map(height), flat = f[2] * c.maps.relu_2.real[1], code = height(c.maps.linear);
    expect(conv(1, f[0], 7) + conv(f[0], f[1], 7) + conv(f[1], f[2], 7) + linear(flat, code) + linear(code, flat) + conv(f[2], f[1], 7) + conv(f[1], f[0], 7) + conv(f[0], 1, 7)).toBe(size("size_beat_cnn"));
    expect(conv(1, SEANET.width, SEANET.start) + SEANET.gaps.length * 2 * block(SEANET) + linear(SEANET.width, 8) + linear(8, 1) + linear(SEANET.width, 1)).toBe(size("size_seanet"));
    const reader = (channels: number) => conv(channels, TWINS.width, 1) + TWINS.gaps.length * block(TWINS) + linear(TWINS.width, 8) + linear(8, 1) + linear(TWINS.width, 1);
    expect(reader(height(layers.twins.maps.clamp)) + reader(12)).toBe(size("size_storage"));
  });
  it("gives every method and the two ready models a drawing, with text for each layer", () => {
    for (const id of ["rule", "points", "beats", "seanet", "twins", "general", "forecast", "text"]) expect(figuresOf(id, layers).length, id).toBeGreaterThan(0);
    for (const f of allFigures(layers)) for (const l of f.layers) expect(`${f.name} ${l.does} ${l.out} ${l.shape} ${l.op ?? ""}`).not.toMatch(/undefined|NaN|Infinity|\{/);
    expect(new Set(allFigures(layers).map((f) => f.id)).size).toBe(allFigures(layers).length);
  });
  it("holds whole pictures", () => {
    for (const s of [...Object.values(layers.seanet.maps), ...Object.values(layers.twins.maps), ...Object.values(layers.forecast.maps), ...Object.values(layers.writer.maps)]) expect(atob(s.data).length).toBe(s.rows * s.columns);
  });
});

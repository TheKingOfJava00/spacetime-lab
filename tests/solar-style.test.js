import test from "node:test";
import assert from "node:assert/strict";
import { solarSurfaceColor, solarCorona, solarNoise } from "../src/objectShaders.js";

test("solar texture is deterministic, finite and varies both color and luminance", () => {
  const colors = [];
  for (let i = 0; i < 64; i++) {
    const a = i * 0.23,
      normal = [Math.cos(a) * 0.8, Math.sin(a) * 0.8, 0.6];
    const color = solarSurfaceColor(normal, 0.6, [1, 0.82, 0.49]);
    assert.deepEqual(color, solarSurfaceColor(normal, 0.6, [1, 0.82, 0.49]));
    assert.ok(color.every((v) => Number.isFinite(v) && v >= 0 && v <= 1));
    colors.push(color);
  }
  assert.ok(
    new Set(colors.map((c) => c.map((v) => v.toFixed(2)).join())).size > 20,
  );
  const green = colors.map((c) => c[1]);
  assert.ok(Math.max(...green) - Math.min(...green) > 0.2);
  assert.ok(solarNoise([1.1, 2.2, 3.3]) >= 0);
});
test("corona fades to transparent and has nonuniform filaments", () => {
  const tint = [1, 0.82, 0.49],
    dir = [1, 0, 0];
  assert.equal(solarCorona(dir, 0.65, tint).alpha, 0);
  assert.ok(
    solarCorona(dir, 0.4, tint).alpha < solarCorona(dir, 0, tint).alpha,
  );
  assert.notEqual(
    solarCorona(dir, 0.1, tint).alpha,
    solarCorona([0, 1, 0], 0.1, tint).alpha,
  );
});

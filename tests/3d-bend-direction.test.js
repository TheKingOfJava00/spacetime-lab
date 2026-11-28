import test from "node:test";
import assert from "node:assert/strict";
import {
  warpSurface,
  volumeDisplacement,
  visualDisplacement,
  nodeMetricOffset,
  clockResults,
} from "../src/physics.js";
import { Renderer3D } from "../src/render3d.js";
const source = {
  id: "planet",
  name: "Test planet",
  kind: "planet",
  diameter: 20000,
  gravityG: 1,
  pos: [0, 0, 0],
};
const extent = [2e7, 2e7, 2e7],
  amp = 1e5;
const norm = (a) => Math.hypot(...a);
const shown = (p, objects = [source]) =>
  p.map((v, i) => v + volumeDisplacement(p, objects, amp)[i]);

test("source in a plane has no arbitrary normal displacement", () => {
  const a = warpSurface([0, 0, 0], [source], amp, extent);
  const b = warpSurface([1e6, 0, 0], [source], amp, extent);
  const c = warpSurface([5e6, 0, 0], [source], amp, extent);
  assert.equal(a, 0);
  assert.equal(b, 0);
  assert.equal(c, 0);
  assert.equal(warpSurface([2e6, 0, 0], [], amp, extent), 0);
});
test("source below the XY plane curves the surface toward -Z", () => {
  const b = { ...source, pos: [0, 0, -1e5] };
  const inner = warpSurface([0, 0, 0], [b], amp, extent),
    outer = warpSurface([5e6, 0, 0], [b], amp, extent);
  assert.ok(inner < outer, `wrong -Z orientation: ${inner}, ${outer}`);
});
test("volume deformation moves each radial node toward the source, not away", () => {
  const p = [1e6, 0, 0],
    d = volumeDisplacement(p, [source], amp);
  assert.ok(d[0] < 0, `outward sign error: ${d[0]}`);
  assert.ok(norm(shown(p)) < norm(p));
  assert.deepEqual(volumeDisplacement(p, [], amp), [0, 0, 0]);
  assert.deepEqual(volumeDisplacement(p, [source], 0), [0, 0, 0]);
});
test("volume radial mapping preserves node ordering even at very high magnification", () => {
  const bh = { ...source, kind: "blackhole", mass: 1e34, diameter: 20000 };
  const radii = [100, 1000, 10000, 1e5, 1e6, 1e7, 1e8];
  for (const mag of [1, 1e4, 1e9]) {
    let prev = -Infinity;
    for (const r of radii) {
      const p = [r, 0, 0],
        out = p[0] + volumeDisplacement(p, [bh], mag)[0];
      assert.ok(
        out > prev,
        `radial fold at r=${r}, mag=${mag}: ${out} <= ${prev}`,
      );
      assert.ok(out >= 0 && out <= r, `outward or crossing at r=${r}: ${out}`);
      prev = out;
    }
  }
});
test("volume deformation stays smooth beyond visual grid edge", () => {
  const bh = { ...source, kind: "blackhole", mass: 1e34, diameter: 20000 };
  const d1 = volumeDisplacement([2e7, 0, 0], [bh], 1e7);
  const d2 = volumeDisplacement([2.1e7, 0, 0], [bh], 1e7);
  assert.ok(d1[0] < 0 && d2[0] < 0);
  assert.ok(Math.abs(d2[0] - d1[0]) < Math.abs(d1[0]), "hard discontinuity");
});
test("3D volume and 2D use the same inward mapping", () => {
  const app = {
    settings: {
      dimX: 2e7,
      dimY: 2e7,
      dimZ: 2e7,
      worldScale: 1e5,
      lines: 2,
      gridType: "volume",
      minimumPixels: 16,
      amplifier: amp,
      gradientMode: "auto",
      sensitivity: 1e9,
      gamma: 1,
    },
    bodies: [source],
  };
  const r = Object.create(Renderer3D.prototype);
  r.app = app;
  r.buildGrid("full");
  const data = r.gridData;
  // First segment of a grid line is offset from the neutral position inward.
  const a = [data[0] * 1e5, data[1] * 1e5, data[2] * 1e5];
  const origin = [-5e6, -5e6, -1e7];
  assert.ok(
    norm(a) < norm(origin),
    `3D mesh still points outwards: ${norm(a)} >= ${norm(origin)}`,
  );
  const d2 = visualDisplacement([1e6, 0, 0], [source], amp, extent);
  assert.deepEqual(d2, volumeDisplacement([1e6, 0, 0], [source], amp));
});
test("time dilation and proper distances are invariant under visual orientation", () => {
  const p = [4e5, 0, 0],
    before = nodeMetricOffset(p, [source], extent),
    clock = clockResults(p, [source]);
  warpSurface(p, [source], 1e9, extent);
  volumeDisplacement(p, [source], 1e9);
  assert.equal(nodeMetricOffset(p, [source], extent).excessKm, before.excessKm);
  assert.equal(clockResults(p, [source]).alpha, clock.alpha);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  visualDisplacement,
  volumeDisplacement,
  warpSurface,
  rsKm,
  nodeMetricOffset,
  clockResults,
} from "../src/physics.js";
const bh = {
  id: "bh",
  name: "Crna rupa",
  kind: "blackhole",
  diameter: 20,
  pos: [0, 0, 0],
  gravityG: 0,
};
const dims = [2e6, 2e6, 2e6],
  amp = 1e7;
const displayedRadius = (r) =>
  r + visualDisplacement([r, 0, 0], [bh], amp, dims)[0];
test("strong-field visual radial map does not fold, stick or hard-cap nodes", () => {
  const radii = [
    1, 5, 10, 11, 20, 50, 100, 500, 1000, 10000, 100000, 500000, 1000000,
    2000000, 5000000,
  ];
  const out = radii.map(displayedRadius);
  for (let i = 1; i < out.length; i++)
    assert.ok(
      out[i] > out[i - 1],
      `${radii[i - 1]} -> ${radii[i]}: ${out[i - 1]} >= ${out[i]}`,
    );
  assert.ok(
    out.every((v, i) => v > 0 && v <= radii[i]),
    "inward mapping must not cross the source",
  );
});
test("visual deformation continues beyond old cutoff (3 times half grid width)", () => {
  const p = [8e6, 0, 0],
    d = visualDisplacement(p, [bh], amp, dims);
  assert.ok(
    d[0] < 0,
    `expected nonzero smooth deformation at ${p[0]} km, got ${d[0]}`,
  );
  const farther = visualDisplacement([8.5e6, 0, 0], [bh], amp, dims);
  assert.ok(
    Math.abs(farther[0]) < Math.abs(d[0]),
    "far deformation must decay",
  );
});
test("off-plane deformation decays smoothly at large distances", () => {
  const shifted = { ...bh, pos: [0, 0, 1000] };
  const r0 = warpSurface([1e6, 0, 0], [shifted], amp, dims),
    r1 = warpSurface([3e6, 0, 0], [shifted], amp, dims);
  const r2 = warpSurface([5e6, 0, 0], [shifted], amp, dims);
  assert.ok(Number.isFinite(r0) && Number.isFinite(r1) && Number.isFinite(r2));
  assert.ok(
    r0 > r1 && r1 > r2,
    `Flamm profile not smoothly oriented toward a source in the XY plane: ${r0}, ${r1}, ${r2}`,
  );
});
test("visual amplifier changes only display; metric and clock remain invariant", () => {
  const p = [100, 0, 0];
  const m = nodeMetricOffset(p, [bh], dims),
    clock = clockResults(p, [bh]);
  assert.notDeepEqual(
    visualDisplacement(p, [bh], 5, dims),
    visualDisplacement(p, [bh], amp, dims),
  );
  assert.equal(nodeMetricOffset(p, [bh], dims).excessKm, m.excessKm);
  assert.equal(clockResults(p, [bh]).alpha, clock.alpha);
});
test("neutral grid is unchanged and all finite under extreme source positions", () => {
  assert.deepEqual(visualDisplacement([1e8, 3e7, 0], [], amp, dims), [0, 0, 0]);
  assert.equal(warpSurface([3e7, 0, 0], [], amp, dims), 0);
  const far = { ...bh, pos: [5e8, 0, 0] };
  const d = visualDisplacement([0, 0, 0], [far], amp, dims);
  assert.ok(d.every(Number.isFinite));
  assert.ok(d.some((v) => v !== 0));
});
import { View2D } from "../src/render2d.js";
test("2D selection and snap find a node displaced far from its original cell", () => {
  const settings = {
    dimX: 2e6,
    dimY: 2e6,
    dimZ: 2e6,
    worldScale: 1e5,
    lines: 16,
    amplifier: amp,
  };
  const app = { settings, bodies: [bh], gridVersion: 3 };
  const view = new View2D({ clientWidth: 1000, clientHeight: 780 }, "top", app);
  view.ppu = 40;
  const row = view.gridNodes()[16 * 8 + 8],
    shown = view.screen(row.display),
    neutral = view.screen(row.pos);
  assert.ok(Math.hypot(shown[0] - neutral[0], shown[1] - neutral[1]) > 1);
  assert.deepEqual(view.findNode(...shown), row.pos);
  assert.deepEqual(view.findSnapPoint(...shown).pos, row.pos);
});
import { Renderer3D } from "../src/render3d.js";
test("3D volume mesh bends inward without artificial clipping or broken camera depth", () => {
  const app = {
    settings: {
      dimX: 2e6,
      dimY: 2e6,
      dimZ: 2e6,
      worldScale: 1e5,
      lines: 16,
      gridType: "volume",
      minimumPixels: 16,
      amplifier: amp,
      gradientMode: "auto",
      sensitivity: 1e9,
      gamma: 1,
    },
    bodies: [bh],
  };
  const r = Object.create(Renderer3D.prototype);
  r.app = app;
  r.canvas = { clientWidth: 800, clientHeight: 500 };
  r.cam = { pos: [0, -25, 15], yaw: 0, pitch: -0.2 };
  r.focusTarget = [0, 0, 0];
  r.buildGrid("full");
  assert.ok(
    r.gridReach > 0 &&
      r.gridReach < (3 * app.settings.dimX) / 2 / app.settings.worldScale,
    `inward mesh should have finite smaller reach than neutral geometry: reach=${r.gridReach}`,
  );
  assert.ok(
    r.gridData.every(Number.isFinite),
    "mesh must contain valid coordinates",
  );
  r.view();
  assert.ok(r.lastVP.every(Number.isFinite));
});
test("2D double-click fit frames the deformed grid instead of clipping it", () => {
  const settings = {
    dimX: 2e6,
    dimY: 2e6,
    dimZ: 2e6,
    worldScale: 1e4,
    lines: 16,
    amplifier: amp,
  };
  const app = { settings, bodies: [bh], gridVersion: 3 };
  const view = new View2D({ clientWidth: 1000, clientHeight: 800 }, "top", app);
  view.fit();
  const nodes = view.gridNodes(),
    coords = nodes.map((n) => view.screen(n.display));
  assert.ok(
    coords.every(([x, y]) => x >= 0 && x <= 1000 && y >= 0 && y <= 800),
    "some deformed nodes remain off-screen after fit",
  );
});

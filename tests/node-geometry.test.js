import test from "node:test";
import assert from "node:assert/strict";
import {
  nodeMetricOffset,
  visualDisplacement,
  distanceResult,
  rsKm,
} from "../src/physics.js";
import { View2D } from "../src/render2d.js";

const ext = [2e6, 2e6, 2e6],
  blackhole = {
    id: "bh",
    name: "Crna rupa",
    kind: "blackhole",
    diameter: 20,
    mass: null,
    pos: [0, 0, 0],
    gravityG: 0,
  };
const settings = {
  dimX: 1e8,
  dimY: 1e8,
  dimZ: 1e8,
  worldScale: 1e6,
  lines: 16,
  gridType: "surface",
  minimumPixels: 16,
  amplifier: 100000,
  gradientMode: "auto",
  sensitivity: 1e9,
  gamma: 1,
};
const app = {
  settings,
  bodies: [],
  selectedBody: () => null,
  selection: null,
  snap2d: true,
};

test("zero origin is a snap target in all orthographic views even with 16 half-cell grid", () => {
  for (const kind of ["top", "front", "left"]) {
    const v = new View2D({ clientWidth: 640, clientHeight: 420 }, kind, app);
    v.ppu = 2.5;
    const p = v.screen([0, 0, 0]);
    const snap = v.findSnapPoint(...p);
    assert.equal(snap.kind, "origin");
    assert.deepEqual(snap.pos, [0, 0, 0]);
    for (let a = 0; a < 3; a++) assert.equal(v.snapAxis(a, 0), 0);
  }
});
test("snap axis returns origin close to zero and grid nodes away from it", () => {
  const v = new View2D({ clientWidth: 640, clientHeight: 420 }, "top", app);
  const step = settings.dimX / settings.lines;
  assert.equal(v.snapAxis(0, step * 0.05), 0);
  assert.equal(v.snapAxis(0, -step * 0.05), 0);
  assert.notEqual(v.snapAxis(0, step * 1.5), 0);
});
test("empty space has zero metric excess and no visual displacement", () => {
  const p = [300, 400, 500],
    m = nodeMetricOffset(p, [], ext);
  assert.ok(m.valid);
  assert.equal(m.excessKm, 0);
  assert.deepEqual(m.vectorKm, [0, 0, 0]);
  assert.deepEqual(visualDisplacement(p, [], 1e8, ext), [0, 0, 0]);
});
test("single Schwarzschild exterior metric excess agrees with proper line integral", () => {
  const rs = rsKm(blackhole),
    p = [3 * rs, 0, 0],
    m = nodeMetricOffset(p, [blackhole], [100 * rs, 100 * rs, 100 * rs]);
  assert.ok(m.valid && m.exact);
  assert.ok(m.excessKm > 0);
  const end = [m.referenceKm, 0, 0],
    r = distanceResult(p, end, [blackhole], 4096);
  assert.ok(r.valid);
  assert.ok(
    Math.abs(m.excessKm - (r.proper - r.eu)) < 2e-4,
    `analytic ${m.excessKm}, numerical ${r.proper - r.eu}`,
  );
});
test("metric excess is independent of the visual amplifier, which still changes render displacement", () => {
  const p = [100, 0, 0],
    m = nodeMetricOffset(p, [blackhole], ext);
  const a = visualDisplacement(p, [blackhole], 1, ext),
    b = visualDisplacement(p, [blackhole], 500, ext);
  assert.ok(m.excessKm > 0);
  assert.notDeepEqual(a, b);
  assert.equal(nodeMetricOffset(p, [blackhole], ext).excessKm, m.excessKm);
});
test("metric excess returns unavailable inside a non-supported body instead of fabricated precise value", () => {
  const p = [2, 0, 0],
    m = nodeMetricOffset(p, [blackhole], ext);
  assert.equal(m.valid, false);
  assert.equal(m.excessKm, null);
});

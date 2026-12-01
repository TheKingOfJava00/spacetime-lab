import test from "node:test";
import assert from "node:assert/strict";
import { visualDisplacement, volumeDisplacement } from "../src/physics.js";
import { Renderer3D, GRID_PLANES } from "../src/render3d.js";
import { View2D } from "../src/render2d.js";
const body = {
  kind: "planet",
  diameter: 20000,
  gravityG: 1,
  pos: [10000, 20000, 30000],
};
const settings = {
  dimX: 2e7,
  dimY: 2e7,
  dimZ: 2e7,
  worldScale: 1e5,
  lines: 8,
  gridType: "surface",
  amplifier: 1e5,
  gradientMode: "auto",
  gamma: 1,
};
function scene() {
  const app = { settings: { ...settings }, bodies: [structuredClone(body)] };
  const renderer = Object.assign(Object.create(Renderer3D.prototype), { app });
  return { app, renderer };
}
test("stellar interior contracts toward its own center beyond the former 8% floor", () => {
  const star = { kind: "star", diameter: 20000, gravityG: 1e6, pos: [100, -200, 300] };
  const remaining = (radius, gain) => {
    const point = [star.pos[0], star.pos[1] + radius, star.pos[2]];
    return radius + volumeDisplacement(point, [star], gain)[1];
  };
  assert.deepEqual(volumeDisplacement(star.pos, [star], 1e7), [0, 0, 0]);
  for (const radius of [100, 5000, 9999, 10000, 10001]) {
    const compressed = remaining(radius, 1e5);
    const stronger = remaining(radius, 1e7);
    assert.ok(stronger > 0 && stronger < compressed / 90 && compressed < radius * 0.01);
    assert.ok(remaining(radius + 1, 1e7) > stronger);
  }
});
test("all planes and 2D nodes use the identical 3D displacement field", () => {
  const { app, renderer } = scene();
  for (const [i, kind] of ["top", "front", "left"].entries()) {
    const view = new View2D({ clientWidth: 800, clientHeight: 600 }, kind, app);
    for (const n of view.gridNodes()) {
      const delta = volumeDisplacement(n.pos, app.bodies, settings.amplifier);
      assert.deepEqual(
        n.display,
        n.pos.map((v, k) => v + delta[k]),
      );
      assert.deepEqual(renderer.displayNode(n.pos, GRID_PLANES[i]), n.display);
    }
  }
});
test("distant sources converge to the neutral grid in every direction", () => {
  const { app } = scene();
  for (const axis of [0, 1, 2]) {
    let previous = Infinity;
    for (const distance of [1e6, 1e7, 1e8, 1e9, 1e10]) {
      app.bodies[0].pos = [0, 0, 0];
      app.bodies[0].pos[axis] = distance;
      const displacement = visualDisplacement(
        [0, 0, 0],
        app.bodies,
        settings.amplifier,
      );
      const magnitude = Math.hypot(...displacement);
      assert.ok(magnitude < previous);
      previous = magnitude;
      assert.ok(displacement[axis] > 0);
    }
    assert.ok(previous < 0.01);
  }
});
test("local gain emphasizes the near field and reduces distant distortion at the same slider setting", () => {
  const hole = { kind: "blackhole", diameter: 20, pos: [0, 0, 0] };
  // For this hole the horizon is 10 km and the softened core is 20 km.
  // Compare against the previous fixed-gain profile at the same two nodes.
  function gainOverPrevious(radius) {
    const weight = 0.5 / (1 + radius / 20) ** 2;
    const previous = 0.92 * radius * weight / (1 + weight);
    return -volumeDisplacement([radius, 0, 0], [hole], 1)[0] / previous;
  }
  assert.ok(gainOverPrevious(20) > 1.5);
  assert.ok(gainOverPrevious(2000) < 0.6);
});
test("multiple sources are independent of insertion order and continuous across planes", () => {
  const a = body,
    b = { ...body, pos: [-40000, 2000, -30000] },
    p = [100, 200, 0];
  const forward = volumeDisplacement(p, [a, b], 1e5),
    reverse = volumeDisplacement(p, [b, a], 1e5);
  assert.deepEqual(forward, reverse);
  const below = volumeDisplacement(p, [{ ...a, pos: [0, 0, -0.001] }], 1e5);
  const above = volumeDisplacement(p, [{ ...a, pos: [0, 0, 0.001] }], 1e5);
  assert.ok(Math.abs(below[2] - above[2]) < 0.002);
});
test("hidden planes are absent from both geometry and selectable nodes; volume is unaffected", () => {
  const { app, renderer } = scene();
  renderer.buildGrid();
  const total = renderer.gridData.length;
  app.settings.planeVisibility = { XY: false, XZ: true, YZ: true };
  renderer.buildGrid();
  assert.equal(renderer.gridData.length, (total * 2) / 3);
  assert.ok(renderer.gridNodes.every((n) => n.plane.label !== "XY"));
  app.settings.planeVisibility = { XY: false, XZ: false, YZ: false };
  renderer.buildGrid();
  assert.equal(renderer.gridData.length, 0);
  assert.equal(renderer.gridNodes.length, 0);
  app.settings.gridType = "volume";
  renderer.buildGrid();
  assert.ok(renderer.gridData.length > 0);
  app.settings.gridType = "surface";
  app.settings.planeVisibility.XY = true;
  renderer.buildGrid();
  assert.equal(renderer.gridData.length, total / 3);
});

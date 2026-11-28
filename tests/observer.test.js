import test from "node:test";
import assert from "node:assert/strict";
import {
  observeLaser,
  observerFieldOfView,
  observerProjection,
} from "../src/observer.js";
import { Renderer3D } from "../src/render3d.js";
import { laserTrace } from "../src/physics.js";
test("observer sees the true source in empty space and shifted images beside a mass", () => {
  const laser = { a: [-1000, 0, 0], b: [1000, 0, 0] };
  assert.equal(observeLaser(laser, []).angleDegrees, 0);
  const upper = observeLaser(laser, [
    { kind: "blackhole", diameter: 0.01, pos: [0, 100, 0] },
  ]);
  const lower = observeLaser(laser, [
    { kind: "blackhole", diameter: 0.01, pos: [0, -100, 0] },
  ]);
  assert.ok(!upper.error && upper.angleDegrees > 1e-6);
  assert.ok(Math.abs(upper.direction[0] + lower.direction[0]) < 1e-9);
  assert.ok(
    Math.abs(
      upper.angleDegrees - (Math.acos(upper.direction[2]) * 180) / Math.PI,
    ) < 1e-6,
  );
});
test("50 mm square crop maps fixed angles to fixed pixel positions", () => {
  assert.deepEqual(observerProjection([0, 0, 1], 400), {
    x: 200,
    y: 200,
    inFrame: true,
  });
  assert.equal(observerProjection([0.12, 0, 1], 400).x, 300);
  assert.equal(observerProjection([0.12, 0, 1], 400, 0.5).x, 250);
  assert.equal(observerProjection([0.12, 0, 1], 400, 3).inFrame, false);
  assert.equal(observerProjection([0.25, 0, 1], 400).inFrame, false);
  assert.equal(observerProjection([0, 0, -1], 400), null);
});

test("apparent marker follows the ray reaching the observer, even when the emitted beam passes on the other side", () => {
  const laser = { a: [-1000, 0, 0], b: [1000, 0, 0] };
  const bodies = [{ kind: "blackhole", diameter: 1, pos: [0, 100, 0] }];
  const emitted = laserTrace(laser, bodies, 2000, {
    point: laser.b,
    normal: [1, 0, 0],
  });
  const observed = observeLaser(laser, bodies);
  assert.equal(emitted.status, "arrived");
  assert.ok(emitted.points.at(-1)[1] > 0);
  assert.deepEqual(observed.points[0], laser.b);
  assert.ok(observed.points[1][1] < 0);
  assert.ok(Math.hypot(...observed.points.at(-1).map(
    (value, i) => value - laser.a[i],
  )) < 0.00002);
  // Looking down -X, the camera's right side is +Y.
  assert.ok(observerProjection(observed.direction, 400).x < 200);
});
test("an obstructed source and coincident observer return a status instead of a dot", () => {
  assert.ok(observeLaser({ a: [0, 0, 0], b: [0, 0, 0] }, []).error);
  assert.ok(
    observeLaser({ a: [-100, 0, 0], b: [100, 0, 0] }, [
      { kind: "planet", diameter: 20, gravityG: 1, pos: [0, 0, 0] },
    ]).error,
  );
});

test("laser marker and shared 3D renderer align with a steep camera and zoom", () => {
  const laser = { a: [0, 20, 200], b: [0, 0, 0] };
  const { camera } = observeLaser(laser, []);
  const renderer = Object.create(Renderer3D.prototype);
  renderer.canvas = { clientWidth: 360, clientHeight: 360 };
  renderer.app = {
    settings: { worldScale: 1, dimX: 500, dimY: 500, dimZ: 500 },
    bodies: [],
  };
  renderer.focusTarget = laser.a;
  renderer.cam = {
    pos: camera.position,
    forward: camera.forward,
    up: camera.up,
    near: 0.01,
  };
  for (const zoom of [0.5, 1, 3]) {
    renderer.cam.fov = observerFieldOfView(zoom);
    renderer.view();
    const marker = observerProjection([0.06, 0.02, 1], 360, zoom);
    const [x, y] = renderer.positionToScreen([-0.06 * camera.distance, 24, 199.6]);
    assert.ok(Math.abs(x - marker.x) < 1e-4);
    assert.ok(Math.abs(y - marker.y) < 1e-4);
  }
});

test("an aligned compact lens can leave a visible image even though the straight ray is blocked", () => {
  const laser = { a: [-1000, 0, 0], b: [1000, 0, 0] };
  const result = observeLaser(laser, [
    { kind: "blackhole", diameter: 1, pos: [0, 0, 0] },
  ]);
  assert.ok(result.angleDegrees > 1 && result.angleDegrees < 2);
  assert.equal(observerProjection(result.direction, 360).inFrame, true);
});

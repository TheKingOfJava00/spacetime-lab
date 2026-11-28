import test from "node:test";
import assert from "node:assert/strict";
import { Renderer3D } from "../src/render3d.js";
import { initialSolarSystem } from "../src/ephemeris.js";

function scene() {
  return {
    settings: {
      dimX: 1e10,
      dimY: 1e10,
      dimZ: 1e10,
      worldScale: 1e7,
      lines: 16,
      gridType: "surface",
      minimumPixels: 16,
      amplifier: 1e5,
      gradientMode: "auto",
      sensitivity: 1e9,
      gamma: 1,
    },
    bodies: initialSolarSystem(),
    selectedBody: () => null,
  };
}
function makeRenderer() {
  const r = Object.create(Renderer3D.prototype);
  r.app = scene();
  r.canvas = { clientWidth: 1050, clientHeight: 730 };
  r.cam = { pos: [0, -630, 270], yaw: 0, pitch: -0.38, speed: 85 };
  r.focusTarget = [0, 0, 0];
  r.gridStale = true;
  return r;
}

test("scroll down moves camera away and scroll up toward target", () => {
  const r = makeRenderer(),
    f = r.direction(),
    x0 = r.cam.pos.slice(),
    d0 = Math.hypot(...x0);
  r.zoom(100);
  const x1 = r.cam.pos.slice();
  assert.ok(Math.hypot(...x1) > d0);
  assert.ok(x1.some((v, i) => Math.abs(v - x0[i]) > 1));
  r.zoom(-100);
  assert.ok(Math.hypot(...r.cam.pos) < Math.hypot(...x1));
});
test("focus camera centers a distant planet with finite matrices", () => {
  const r = makeRenderer(),
    b = r.app.bodies.find((b) => b.name === "Neptun");
  r.focusBody(b);
  r.view();
  const screen = r.positionToScreen(b.pos);
  assert.ok(screen && screen.every(Number.isFinite));
  assert.ok(Math.abs(screen[0] - 525) < 1);
  assert.ok(Math.abs(screen[1] - 365) < 1);
  assert.ok(r.cam.speed > 0);
});
test("3D mesh respects requested 64 lines, with reduced segmentation for speed", () => {
  const r = makeRenderer();
  r.app.bodies = [];
  r.app.settings.lines = 64;
  r.app.settings.gridType = "volume";
  r.buildGrid("full");
  assert.equal(r.gridQuality, "full");
  assert.ok(r.gridData.length > 0);
  assert.ok(r.gridData.length % 12 === 0);
  assert.equal(r.gridData.constructor.name, "Float64Array");
  const expected = 3 * 64 * 64 * 2 * 12;
  assert.equal(r.gridData.length, expected);
});
test("all three planes expose the requested number of intersections", () => {
  const r = makeRenderer();
  r.app.settings.lines = 16;
  r.buildGrid();
  r.view();
  for (const label of ["XY", "XZ", "YZ"]) {
    const nodes = r.gridNodes.filter((n) => n.plane.label === label);
    assert.equal(nodes.length, 16 ** 2);
    assert.ok(nodes.every((n) => n.pos[n.plane.normal] === 0));
    assert.ok(nodes.some((n) => n.display[n.plane.normal] !== 0));
    const node = nodes.find((n) => {
      const projected = r.positionToScreen(n.display);
      return projected && r.findNode(...projected) === n;
    });
    assert.ok(node, `No selectable node for ${label}`);
  }
});
test("render2D camera matrix remains finite after right mouse orientation", () => {
  const r = makeRenderer();
  r.orient(500, -1000);
  r.view();
  assert.ok([...r.lastVP].every(Number.isFinite));
  assert.ok(Math.abs(r.cam.pitch) <= 1.52);
});
test("far projection includes all starting planets, including Neptune", () => {
  const r = makeRenderer();
  r.view();
  const vp = r.lastVP;
  const p = r.app.bodies
    .find((x) => x.name === "Neptun")
    .pos.map((v, i) => v / r.app.settings.worldScale - r.cam.pos[i]);
  const z = vp[2] * p[0] + vp[6] * p[1] + vp[10] * p[2] + vp[14];
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  assert.ok(w > 0);
  assert.ok(z / w <= 1, `Neptune clipped: ndcZ ${z / w}`);
});

test("3D camera speed remains user-controlled after zoom and focus", () => {
  const r = makeRenderer();
  r.cam.speed = 2.5;
  r.zoom(-100);
  assert.equal(r.cam.speed, 2.5);
  r.focusBody(r.app.bodies[0]);
  assert.equal(r.cam.speed, 2.5);
  const before = r.cam.pos.slice();
  r.updateCamera(new Set(["w"]), 1);
  assert.ok(
    Math.abs(Math.hypot(...before.map((x, i) => x - r.cam.pos[i])) - 2.5) <
      1e-9,
  );
  r.updateCamera(new Set(["w", "Shift"]), 1);
  assert.equal(r.cam.speed, 2.5);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  rulerPaths,
  instrumentGeometry,
  hitInstrumentScene,
} from "../src/instruments.js";
import { volumeDisplacement, distanceResult } from "../src/physics.js";
import { Renderer3D } from "../src/render3d.js";
import { View2D } from "../src/render2d.js";

const body = { kind: "planet", diameter: 20, gravityG: 1e5, pos: [0, 30, 0] };
const ruler = { id: "r", a: [-100, 0, 0], b: [100, 0, 0] };
function scene() {
  return {
    bodies: [structuredClone(body)],
    rulers: [structuredClone(ruler)],
    clocks: [{ id: "c", pos: [30, 50, 0] }],
    settings: {
      worldScale: 1,
      amplifier: 1e5,
      dimX: 200,
      dimY: 200,
      dimZ: 200,
      lines: 8,
    },
  };
}

test("ruler follows the shared deformation, preserves neutral coordinates and reacts to source movement", () => {
  const app = scene(),
    before = structuredClone(ruler);
  const paths = rulerPaths(ruler, app.bodies, app.settings.amplifier);
  assert.deepEqual(paths.neutral[0], ruler.a);
  assert.deepEqual(paths.neutral.at(-1), ruler.b);
  paths.neutral.forEach((p, i) => {
    const d = volumeDisplacement(p, app.bodies, app.settings.amplifier);
    assert.deepEqual(
      paths.deformed[i],
      p.map((v, k) => v + d[k]),
    );
    assert.equal(p[1], 0);
  });
  assert.ok(paths.deformed.some((p) => p[1] > 0.001));
  const initial = instrumentGeometry(app);
  app.bodies[0].pos[1] = 60;
  assert.notDeepEqual(
    instrumentGeometry(app).rulers[0].deformed,
    initial.rulers[0].deformed,
  );
  app.bodies = [];
  const empty = rulerPaths(ruler, [], 1e5);
  assert.deepEqual(empty.deformed, empty.neutral);
  assert.deepEqual(ruler, before);
});
test("clock and both ruler paths can be selected in orthographic and perspective projections", () => {
  const app = scene();
  const view = new View2D({ clientWidth: 800, clientHeight: 600 }, "top", app);
  view.ppu = 2;
  const renderer = Object.assign(Object.create(Renderer3D.prototype), {
    app,
    canvas: { clientWidth: 800, clientHeight: 600 },
    cam: { pos: [0, -300, 250], yaw: 0, pitch: -Math.atan2(250, 300) },
    focusTarget: [0, 0, 0],
  });
  renderer.view();
  for (const project of [
    (p) => view.screen(p),
    (p) => renderer.positionToScreen(p),
  ]) {
    assert.deepEqual(
      hitInstrumentScene(app, project, ...project(app.clocks[0].pos)),
      { type: "clock", id: "c" },
    );
    const paths = rulerPaths(ruler, app.bodies, 1e5);
    for (const line of [paths.neutral, paths.deformed]) {
      const p = project(line[Math.floor(line.length / 2)]);
      assert.deepEqual(hitInstrumentScene(app, project, ...p), {
        type: "ruler",
        id: "r",
      });
    }
  }
});
test("perspective placement ray round trips projected horizontal points after camera rotation", () => {
  const app = scene();
  for (const yaw of [0, 0.8, -2]) {
    const r = Object.assign(Object.create(Renderer3D.prototype), {
      app,
      canvas: { clientWidth: 1000, clientHeight: 700 },
      cam: { pos: [0, 0, 300], yaw, pitch: -1.1 },
      focusTarget: [0, 0, 0],
    });
    r.view();
    for (const p of [
      [0, 0, 0],
      [10, 60, 0],
      [-60, -30, 0],
    ]) {
      const screen = r.positionToScreen(p);
      if (!screen) continue;
      const point = r.rayToHorizontalPlane(...screen);
      point.forEach((v, i) => assert.ok(Math.abs(v - p[i]) < 0.0001));
    }
    r.cam.pitch = 0;
    assert.equal(r.rayToHorizontalPlane(500, 350), null);
  }
});
test("3D snap returns exactly the point indicated by the projected target", () => {
  const app = scene();
  app.snap2d = true;
  app.views = { top: new View2D({}, "top", app) };
  const r = Object.assign(Object.create(Renderer3D.prototype), {
    app,
    canvas: { clientWidth: 800, clientHeight: 600 },
    cam: { pos: [0, -300, 250], yaw: 0, pitch: -0.7 },
    focusTarget: [0, 0, 0],
  });
  r.view();
  const node = app.views.top.gridNodes()[10],
    screen = r.positionToScreen(node.display);
  const snap = r.findPlacementPoint(...screen);
  assert.deepEqual(snap.pos, node.pos);
  assert.deepEqual(snap.display, node.display);
  const origin = r.findPlacementPoint(...r.positionToScreen([0, 0, 0]));
  assert.equal(origin.kind, "origin");
});
test("visual amplification leaves the numeric ruler measurement unchanged", () => {
  const app = scene(),
    initial = distanceResult(ruler.a, ruler.b, app.bodies);
  const a = rulerPaths(ruler, app.bodies, 1),
    b = rulerPaths(ruler, app.bodies, 1e5);
  assert.notDeepEqual(a.deformed, b.deformed);
  assert.deepEqual(distanceResult(ruler.a, ruler.b, app.bodies), initial);
});

test("ruler endpoint picking distinguishes A and B on neutral and deformed paths", () => {
  const app = scene(),
    project = (p) => [p[0] * 5, p[1] * 5];
  const paths = rulerPaths(app.rulers[0], app.bodies, app.settings.amplifier);
  for (const points of [paths.neutral, paths.deformed]) {
    assert.deepEqual(hitInstrumentScene(app, project, ...project(points[0])), {
      type: "ruler",
      id: "r",
      endpoint: "a",
    });
    assert.deepEqual(
      hitInstrumentScene(app, project, ...project(points.at(-1))),
      { type: "ruler", id: "r", endpoint: "b" },
    );
  }
});

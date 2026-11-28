import test from "node:test";
import assert from "node:assert/strict";
import { laserTrace, rsKm } from "../src/physics.js";
import { instrumentGeometry, hitInstrumentScene } from "../src/instruments.js";

test("laser is an outgoing ray, independent of direction handle distance", () => {
  const laser = { a: [0, 0, 0], b: [1, 0, 0] };
  const trace = laserTrace(laser, [], 100);
  assert.equal(trace.status, "escaped");
  assert.ok(trace.points.at(-1)[0] > 10000);
  assert.ok(trace.points.every((p) => p[1] === 0 && p[2] === 0));
  assert.deepEqual(trace, laserTrace({ ...laser, b: [500, 0, 0] }, [], 100));
  assert.equal(laserTrace({ ...laser, b: null }, []).status, "pending");
  assert.equal(laserTrace({ ...laser, b: [0, 0, 0] }, []).status, "direction");
});

test("weak-field deflection agrees with 2rs/b and points toward the mass", () => {
  const body = { kind: "blackhole", diameter: 0.01, pos: [0, 0, 0] };
  const trace = laserTrace(
    { a: [-10000, 100, 0], b: [-9999, 100, 0] },
    [body],
    10000,
  );
  assert.equal(trace.status, "escaped");
  const angle = Math.atan2(-trace.direction[1], trace.direction[0]);
  const expected = (2 * rsKm(body)) / 100;
  assert.ok(Math.abs(angle / expected - 1) < 0.01, `${angle} vs ${expected}`);
  assert.ok(trace.points.every((p) => p[2] === 0));
});

test("beam terminates at an opaque surface or black hole horizon", () => {
  for (const kind of ["planet", "blackhole"]) {
    const result = laserTrace(
      { a: [-100, 0, 0], b: [-90, 0, 0] },
      [{ kind, diameter: 20, gravityG: 1, pos: [0, 0, 0] }],
      100,
    );
    assert.equal(result.status, kind === "planet" ? "blocked" : "captured");
    assert.ok(Math.abs(result.points.at(-1)[0] + 10) < 1e-6);
  }
});

test("laser handles share display geometry, remain pickable, and invalidate on edits", () => {
  const app = {
    settings: { amplifier: 0, dimX: 100, dimY: 100, dimZ: 100 },
    bodies: [],
    lasers: [{ id: "l", a: [0, 0, 0], b: [50, 0, 0], width: 1.2 }],
  };
  const project = (p) => [p[0], p[1]];
  assert.deepEqual(hitInstrumentScene(app, project, 0, 0), {
    type: "laser",
    id: "l",
    endpoint: "a",
  });
  assert.deepEqual(hitInstrumentScene(app, project, 50, 0), {
    type: "laser",
    id: "l",
    endpoint: "b",
  });
  const before = instrumentGeometry(app);
  assert.equal(instrumentGeometry(app), before);
  app.lasers[0].b = [0, 50, 0];
  const after = instrumentGeometry(app);
  assert.notEqual(after, before);
  assert.ok(after.lasers[0].points.at(-1)[1] > 1e12);
  assert.equal(after.lasers[0].points.at(-1)[0], 0);
});

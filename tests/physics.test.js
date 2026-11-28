import test from "node:test";
import assert from "node:assert/strict";
import { initialSolarSystem, planetPositions } from "../src/ephemeris.js";
import {
  physicalAt,
  distanceResult,
  rsKm,
  clockResults,
  visualDisplacement,
  massFromBody,
  G,
  fieldStrength,
} from "../src/physics.js";
test("optional JPL ephemeris dataset has Sun and eight planets", () => {
  const b = initialSolarSystem();
  assert.equal(b.length, 9);
  assert.deepEqual(b[0].pos, [0, 0, 0]);
  assert.ok(b.every((x) => Number.isFinite(x.diameter) && x.diameter > 0));
});
test("optional ephemeris positions are finite and realistic", () => {
  const p = planetPositions();
  assert.equal(Object.keys(p).length, 8);
  assert.ok(
    Math.hypot(...p.Zemlja) > 1.45e8 && Math.hypot(...p.Zemlja) < 1.53e8,
  );
  assert.ok(Math.hypot(...p.Neptun) > 4e9);
});
test("empty universe clock unity", () => {
  assert.equal(physicalAt([0, 0, 0], []).alpha, 1);
});
test("Schwarzschild exterior alpha at 2Rs", () => {
  const b = {
      name: "BH",
      kind: "blackhole",
      diameter: 20,
      mass: null,
      pos: [0, 0, 0],
    },
    rs = rsKm(b),
    p = physicalAt([rs * 2, 0, 0], [b]);
  assert.ok(p.exact);
  assert.ok(Math.abs(p.alpha - Math.sqrt(0.5)) < 1e-12);
});
test("distance across empty space agrees Euclidean", () => {
  const a = [0, 0, 0],
    b = [1000, 2000, 3000],
    v = distanceResult(a, b, []);
  assert.ok(Math.abs(v.eu - v.proper) < 1e-6);
});
test("gravity slows clock above Earth", () => {
  const e = initialSolarSystem().find((b) => b.name === "Zemlja");
  const a = physicalAt([e.pos[0] + e.diameter, e.pos[1], e.pos[2]], [e]);
  assert.ok(a.alpha < 1 && a.alpha > 0);
});
test("amplifier affects display only", () => {
  const e = initialSolarSystem().find((b) => b.name === "Zemlja"),
    p = [e.pos[0] + e.diameter, e.pos[1], e.pos[2]],
    t = clockResults(p, [e]);
  const a = visualDisplacement(p, [e], 1, [1e9, 1e9, 1e9]),
    b = visualDisplacement(p, [e], 1000, [1e9, 1e9, 1e9]);
  assert.ok(Math.hypot(...a) < Math.hypot(...b));
  assert.equal(clockResults(p, [e]).alpha, t.alpha);
});
test("uniform-body potential uses its exterior inverse-radius law immediately above the surface", () => {
  const planet = {
      kind: "planet",
      pos: [0, 0, 0],
      diameter: 10000,
      gravityG: 1,
    },
    mass = massFromBody(planet);
  assert.equal(physicalAt([10000, 0, 0], [planet]).phi, (-G * mass) / 1e7);
  assert.equal(physicalAt([0, 0, 0], [planet]).phi, (-3 * G * mass) / 1e7);
  assert.equal(massFromBody({ ...planet, gravityG: 0 }), 0);
  assert.ok(fieldStrength([1e22, 0, 0], [planet]) > 0);
});
test("a small horizon between integration samples blocks proper distance", () => {
  const hole = { kind: "blackhole", pos: [123.456, 0, 0], diameter: 0.02 };
  assert.equal(
    distanceResult([0, 0, 0], [100000, 0, 0], [hole], 4).valid,
    false,
  );
});
test("distance preserves sub-resolution metric excess and accepts odd sample requests", () => {
  const hole = { kind: "blackhole", pos: [0, 0, 0], diameter: 20 };
  const result = distanceResult([20, 0, 0], [80, 0, 0], [hole], 255);
  const primitive = (x) => Math.sqrt(x * (x - 1)) + Math.acosh(Math.sqrt(x));
  assert.ok(
    Math.abs(result.proper - 10 * (primitive(8) - primitive(2))) < 1e-7,
  );
  const remote = distanceResult([1e18, 0, 0], [2e18, 0, 0], [hole]);
  assert.ok(Math.abs(remote.excess - 5 * Math.log(2)) < 1e-7);
});

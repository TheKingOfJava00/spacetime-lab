import test from "node:test";
import assert from "node:assert/strict";
import { stellarLighting, stellarIrradiance } from "../src/math.js";
const planet = {
  id: "p",
  kind: "planet",
  diameter: 2,
  pos: [0, 0, 0],
  color: "#ffffff",
};
const star = {
  id: "s",
  kind: "star",
  diameter: 2,
  pos: [11, 0, 0],
  color: "#ffffff",
  rayTracing: true,
  lightIntensity: 1,
};
const lit = (sources, normal = [1, 0, 0]) =>
  stellarIrradiance(normal, stellarLighting(planet, [planet, ...sources]));

test("direct starlight has a day/night side and inverse-square falloff", () => {
  const near = lit([star]),
    far = lit([{ ...star, pos: [21, 0, 0] }]);
  assert.ok(Math.abs(near[0] / far[0] - 4) < 1e-10);
  assert.deepEqual(lit([star], [-1, 0, 0]), [0, 0, 0]);
  assert.ok(
    Math.abs(lit([{ ...star, lightIntensity: 2 }])[0] / near[0] - 2) < 1e-10,
  );
});
test("shadow rays stop at intervening bodies but not objects behind the source", () => {
  const blocker = { id: "b", kind: "planet", diameter: 2, pos: [6, 0, 0] };
  assert.deepEqual(lit([star, blocker]), [0, 0, 0]);
  assert.deepEqual(lit([star, { ...blocker, pos: [15, 0, 0] }]), lit([star]));
  assert.deepEqual(lit([star, { ...blocker, pos: [6, 4, 0] }]), lit([star]));
});
test("disabled sources contribute no light and illumination is scale-invariant", () => {
  assert.deepEqual(lit([{ ...star, rayTracing: false }]), [0, 0, 0]);
  assert.deepEqual(lit([{ ...star, lightIntensity: 0 }]), [0, 0, 0]);
  const scale = (b) => ({
    ...b,
    pos: b.pos.map((v) => v * 1e8),
    diameter: b.diameter * 1e8,
  });
  assert.deepEqual(
    stellarIrradiance(
      [1, 0, 0],
      stellarLighting(scale(planet), [scale(planet), scale(star)]),
    ),
    lit([star]),
  );
  const second = { ...star, id: "s2", pos: [11, 3, 0] };
  assert.ok(lit([star, second])[0] > lit([star])[0]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { V, lookAt, multiply, perspective, project } from "../src/math.js";

test("3D cross product returns three finite components", () => {
  assert.deepEqual(V.cross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
  assert.deepEqual(V.cross([0, 0, 1], [0, 1, 0]), [-1, 0, 0]);
});

test("camera matrix contains only finite numbers", () => {
  const dir = [0, Math.cos(-0.38), Math.sin(-0.38)];
  const vp = multiply(
    perspective(Math.PI / 3, 1172 / 732, 0.01, 1e7),
    lookAt([0, 0, 0], dir),
  );
  assert.equal(vp.length, 16);
  assert.ok(Array.from(vp).every(Number.isFinite));
  const screen = project([0, 630, -270], vp, 1172, 732);
  assert.ok(screen && screen.every(Number.isFinite));
  assert.ok(screen[0] > 400 && screen[0] < 770);
  assert.ok(screen[1] > 200 && screen[1] < 550);
});

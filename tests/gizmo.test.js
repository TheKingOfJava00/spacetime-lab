import test from "node:test";
import assert from "node:assert/strict";
import { Renderer3D, GIZMO_SIZE_3D_PX } from "../src/render3d.js";
import { View2D, GIZMO_SIZE_2D_PX } from "../src/render2d.js";
const body = {
  id: "test-body",
  pos: [0, 0, 0],
  diameter: 2000,
  color: "#44bbee",
  gravityG: 1,
  specular: 0.5,
  kind: "planet",
  name: "Test planeta",
};
const settings = {
  dimX: 1e8,
  dimY: 1e8,
  dimZ: 1e8,
  worldScale: 1e6,
  lines: 16,
  gridType: "surface",
  minimumPixels: 16,
  amplifier: 1e5,
  gradientMode: "auto",
  sensitivity: 1e9,
  gamma: 1,
};
const app = {
  settings,
  bodies: [body],
  selectedBody: () => body,
  selection: { type: "body", id: body.id },
};
function renderer3d() {
  const r = Object.create(Renderer3D.prototype);
  r.app = app;
  r.canvas = { clientWidth: 1100, clientHeight: 740, width: 1100, height: 740 };
  r.cam = {
    pos: [300, 300, 300],
    yaw: (-3 * Math.PI) / 4,
    pitch: -Math.asin(1 / Math.sqrt(3)),
    speed: 85,
  };
  r.focusTarget = [0, 0, 0];
  r.view();
  return r;
}
function length(h) {
  return Math.hypot(h.tip[0] - h.origin[0], h.tip[1] - h.origin[1]);
}
test("each plane square picks its world plane and tracks the pointer in perspective", () => {
  const r = renderer3d();
  const planes = r.gizmoPlanes(r.gizmoHandles());
  assert.equal(planes.length, 3);
  for (const plane of planes) {
    const [x, y] = [0, 1].map(i => plane.corners.reduce((s, p) => s + p[i] / 4, 0));
    assert.deepEqual(r.gizmoHit(x, y).axes, plane.axes);
    const point = r.rayToPlane(x + 24, y - 12, plane.normal, plane.offset);
    assert.ok(Math.abs(point[plane.normal] - plane.offset) < 1e-5);
    const projected = r.positionToScreen(point);
    assert.ok(Math.hypot(projected[0] - x - 24, projected[1] - y + 12) < 0.001);
  }
});
function angle(a, b) {
  let v = [a.tip[0] - a.origin[0], a.tip[1] - a.origin[1]],
    w = [b.tip[0] - b.origin[0], b.tip[1] - b.origin[1]];
  return (
    (Math.acos(
      Math.max(
        -1,
        Math.min(
          1,
          (v[0] * w[0] + v[1] * w[1]) / (Math.hypot(...v) * Math.hypot(...w)),
        ),
      ),
    ) *
      180) /
    Math.PI
  );
}
function assertGizmoProjection(r) {
  const handles = r.gizmoHandles();
  assert.equal(handles.length, 3);
  for (const h of handles) {
    const p = body.pos.slice();
    p[h.axis] += h.km;
    const projected = r.positionToScreen(p);
    assert.ok(projected && projected.every(Number.isFinite));
    assert.ok(
      Math.hypot(projected[0] - h.tip[0], projected[1] - h.tip[1]) < 1e-7,
      `axis ${h.axis} must follow the world-space axis projection`,
    );
    assert.ok(Number.isFinite(h.km) && h.km > 0);
    assert.ok(
      r.gizmoHit(
        h.endOn ? h.origin[0] : h.tip[0],
        h.endOn ? h.origin[1] : h.tip[1],
      ),
      `axis ${h.axis} must remain clickable`,
    );
  }
  return handles;
}
test("default isometric gizmo projects three orthogonal world axes as three separated 120-degree rays", () => {
  const r = renderer3d(),
    h = assertGizmoProjection(r);
  for (let i = 0; i < 3; i++)
    for (let j = i + 1; j < 3; j++)
      assert.ok(
        Math.abs(angle(h[i], h[j]) - 120) < 0.01,
        `${i}-${j}: ${angle(h[i], h[j])} deg`,
      );
  assert.ok(h.every((handle) => length(handle) > 75 && length(handle) < 140));
});
test("3D gizmo apparent length is invariant to camera zoom, while projected axis geometry stays correct", () => {
  const r = renderer3d(),
    before = assertGizmoProjection(r).map(length);
  for (const delta of [-120, -120, 120, 120, 120]) {
    r.zoom(delta);
    r.view();
    const now = assertGizmoProjection(r).map(length);
    for (let axis = 0; axis < 3; axis++)
      assert.ok(
        Math.abs(before[axis] - now[axis]) < 1e-4,
        `${axis}: ${before[axis]} vs ${now[axis]}`,
      );
  }
  r.focusBody(body);
  r.view();
  assertGizmoProjection(r);
});
test("3D gizmo foreshortens axes toward camera and shows end-on marker instead of fake tilted arrow", () => {
  const r = renderer3d();
  r.cam.pos = [0, -700, 0];
  r.cam.yaw = 0;
  r.cam.pitch = 0;
  r.view();
  const h = assertGizmoProjection(r);
  assert.ok(h[1].endOn, "Y points directly into screen and must be end-on");
  assert.ok(
    length(h[1]) < 0.1,
    "end-on axis must not be drawn as arbitrary diagonal",
  );
  assert.ok(!h[0].endOn && !h[2].endOn);
  const endOn = r.gizmoHit(...h[1].origin);
  assert.equal(endOn?.axis, 1, "end-on point remains draggable");
});
test("2D gizmo hit targets are 84 CSS px, independent of 2D zoom", () => {
  const canvas = { clientWidth: 680, clientHeight: 420 };
  const v = new View2D(canvas, "top", app);
  for (const ppu of [0.05, 1, 10, 300]) {
    v.ppu = ppu;
    const origin = v.screen(body.pos);
    assert.equal(v.findGizmo(origin[0] + GIZMO_SIZE_2D_PX, origin[1]), 0);
    assert.equal(v.findGizmo(origin[0], origin[1] - GIZMO_SIZE_2D_PX), 1);
    assert.equal(v.findGizmo(origin[0] + GIZMO_SIZE_2D_PX / 2, origin[1]), 0);
  }
});

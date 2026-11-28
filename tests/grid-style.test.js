import test from "node:test";
import assert from "node:assert/strict";
import {
  GRID_STYLE_DEFAULTS,
  gridStyle,
  planeGridColor,
  hexRgb,
} from "../src/math.js";
import { Renderer3D } from "../src/render3d.js";

test("plane palette is distinct and field coloring is optional", () => {
  const colors = ["XY", "XZ", "YZ"].map((plane) =>
    planeGridColor(plane, [0, 0, 0], { gridStyle: { brightness: 1 } }),
  );
  assert.equal(new Set(colors.map((c) => c.join())).size, 3);
  assert.deepEqual(colors[0], hexRgb(GRID_STYLE_DEFAULTS.XY));
  assert.deepEqual(
    planeGridColor("XY", [0.2, 0.4, 0.6], {
      gridStyle: { mode: "field", brightness: 1 },
    }),
    [0.2, 0.4, 0.6],
  );
  assert.deepEqual(
    planeGridColor("XY", [0, 0, 0], {
      gridStyle: { XY: "#ffffff", brightness: 2 },
    }),
    [1, 1, 1],
  );
  assert.equal(
    gridStyle({ gridStyle: { width: 4 } }).opacity,
    GRID_STYLE_DEFAULTS.opacity,
  );
});

test("appearance controls change plane colors but never geometry or volume colors", () => {
  const settings = {
    dimX: 100,
    dimY: 100,
    dimZ: 100,
    worldScale: 1,
    lines: 4,
    gridType: "surface",
    amplifier: 0,
    gradientMode: "auto",
    gamma: 1,
  };
  const r = Object.assign(Object.create(Renderer3D.prototype), {
    app: { settings, bodies: [] },
  });
  r.buildGrid();
  const original = Array.from(r.gridData);
  settings.gridStyle = {
    XY: "#ffffff",
    XZ: "#000000",
    YZ: "#ff0000",
    brightness: 0.5,
    width: 6,
    opacity: 0.2,
  };
  r.buildGrid();
  assert.ok(original.some((v, i) => i % 6 >= 3 && v !== r.gridData[i]));
  original.forEach((v, i) => {
    if (i % 6 < 3) assert.equal(r.gridData[i], v);
  });
  settings.gridType = "volume";
  r.buildGrid();
  const volume = Array.from(r.gridData);
  settings.gridStyle = { mode: "field", brightness: 2, width: 1 };
  r.buildGrid();
  assert.deepEqual(Array.from(r.gridData), volume);
});

test("thick plane draw uses physical pixels and resets instance attributes", () => {
  const calls = [],
    locations = { aStart: 0, aColorStart: 1, aEnd: 2, aColorEnd: 3 };
  const gl = new Proxy(
    { getAttribLocation: (_, name) => locations[name] },
    {
      get(target, key) {
        return target[key] ?? ((...args) => calls.push([key, ...args]));
      },
    },
  );
  const r = Object.assign(Object.create(Renderer3D.prototype), {
    gl,
    app: { settings: { gridStyle: { width: 3 } } },
    planeUniforms: { uWidth: "width" },
    canvas: { width: 1600, height: 1000, clientWidth: 800 },
    cam: { pos: [0, 0, 10] },
    focusTarget: [0, 0, 0],
    gridVertexCount: 26,
  });
  r.drawPlaneLines(new Float32Array(16));
  assert.ok(
    calls.some((c) => c[0] === "uniform1f" && c[1] === "width" && c[2] === 6),
  );
  assert.ok(
    calls.some(
      (c) => c[0] === "drawArraysInstanced" && c[3] === 6 && c[4] === 10,
    ),
  );
  for (const loc of Object.values(locations))
    assert.deepEqual(
      calls
        .filter((c) => c[0] === "vertexAttribDivisor" && c[1] === loc)
        .map((c) => c[2]),
      [1, 0],
    );
});

test("Full shader can filter directions and minor lines without changing planes", () => {
  const settings = {
    dimX: 100,
    dimY: 100,
    dimZ: 100,
    worldScale: 1,
    lines: 8,
    gridType: "volume",
    amplifier: 0,
    gradientMode: "auto",
    gamma: 1,
  };
  const r = Object.assign(Object.create(Renderer3D.prototype), {
    app: { settings, bodies: [] },
  });
  r.buildGrid();
  const count = r.gridData.length;
  settings.volumeStyle = { axes: "x" };
  r.buildGrid();
  assert.equal(r.gridData.length, count / 3);
  settings.volumeStyle = { minor: 0 };
  r.buildGrid();
  assert.ok(r.gridData.length < count);
  settings.volumeStyle = { density: 2 };
  r.buildGrid();
  assert.ok(r.gridData.length < count);
  settings.volumeStyle = {
    mode: "solid",
    color: "#ffffff",
    brightness: 0.5,
    minor: 1,
  };
  r.buildGrid();
  for (let i = 3; i < r.gridData.length; i += 6)
    assert.equal(r.gridData[i], 0.5);
  settings.gridType = "surface";
  r.buildGrid();
  const planes = Array.from(r.gridData);
  settings.volumeStyle = { axes: "z", minor: 0, brightness: 2, width: 4 };
  r.buildGrid();
  assert.deepEqual(Array.from(r.gridData), planes);
});

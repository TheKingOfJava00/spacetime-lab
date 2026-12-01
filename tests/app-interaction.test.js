import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { View2D } from "../src/render2d.js";
import { instrumentGeometry, hitVelocityArrow } from "../src/instruments.js";
import { initialMotion, setInitialMotion } from "../src/simulation.js";
import { Renderer3D } from "../src/render3d.js";
import { PLANET_MATERIALS, planetMaterialIndex } from "../src/objectShaders.js";
import { sceneCommands, nextScriptName, sceneScriptSuggestions } from "../src/sceneScript.js";
import { createTelescope, telescopeOptics, telescopeOrientation } from "../src/telescope.js";
import {
  massFromBody,
  parseLocale,
  fmt,
  visualDisplacement,
} from "../src/physics.js";
import {
  SCALE_RING_PX,
  GRID_STYLE_DEFAULTS,
  gridStyle,
  VOLUME_STYLE_DEFAULTS,
  volumeStyle,
  timeColor,
} from "../src/math.js";

const source = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
function makeApplication() {
  const callbacks = [],
    elements = new Map();
  const document = {
    querySelectorAll() {
      return [];
    },
    getElementById(id) {
      if (!elements.has(id))
        elements.set(id, {
          classList: { toggle() {}, add() {} },
          textContent: "",
          style: {},
          handlers: {},
          addEventListener(event, handler) {
            this.handlers[event] = handler;
          },
        });
      return elements.get(id);
    },
  };
  const code = source
    .slice(0, source.search(/try\s*\{\s*window\.app\s*=/))
    .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?/gm, "");
  const Application = runInNewContext(code + "\nApplication", {
    document,
    SCALE_RING_PX,
    GRID_STYLE_DEFAULTS,
    VOLUME_STYLE_DEFAULTS,
    volumeStyle,
    timeColor,
    gridStyle,
    parseLocale,
    fmt,
    massFromBody,
    visualDisplacement,
    instrumentGeometry,
    hitVelocityArrow,
    initialMotion,
    setInitialMotion,
    createTelescope,
    PLANET_MATERIALS,
    planetMaterialIndex,
    sceneCommands,
    nextScriptName,
    requestAnimationFrame: (f) => callbacks.push(f),
  });
  const app = Object.assign(Object.create(Application.prototype), {
    settings: { dimX: 100, dimY: 200, dimZ: 300, worldScale: 1, lines: 16 },
    keys: new Set(),
    bodies: [],
    updateInspector() {},
    updateObjectList() {},
    focus3d() {},
    invalidate() {},
    notify() {},
    toggleMenu() {},
    syncQuickPanels() {},
  });
  return { app, callbacks, elements };
}

test("hiding a selected body removes its viewport targets while keeping its gravitational field", () => {
  const { app } = makeApplication();
  const body = { id: "star1", kind: "star", pos: [0, 0, 0], diameter: 100, gravityG: 20 };
  app.bodies.push(body);
  app.selection = { type: "body", id: body.id };
  const field = () => visualDisplacement([100, 0, 0], app.bodies, 1e5);
  const before = field();
  const view = Object.assign(Object.create(View2D.prototype), { app, ppu: 1, screen: pos => pos });
  Object.assign(app.settings, { worldScale: 1, minimumPixels: 10 });
  app.toggleSceneVisibility(body.id);
  assert.equal(view.findObject(0, 0), null);
  assert.equal(app.selectedTransformTarget(), null);
  assert.ok(before[0] < 0);
  assert.deepEqual(field(), before);
  app.toggleSceneVisibility(body.id);
  assert.equal(view.findObject(0, 0), body);
  assert.equal(app.selectedTransformTarget(), body);
});

test("telescope placement, selection and removal use the scene instrument workflow", () => {
  const { app } = makeApplication();
  app.telescopes = [];
  app.clocks = [];
  app.rulers = [];
  app.lasers = [];
  app.activeTool = "telescope";
  app.handleToolClick([10, 20, 30]);
  const [telescope] = app.telescopes;
  assert.equal(app.activeTool, "select");
  assert.equal(app.selection.type, "telescope");
  assert.equal(app.selectedTransformTarget(), telescope);
  app.select(null);
  app.selectSceneItem(telescope.id);
  assert.equal(app.selectedTransformTarget(), telescope);
  app.select({ type: "telescope", id: telescope.id, endpoint: "aim" });
  const aim = app.selectedTransformTarget();
  aim.commit([10, 20, 40]);
  assert.equal(telescopeOrientation(telescope).pitch, Math.PI / 2);
  aim.commit(telescope.pos.slice());
  assert.equal(telescopeOrientation(telescope).pitch, Math.PI / 2);
  assert.equal(app.removeSceneItem(telescope.id), true);
  assert.equal(app.telescopes.length, 0);
  assert.equal(app.selection, null);
});

test("telescope aims from its own position and higher magnification narrows the field", () => {
  const telescope = createTelescope([10, 20, 30], [{ pos: [20, 20, 30] }]);
  assert.deepEqual(telescopeOrientation(telescope), { yaw: Math.PI / 2, pitch: 0 });
  const initial = telescopeOptics(telescope);
  const stronger = telescopeOptics({ ...telescope, eyepiece: telescope.eyepiece / 2 });
  assert.equal(stronger.magnification, initial.magnification * 2);
  assert.ok(stronger.fov < initial.fov);
});

test("asteroid placement creates a selectable body with the usual spherical mass", () => {
  const { app } = makeApplication();
  app.activeTool = "asteroid";
  app.handleToolClick([2, 3, 4]);
  const body = app.selectedBody();
  assert.equal(body.kind, "asteroid");
  assert.equal(app.activeTool, "select");
  assert.ok(massFromBody(body) > 0);
  assert.equal(massFromBody(body), massFromBody({ ...body, kind: "planet" }));
});

test("new planets pick one of eight shaders and surface edits preserve their physics", () => {
  const { app } = makeApplication();
  assert.equal(new Set(PLANET_MATERIALS.map(material => material.id)).size, 8);
  app.activeTool = "planet";
  app.handleToolClick([2, 3, 4]);
  const planet = app.selectedBody();
  assert.ok(planetMaterialIndex(planet.material) >= 0);
  const mass = massFromBody(planet);
  const other = PLANET_MATERIALS.find(material => material.id !== planet.material);
  app.editSelected({ matches: () => true, dataset: { edit: "material" }, value: other.id });
  assert.equal(planet.material, other.id);
  assert.equal(app.dirty2d, true);
  assert.equal(massFromBody(planet), mass);
});

test("scene scripts create, configure and delete objects across runs", () => {
  const { app } = makeApplication();
  app.runSceneScript(`
    create.planet();
    creat.bhole();
    create.star();
    create.asteroid();
    planet1.name(Earth);
    earth.radius(12500);
    EARTH.position(33, 34, -3.5);
    Earth.velocity(-0,5);
    earth.speed(4000);
    earth.motion_vector(0, 3, 4);
    delete.bhole1;
  `);
  const [planet, star, asteroid] = app.bodies;
  assert.throws(() => app.runSceneScript("earth.vecolity(25);"), /Nepoznato svojstvo/);
  assert.throws(() => app.runSceneScript("planet1.radius(1);"), /planet1 ne postoji/);
  assert.equal(planet.name, "Earth");
  assert.equal(planet.scriptName, "earth");
  assert.equal(star.name, "star1");
  assert.equal(asteroid.name, "asteroid1");
  assert.equal(planet.diameter, 25000);
  assert.deepEqual(Array.from(planet.pos), [33, 34, -3.5]);
  assert.deepEqual(Array.from(planet.velocity), [0, 2400, 3200]);
  assert.equal(planet.acceleration, -0.5);
  assert.ok(planet.showVelocity);
  assert.throws(() => app.runSceneScript("create.planet();\nplanet1.position(1,2);\ncreate.star();"), /Linija 2/);
  assert.equal(app.bodies.length, 4);
  assert.equal(app.bodies.at(-1).name, "planet1");
  app.runSceneScript("delete.EARTH(); create.planet(); planet2.radius(10);");
  assert.equal(app.bodies.at(-1).name, "planet2");
  assert.equal(app.bodies.at(-1).diameter, 20);
  assert.throws(() => app.runSceneScript("planet1.name(PLANET2);"), /već pripada drugom telu/);

  app.runSceneScript("create.asteroid(); create.asteroid(); delete.asteroid3;");
  app.activeTool = "asteroid";
  app.handleToolClick([5, 6, 7]);
  assert.equal(app.bodies.at(-1).name, "asteroid3");
  app.runSceneScript("asteroid3.radius(15);");
  assert.equal(app.bodies.at(-1).diameter, 30);
  app.runSceneScript("asteroid3.radius(1.250,5); asteroid3.speed(5,25); asteroid3.position(5.000.000; 5,25; -1.250,5);");
  const localized = app.bodies.at(-1);
  assert.equal(localized.diameter, 2501);
  assert.equal(Math.hypot(...localized.velocity), 5.25);
  assert.deepEqual(Array.from(localized.pos), [5000000, 5.25, -1250.5]);
  const later = "create.star();\ncreate.planet();\nplanet3.radius(-1);\ncreate.star();";
  assert.throws(() => app.runSceneScript(later, 2), /Linija 3/);
  assert.equal(app.bodies.at(-1).name, "planet3");
  assert.equal(app.bodies.filter(body => body.kind === "star").length, 1);
});

test("console marks the last complete row and resumes a partial row without repeating commands", () => {
  const { app } = makeApplication();
  app.select = () => {};
  const frames = [];
  const element = () => ({
    children: [], dataset: {}, style: {}, events: {}, attributes: {}, classes: new Set(),
    scrollLeft: 0, scrollTop: 0, clientWidth: 300, clientHeight: 100, offsetHeight: 18,
    appendChild(child) { this.children.push(child); },
    addEventListener(name, listener) { this.events[name] = listener; },
    setAttribute(name, value) { this.attributes[name] = value; },
    get classList() {
      return { add: name => this.classes.add(name), remove: name => this.classes.delete(name),
        toggle: (name, on) => on ? this.classes.add(name) : this.classes.delete(name) };
    },
  });
  const input = element(), gutter = element(), code = element(), status = element(), run = element();
  code.parentElement = element();
  const nodes = { sceneScriptInput: input, sceneScriptLines: gutter, sceneScriptText: code,
    sceneScriptStatus: status, runSceneScript: run };
  const editorSource = readFileSync(new URL("../src/sceneScriptEditor.js", import.meta.url), "utf8");
  const setupEditor = runInNewContext(editorSource.replace("export function", "function") + "\nsetupSceneScriptEditor", {
    document: { createElement: element },
    ResizeObserver: class { observe() {} },
    requestAnimationFrame: callback => frames.push(callback),
  });
  const sourceRows = ["create.star();", "create.planet(); create.bad();", "create.asteroid();"];
  input.value = sourceRows.join("\n");
  setupEditor({ querySelector: selector => nodes[selector.slice(1)] },
    (source, offset) => app.executeSceneScript(source, 1, offset));
  const marker = () => gutter.children.findIndex(row => row.attributes["aria-pressed"] === "true") + 1;
  const shades = () => code.children.map(row => row.classes.has("executed"));
  const flush = () => { while (frames.length) frames.shift()(); };
  run.events.click();
  frames.shift()();
  assert.equal(marker(), 1);
  assert.deepEqual(shades(), [true, false, false]);
  flush();
  assert.match(status.textContent, /Linija 2/);
  assert.equal(marker(), 1);
  assert.deepEqual(shades(), [true, false, false]);
  run.events.click();
  flush();
  assert.equal(app.bodies.length, 2);

  input.value = input.value.replace("; create.bad()", ";planet1.radius(500)");
  input.events.input();
  run.events.click();
  flush();
  assert.equal(marker(), 3);
  assert.deepEqual(shades(), [true, true, true]);
  assert.equal(app.bodies.length, 3);
  assert.equal(app.bodies[1].diameter, 1000);
  run.events.click();
  flush();
  assert.equal(status.textContent, "Nema preostalih komandi.");
  assert.equal(app.bodies.length, 3);
  input.value += "\ncreate.star();";
  input.events.input();
  run.events.click();
  flush();
  assert.equal(marker(), 4);
  assert.equal(app.bodies.at(-1).scriptName, "star2");
});

test("script suggestions follow command context and preserve text after the cursor", () => {
  const suggest = (text, caret = text.length) => sceneScriptSuggestions(text, caret, []);
  assert.equal(suggest("cre").options[0].text, "create.");
  assert.equal(suggest("create.pla").options[0].text, "planet()");
  assert.deepEqual(suggest("create.planet();", 10).options[0], {
    label: "planet()", text: "planet", cursor: 6,
  });
  assert.equal(suggest("create.planet();\npla").options[0].text, "planet1.");
  assert.equal(suggest("create.planet();\nplanet1.name(New Earth);\nNew ea").options[0].text, "new earth.");
  const radius = suggest("planet1.rad").options[0];
  assert.equal(suggest("planet1.s").options[0].text, "speed()");
  assert.equal(suggest("planet1.na").options[0].text, "name()");
  assert.deepEqual(suggest("planet1.ve").options.map(option => option.text), ["velocity()"]);
  assert.equal(radius.text, "radius()");
  assert.equal(radius.cursor, 7);
  assert.equal(suggest("planet1.position(0; cre"), null);
  assert.equal(suggest("// cre"), null);
});

test("viewport shortcuts switch modes and independently toggle planes without repeating", () => {
  const { app } = makeApplication();
  app.mode = "2d";
  app.setMode = (mode) => {
    app.mode = mode;
  };
  const event = (code, extra = {}) => ({
    code,
    target: { closest: () => null },
    preventDefault() {
      this.prevented = true;
    },
    ...extra,
  });
  assert.equal(
    app.handleViewportShortcut(event("Digit1", { shiftKey: true })),
    false,
  );
  const tab = event("Tab");
  assert.equal(app.handleViewportShortcut(tab), true);
  assert.equal(tab.prevented, true);
  assert.equal(app.mode, "3d");
  app.handleViewportShortcut(event("Tab", { repeat: true }));
  assert.equal(app.mode, "3d");
  app.handleViewportShortcut(event("Digit1", { shiftKey: true }));
  assert.equal(app.settings.gridType, "volume");
  app.handleViewportShortcut(event("Digit2", { shiftKey: true }));
  assert.equal(app.settings.gridType, "surface");
  for (const [index, plane] of ["XY", "XZ", "YZ"].entries()) {
    app.handleViewportShortcut(event(`Digit${index + 1}`, { ctrlKey: true }));
    assert.equal(app.settings.planeVisibility[plane], false);
    app.handleViewportShortcut(
      event(`Digit${index + 1}`, { ctrlKey: true, repeat: true }),
    );
    assert.equal(app.settings.planeVisibility[plane], false);
    app.handleViewportShortcut(event(`Numpad${index + 1}`, { ctrlKey: true }));
    assert.equal(app.settings.planeVisibility[plane], true);
  }
  for (const extra of [
    { target: { closest: () => ({}) } },
    { altKey: true },
    { metaKey: true },
    { ctrlKey: true },
    { shiftKey: true },
  ])
    assert.equal(app.handleViewportShortcut(event("Tab", extra)), false);
  assert.equal(app.handleViewportShortcut(event("Digit1")), false);
  assert.equal(
    app.handleViewportShortcut(
      event("Digit1", { ctrlKey: true, shiftKey: true }),
    ),
    false,
  );
  app.handleViewportShortcut(event("Tab"));
  assert.equal(app.mode, "2d");
});

test("time gradient controls maintain a valid range and apply to both shaders", () => {
  const { app, elements } = makeApplication();
  Object.assign(app.settings, {
    gradientMode: "auto",
    gamma: 1,
    sensitivity: 1e9,
  });
  app.setupTimeGradient();
  const low = elements.get("timeLow"),
    high = elements.get("timeHigh");
  low.handlers.input({ target: { value: "0.8" } });
  high.handlers.input({ target: { value: "0.2" } });
  assert.ok(app.settings.timeLow < app.settings.timeHigh);
  assert.match(
    elements.get("timeGradientPreview").style.background,
    /linear-gradient/,
  );
  elements.get("applyTimeColors").handlers.click();
  assert.equal(app.settings.gridStyle.mode, "field");
  assert.equal(app.settings.volumeStyle.mode, "field");
  assert.equal(elements.get("gridStyleMode").value, "field");
  elements.get("resetTimeColors").handlers.click();
  assert.equal(app.settings.timeLow, 0);
  assert.equal(app.settings.timeHigh, 1);
});

test("grid shader controls apply immediately and reset to the shared defaults", () => {
  const { app, elements } = makeApplication();
  let updates = 0;
  app.invalidate = () => updates++;
  app.setupGridStyle();
  const width = elements.get("gridStylewidth"),
    color = elements.get("gridColorXY");
  width.value = "4.5";
  width.handlers.input();
  color.value = "#123456";
  color.handlers.input();
  assert.equal(app.settings.gridStyle.width, 4.5);
  assert.equal(app.settings.gridStyle.XY, "#123456");
  assert.equal(elements.get("gridValuewidth").textContent, "4,5");
  elements.get("resetGridStyle").handlers.click();
  assert.equal(app.settings.gridStyle.width, GRID_STYLE_DEFAULTS.width);
  assert.equal(color.value, GRID_STYLE_DEFAULTS.XY);
  assert.equal(updates, 3);
});

test("Delete removes each selected object and leaves editable fields and grid nodes alone", () => {
  for (const type of ["body", "clock", "ruler"]) {
    const { app } = makeApplication();
    app.clocks = [{ id: "c" }];
    app.rulers = [{ id: "r", a: [0, 0, 0], b: [1, 0, 0] }];
    app.bodies = [{ id: "b", name: "Planeta" }];
    app.selection = {
      type,
      id: { body: "b", clock: "c", ruler: "r" }[type],
      endpoint: "a",
    };
    const event = {
      key: "Delete",
      target: { closest: () => true },
      preventDefault() {
        this.prevented = true;
      },
    };
    assert.equal(app.handleSelectionDelete(event), false);
    assert.equal(app.bodies.length + app.clocks.length + app.rulers.length, 3);
    event.target.closest = () => null;
    event.repeat = true;
    assert.equal(app.handleSelectionDelete(event), true);
    assert.equal(app.bodies.length + app.clocks.length + app.rulers.length, 3);
    event.repeat = false;
    assert.equal(app.handleSelectionDelete(event), true);
    assert.equal(event.prevented, true);
    assert.equal(app.selection, null);
    assert.equal(app.bodies.length + app.clocks.length + app.rulers.length, 2);
    app.selection = { type: "node", pos: [0, 0, 0] };
    assert.equal(app.handleSelectionDelete(event), false);
  }
});

test("Full shader controls preserve plane settings and each shader resets independently", () => {
  const { app, elements } = makeApplication();
  app.setupGridStyle();
  const width = elements.get("gridStylewidth");
  width.value = "4";
  width.handlers.input();
  const full = elements.get("volumeStylewidth");
  full.value = "2";
  full.handlers.input();
  assert.equal(app.settings.gridStyle.width, 4);
  assert.equal(app.settings.volumeStyle.width, 2);
  app.setGridType("volume");
  assert.equal(app.settings.gridType, "volume");
  elements.get("resetVolumeStyle").handlers.click();
  assert.equal(app.settings.volumeStyle.width, 1);
  assert.equal(app.settings.gridStyle.width, 4);
  app.setGridType("surface");
  assert.equal(app.settings.gridType, "surface");
  elements.get("resetGridStyle").handlers.click();
  assert.equal(app.settings.gridStyle.width, GRID_STYLE_DEFAULTS.width);
  assert.equal(app.settings.volumeStyle.width, 1);
});

test("3D clicks place all body types, a clock and both ruler endpoints", () => {
  const { app, elements } = makeApplication(),
    handlers = new Map();
  app.mode = "3d";
  app.clocks = [];
  app.rulers = [];
  app.snap2d = true;
  app.select = (selection) => {
    app.selection = selection;
  };
  let point = [10, 20, 0];
  const canvas = {
    setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    addEventListener: (name, fn) => handlers.set(name, fn),
  };
  app.glView = { findPlacementPoint: () => ({ pos: point }) };
  elements.set("canvas3d", canvas);
  app.attach3d();
  const click = () =>
    handlers.get("pointerdown")({
      button: 0,
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });
  for (const kind of ["planet", "star", "blackhole"]) {
    app.activeTool = kind;
    click();
    assert.equal(app.bodies.at(-1).kind, kind);
    assert.deepEqual(app.bodies.at(-1).pos, point);
    assert.equal(app.activeTool, "select");
  }
  app.activeTool = "clock";
  click();
  assert.deepEqual(app.clocks[0].pos, point);
  assert.equal(app.selection.type, "clock");
  app.activeTool = "ruler";
  click();
  assert.equal(app.rulers.length, 1);
  assert.equal(app.activeTool, "ruler");
  assert.equal(app.rulers[0].b, null);
  point = [80, 90, 0];
  click();
  assert.deepEqual(app.rulers[0].b, point);
  assert.equal(app.activeTool, "select");
  assert.equal(app.selection.type, "ruler");
});

test("star light controls enable ray shadows and retain numeric intensity", () => {
  const { app } = makeApplication();
  app.createAt([0, 0, 0], "star");
  const star = app.bodies[0];
  assert.equal(star.rayTracing, true);
  assert.equal(star.lightIntensity, 1);
  app.editSelected({
    matches: () => true,
    dataset: { edit: "rayTracing" },
    checked: false,
  });
  assert.equal(star.rayTracing, false);
  app.editSelected({
    matches: () => true,
    dataset: { edit: "lightIntensity" },
    value: "2,5",
  });
  assert.equal(star.lightIntensity, 2.5);
});

test("laser placement, width editing, inspector and Delete share scene state", () => {
  const { app } = makeApplication();
  app.clocks = [];
  app.rulers = [];
  app.lasers = [];
  app.activeTool = "laser";
  app.handleToolClick([0, 0, 0]);
  assert.equal(app.lasers.length, 1);
  assert.equal(app.activeTool, "laser");
  app.handleToolClick([0, 0, 0]);
  assert.equal(app.lasers[0].b, null);
  app.handleToolClick([100, 0, 0]);
  assert.equal(app.activeTool, "select");
  assert.equal(app.selection.endpoint, "b");
  app.editSelected({ dataset: { edit: "laserWidth" }, value: "2.5" });
  assert.equal(app.lasers[0].width, 2.5);
  Object.getPrototypeOf(app).updateInspector.call(app);
  const event = {
    key: "Delete",
    target: { closest: () => null },
    preventDefault() {},
  };
  assert.equal(app.handleSelectionDelete(event), true);
  assert.equal(app.lasers.length, 0);
  assert.equal(app.selection, null);
});

test("right mouse controls the camera and never opens tools", () => {
  for (const mode of ["2d", "3d"]) {
    const { app, elements } = makeApplication();
    const handlers = new Map();
    const canvas = {
      setPointerCapture() {},
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
      addEventListener: (name, handler) => handlers.set(name, handler),
    };
    let opened = 0,
      rotated = 0;
    app.toggleMenu = (open) => {
      if (open) opened++;
    };
    app.glView = {
      orient() {
        rotated++;
      },
    };
    const view = { canvas, pan: [0, 0], ppu: 1 };
    elements.set("canvas3d", canvas);
    if (mode === "2d") app.attach2d(view);
    else app.attach3d();
    const fire = (type, x = 100) =>
      handlers.get(type)({
        type,
        button: 2,
        pointerId: 1,
        clientX: x,
        clientY: 100,
      });
    fire("pointerdown");
    fire("pointermove", 102);
    fire("pointerup", 102);
    assert.equal(opened, 0);
    assert.equal(rotated, mode === "3d" ? 1 : 0);
    assert.equal(view.pan[0], mode === "2d" ? -2 : 0);
    fire("pointerdown");
    fire("pointermove", 130);
    fire("pointermove", 100);
    fire("pointerup");
    assert.equal(
      opened,
      0,
      "returning to the start after a drag is not a click",
    );
    if (mode === "3d") assert.equal(rotated, 3);
    fire("pointerdown");
    fire("pointercancel");
    fire("pointerup");
    assert.equal(opened, 0);
  }
});

test("clock and individual ruler endpoints move with the gizmo in both views", () => {
  for (const mode of ["2d", "3d"])
    for (const target of ["clock", "a", "b", "laser-a", "laser-b"]) {
      const { app, elements } = makeApplication(),
        handlers = new Map();
      app.mode = mode;
      app.activeTool = "select";
      app.transformMode = "move";
      app.clocks = [{ id: "clock", pos: [10, 20, 30] }];
      app.rulers = [{ id: "ruler", a: [40, 50, 60], b: [70, 80, 90] }];
      app.lasers = [
        { id: "laser", a: [40, 50, 60], b: [70, 80, 90], width: 1.2 },
      ];
      app.selection = target.startsWith("laser-")
        ? { type: "laser", id: "laser", endpoint: target.at(-1) }
        : target === "clock"
          ? { type: "clock", id: "clock" }
          : { type: "ruler", id: "ruler", endpoint: target };
      const canvas = {
        setPointerCapture() {},
        getBoundingClientRect: () => ({ left: 0, top: 0 }),
        addEventListener: (event, fn) => handlers.set(event, fn),
      };
      const view = {
        canvas,
        kind: "top",
        ppu: 1,
        screen: () => [100, 100],
        findGizmo: () => 0,
      };
      app.views = { top: view };
      app.glView = {
        positionToScreen: () => [100, 100],
        gizmoHit: () => ({
          axis: 0,
          origin: [100, 100],
          tip: [196, 100],
          km: 96,
        }),
      };
      elements.set("canvas3d", canvas);
      const original = structuredClone({
        clocks: app.clocks,
        rulers: app.rulers,
        lasers: app.lasers,
      });
      if (mode === "2d") app.attach2d(view);
      else app.attach3d();
      const event = (x) => ({
        clientX: x,
        clientY: 100,
        button: 0,
        pointerId: 1,
      });
      handlers.get("pointerdown")(event(140));
      handlers.get("pointermove")(event(164));
      handlers.get("pointerup")({ ...event(164), type: "pointerup" });
      const point = app.selectedTransformTarget().pos;
      const start =
        target === "clock"
          ? original.clocks[0].pos
          : target.startsWith("laser-")
            ? original.lasers[0][target.at(-1)]
            : original.rulers[0][target];
      assert.equal(point[0], start[0] + 24);
      assert.equal(point[1], start[1]);
      assert.equal(point[2], start[2]);
      if (target === "clock") assert.deepEqual(app.rulers, original.rulers);
      else if (target.startsWith("laser-")) {
        const other = target.at(-1) === "a" ? "b" : "a";
        assert.deepEqual(app.lasers[0][other], original.lasers[0][other]);
        assert.deepEqual(app.rulers, original.rulers);
      } else {
        assert.deepEqual(app.clocks, original.clocks);
        assert.deepEqual(
          app.rulers[0][target === "a" ? "b" : "a"],
          original.rulers[0][target === "a" ? "b" : "a"],
        );
      }
    }
});

test("unit scale preserves physical framing, picking and projection in every view", () => {
  const { app, elements } = makeApplication();
  app.settings.worldScale = 1e7;
  app.settings.minimumPixels = 16;
  const body = { id: "body", pos: [2e8, 0, 0], diameter: 1e8 };
  app.bodies = [body];
  app.selection = { type: "body", id: body.id };
  const originalBody = structuredClone(body);
  const canvas = { clientWidth: 900, clientHeight: 600 };
  app.views = Object.fromEntries(
    ["top", "front", "left"].map((kind) => {
      const view = new View2D(canvas, kind, app);
      view.pan = [3, -2];
      view.ppu = 2;
      return [kind, view];
    }),
  );
  app.glView = Object.assign(Object.create(Renderer3D.prototype), {
    app,
    canvas,
    cam: { pos: [20, -100, 0], yaw: 0, pitch: 0, speed: 85 },
    focusTarget: [20, 0, 0],
    gridReach: 500,
    gridUploaded: true,
  });
  const gl = app.glView;
  gl.view();
  const original2d = Object.values(app.views).map((v) => v.screen(body.pos));
  const original3d = gl.positionToScreen(body.pos).slice(0, 2);
  const initialRadius = gl.visualRadius(body) * app.settings.worldScale;
  const close = (a, b) =>
    assert.ok(
      Math.abs(a - b) < 1e-5 * Math.max(1, Math.abs(b)),
      `${a} != ${b}`,
    );
  for (const value of [1, 1e15, 1e7]) {
    app.commitSceneSetting("worldScale", { value: String(value) });
    gl.view();
    assert.equal(app.settings.worldScale, value);
    assert.equal(
      elements.get("worldScale").value,
      elements.get("footerWorldScale").value,
    );
    Object.values(app.views).forEach((v, i) => {
      v.screen(body.pos).forEach((n, j) => close(n, original2d[i][j]));
      assert.equal(v.findObject(...v.screen(body.pos)), body);
    });
    gl.positionToScreen(body.pos)
      .slice(0, 2)
      .forEach((n, i) => close(n, original3d[i]));
    close(gl.visualRadius(body) * value, initialRadius);
    // The body remains between the near and far clipping planes.
    const p = body.pos.map((n, i) => n / value - gl.cam.pos[i]),
      m = gl.lastVP;
    const z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    assert.ok(z / w >= -1 && z / w <= 1);
    assert.equal(gl.hitTest(...original3d), body);
    assert.equal(gl.cam.speed, 85);
    assert.deepEqual(body, originalBody);
  }
  const previous = app.settings.worldScale;
  for (const value of ["0", "-1", "abc"]) {
    app.commitSceneSetting("worldScale", { value });
    assert.equal(app.settings.worldScale, previous);
  }
});

test("scale handles follow the resize and crossing the centre does not grow the body", () => {
  const { app } = makeApplication();
  const body = { id: "test", diameter: 40, mass: 100 };
  app.bodies = [body];
  app.selection = { id: body.id, type: "body" };
  app.views = { top: { drag: { type: "scale" } } };
  app.setTransformMode("scale");
  assert.ok(app.beginScale(0, SCALE_RING_PX, [0, 0]));
  app.moveScale(0, 2 * SCALE_RING_PX);
  assert.equal(app.scaleRingState().radius, 2 * SCALE_RING_PX);
  assert.match(app.scaleRingState().label, /80 km/);
  assert.equal(app.beginScale(SCALE_RING_PX, 0, [0, 0]), false);
  app.moveScale(0, -SCALE_RING_PX);
  assert.equal(body.diameter, 0.000001);
  app.finishScale(true);
  assert.equal(body.diameter, 40);
  assert.equal(body.mass, 100);
  assert.equal(app.views.top.drag, null);
  app.moveScale(0, 3 * SCALE_RING_PX);
  assert.equal(body.diameter, 40);
  assert.ok(app.beginScale(SCALE_RING_PX, 0, [0, 0]));
  app.moveScale(2 * SCALE_RING_PX, 0);
  app.finishScale();
  assert.equal(body.diameter, 80);
  assert.equal(app.scaleRingState().radius, SCALE_RING_PX);
});

test("2D and 3D pointer handlers commit on release and restore on interruption", () => {
  for (const mode of ["2d", "3d"])
    for (const ending of ["pointerup", "pointercancel", "lostpointercapture"]) {
      const { app, elements } = makeApplication(),
        handlers = new Map();
      const canvas = {
        clientWidth: 600,
        clientHeight: 400,
        setPointerCapture() {},
        getBoundingClientRect: () => ({ left: 0, top: 0 }),
        addEventListener: (event, handler) => handlers.set(event, handler),
      };
      const body = { id: "body", diameter: 40, mass: 100, pos: [0, 0, 0] };
      app.bodies = [body];
      app.selection = { type: "body", id: body.id };
      app.mode = mode;
      app.activeTool = "select";
      const view = new View2D(canvas, "top", app);
      app.views = { top: view };
      app.glView = {
        positionToScreen: () => [300, 200],
        zoom() {
          assert.fail("Zoom during scaling");
        },
      };
      elements.set("canvas3d", canvas);
      app.setTransformMode("scale");
      if (mode === "2d") app.attach2d(view);
      else app.attach3d();
      const event = (type, x = 300 + SCALE_RING_PX, y = 200, button = 0) => ({
        type,
        clientX: x,
        clientY: y,
        button,
        pointerId: 1,
        preventDefault() {},
      });
      handlers.get("pointerdown")(event("pointerdown"));
      assert.ok(app.scaleDrag);
      // A second mouse button or wheel must not replace the active resize.
      handlers.get("pointerdown")(event("pointerdown", 300, 200, 2));
      const ppu = view.ppu;
      handlers.get("wheel")({ ...event("wheel"), deltaY: -100 });
      assert.equal(view.ppu, ppu);
      handlers.get("pointermove")(
        event("pointermove", 300 + 2 * SCALE_RING_PX),
      );
      assert.equal(body.diameter, 80);
      handlers.get(ending)(event(ending));
      assert.equal(app.scaleDrag, null);
      assert.equal(body.diameter, ending === "pointerup" ? 80 : 40);
      assert.equal(body.mass, ending === "pointerup" ? null : 100);
      handlers.get("pointermove")(
        event("pointermove", 300 + 3 * SCALE_RING_PX),
      );
      assert.equal(body.diameter, ending === "pointerup" ? 80 : 40);
    }
});
test("reset in a maximized 2D view waits for layout and keeps hidden views fit-able", () => {
  const { app, callbacks } = makeApplication();
  app.mode = "2d";
  const top = new View2D({ clientWidth: 640, clientHeight: 400 }, "top", app);
  const front = new View2D({ clientWidth: 0, clientHeight: 0 }, "front", app);
  top.drag = { type: "pan" };
  top.snapHover = { pos: [0, 0, 0] };
  app.views = { top, front };
  app.clearScene();
  callbacks.forEach((f) => f());
  assert.equal(top.drag, null);
  assert.equal(top.snapHover, null);
  assert.ok(top.ppu > 0);
  assert.equal(front.hasFitted, false);
  assert.ok(front.ppu > 0);
  Object.assign(front.canvas, { clientWidth: 300, clientHeight: 400 });
  front.fit();
  assert.ok(front.hasFitted && Number.isFinite(front.ppu) && front.ppu > 0);
  assert.ok(front.findNode(...front.screen(front.gridNodes()[10].display)));
});
test("scale ring resizes the diameter and cancellation restores the body", () => {
  const { app } = makeApplication();
  const body = { id: "test", diameter: 40, mass: 100 };
  app.bodies = [body];
  app.selection = { id: body.id, type: "body" };
  app.setTransformMode("scale");
  assert.ok(app.beginScale(SCALE_RING_PX, 0, [0, 0]));
  app.moveScale(2 * SCALE_RING_PX, 0);
  assert.equal(body.diameter, 80);
  assert.equal(body.mass, null);
  app.finishScale(true);
  assert.equal(body.diameter, 40);
  assert.equal(body.mass, 100);
});

test("returning scale to its starting diameter restores the original explicit mass", () => {
  const { app } = makeApplication();
  const body = {
    id: "test",
    kind: "planet",
    diameter: 40,
    mass: 100,
    gravityG: 1,
  };
  app.bodies = [body];
  app.selection = { id: body.id, type: "body" };
  app.setTransformMode("scale");
  app.beginScale(SCALE_RING_PX, 0, [0, 0]);
  app.moveScale(2 * SCALE_RING_PX, 0);
  assert.equal(body.mass, null);
  app.moveScale(SCALE_RING_PX, 0);
  app.finishScale();
  assert.equal(body.diameter, 40);
  assert.equal(body.mass, 100);
  app.resizeBody(body, 1e200);
  assert.equal(body.diameter, 40);
});
test("scale and a manually entered diameter produce identical body geometry", () => {
  const { app } = makeApplication();
  app.settings.worldScale = 1e7;
  app.settings.minimumPixels = 16;
  const body = {
    id: "planet",
    kind: "planet",
    diameter: 12742,
    gravityG: 1,
    pos: [0, 0, 0],
    mass: 1e25,
  };
  const manual = { ...body, id: "manual" };
  app.bodies = [body, manual];
  app.selection = { type: "body", id: body.id };
  const canvas = { clientWidth: 900, clientHeight: 600 };
  const top = new View2D(canvas, "top", app);
  const renderer = Object.assign(Object.create(Renderer3D.prototype), {
    app,
    canvas,
    cam: { pos: [0, -100, 0], yaw: 0, pitch: 0 },
    focusTarget: [0, 0, 0],
  });
  const original = body.diameter;
  app.setTransformMode("scale");
  assert.ok(app.beginScale(SCALE_RING_PX, 0, [0, 0]));
  app.moveScale(2 * SCALE_RING_PX, 0);
  assert.equal(body.diameter, 2 * original);
  app.finishScale();
  app.setTransformMode("move");
  app.selection = { type: "body", id: manual.id };
  app.editSelected({
    matches: () => true,
    dataset: { edit: "diameter" },
    value: "25.484",
  });
  assert.equal(body.diameter, manual.diameter);
  assert.equal(massFromBody(body), massFromBody(manual));
  assert.equal(renderer.visualRadius(body), renderer.visualRadius(manual));
  for (const ppu of [0.3, 100000]) {
    top.ppu = ppu;
    assert.equal(top.findObject(450, 300), body);
  }
});

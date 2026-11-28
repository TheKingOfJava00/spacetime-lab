/**
 * Povezuje korisni?ki interfejs, stanje scene i oba renderera.
 */
import {
  fmt,
  parseLocale,
  massFromBody,
  rsKm,
  clockResults,
  visualDisplacement,
  nodeMetricOffset,
  distanceResult,
  physicalAt,
  G_EARTH,
} from "./physics.js";
import { View2D } from "./render2d.js";
import { Renderer3D } from "./render3d.js";
import {
  observeLaser,
  observerFieldOfView,
  drawObserver,
  setupObserverWindow,
} from "./observer.js";
import { createTelescope, TelescopeView } from "./telescope.js";
import { PLANET_MATERIALS, planetMaterialIndex } from "./objectShaders.js";
import { COLLISION_MODES } from "./collisions.js";
import { sceneCommands, nextScriptName, sceneScriptHelp, sceneScriptSuggestions } from "./sceneScript.js";
import {
  NewtonSimulation,
  initialMotion,
  setInitialMotion,
} from "./simulation.js";
import { instrumentGeometry, hitVelocityArrow } from "./instruments.js";
import {
  SCALE_RING_PX,
  GRID_STYLE_DEFAULTS,
  gridStyle,
  VOLUME_STYLE_DEFAULTS,
  volumeStyle,
  timeColor,
} from "./math.js";
const $ = (id) => document.getElementById(id);
const safe = (str) =>
  String(str).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const tools = [
  [
    "planet",
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="6"/><ellipse cx="12" cy="12" rx="11" ry="3" transform="rotate(-28 12 12)"/></svg>',
    "PLANETA",
  ],
  [
    "star",
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2"/></svg>',
    "ZVEZDA",
  ],
  [
    "blackhole",
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="4.5"/><ellipse cx="12" cy="12" rx="10" ry="6" transform="rotate(-32 12 12)"/><path d="M5 6a9 9 0 0 1 15 1M4 17a9 9 0 0 0 15 1"/></svg>',
    "CRNA RUPA",
  ],
  [
    "asteroid",
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="m3 10 4-5 8-2 5 5 1 7-6 5-8-1-4-4Z"/><ellipse cx="10" cy="11" rx="2.5" ry="1.8" transform="rotate(-22 10 11)"/><path d="m15 15 2-1"/></svg>',
    "ASTEROID",
  ],
  [
    "clock",
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/></svg>',
    "SAT",
  ],
  [
    "ruler",
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 7h18v10H3zM7 7v5m5-5v3m5-3v5"/></svg>',
    "DALJINOMETAR",
  ],
  [
    "laser",
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 9h9v6H2zM11 12h12M17 7l2-3m-2 13 2 3"/></svg>',
    "LASER",
  ],
  [
    "telescope",
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="m3 11 15-7 2 5-15 7zm13-6 2 5M11 13v3m0 0-4 5m4-5 5 5"/></svg>',
    "TELESKOP",
  ],
];
const num = (v, d = 4) => fmt(v, d);
let nextSceneBodyId = 0;
function numInput(id, val) {
  return `<input data-num data-edit="${id}" value="${safe(num(val, 8))}">`;
}
function formatLive(input) {
  const old = input.value,
    pos = input.selectionStart ?? old.length,
    before = (old.slice(0, pos).match(/\d/g) || []).length;
  let raw = old.replace(/[^0-9.,-]/g, "");
  const neg = raw.startsWith("-") ? "-" : "";
  raw = raw.replace(/-/g, "");
  const comma = raw.lastIndexOf(",");
  let int = comma >= 0 ? raw.slice(0, comma) : raw;
  let dec = comma >= 0 ? raw.slice(comma + 1).replace(/\D/g, "") : null;
  int = int.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  if (!int) int = "0";
  let formatted =
    neg +
    int.replace(/\B(?=(\d{3})+(?!\d))/g, ".") +
    (dec !== null ? "," + dec : "");
  input.value = formatted;
  let seen = 0,
    newPos = 0;
  for (; newPos < formatted.length; newPos++) {
    if (/\d/.test(formatted[newPos])) seen++;
    if (seen >= before && before > 0) {
      newPos++;
      break;
    }
  }
  input.setSelectionRange(newPos, newPos);
}
class Application {
  // Centralno stanje scene: fizi?ke dimenzije su u kilometrima, a kamere rade u jedinicama prikaza.
  constructor() {
    this.simulation = new NewtonSimulation();
    this.settings = {
      dimX: 1e7,
      dimY: 1e7,
      dimZ: 1e7,
      worldScale: 1e5,
      lines: 16,
      gridType: "surface",
      minimumPixels: 16,
      amplifier: 1e5,
      gradientMode: "auto",
      sensitivity: 1e9,
      gamma: 1,
    };
    this.bodies = [];
    this.clocks = [];
    this.rulers = [];
    this.lasers = [];
    this.telescopes = [];
    this.selection = null;
    this.activeTool = "select";
    this.mode = "3d";
    this.model = "practical";
    this.keys = new Set();
    this.dirty2d = true;
    this.gridVersion = 0;
    this.mouse = [innerWidth / 2, innerHeight / 2];
    this.showMenu = false;
    this.snap2d = false;
    this.quickWindows = new Map();
    this.quickZ = 30;
    this.views = {
      top: new View2D($("canvasTop"), "top", this),
      front: new View2D($("canvasFront"), "front", this),
      left: new View2D($("canvasLeft"), "left", this),
    };
    this.glView = new Renderer3D($("canvas3d"), this);
    this.setupUI();
    this.setMode("3d");
    this.updateObjectList();
    this.dirty2d = true;
    this.focus3d();
    this.lastTime = performance.now();
    this.frameCount = 0;
    this.lastFps = this.lastTime;
    requestAnimationFrame((t) => this.frame(t));
    this.notify(
      "Prazna scena. Koristi Space za dodavanje nebeskih tela i instrumenata.",
      4800,
    );
  }
  format(v, d = 3) {
    return fmt(v, d);
  }
  selectedBody() {
    return this.selection?.type === "body"
      ? this.bodies.find((b) => b.id === this.selection.id)
      : null;
  }
  // A ruler endpoint keeps its physical coordinates for measurement while its
  // gizmo is drawn at the corresponding position on the deformed curve.
  selectedTransformTarget() {
    const selection = this.selection;
    if (selection?.type === "body") {
      const body = this.selectedBody();
      if (body?.showVelocity && selection.endpoint === "velocity") {
        const motion = initialMotion(body, this.simulation, this.settings);
        return {
          pos: motion.tip,
          commit: (tip) =>
            setInitialMotion(
              body,
              this.simulation,
              motion.speed,
              tip.map((v, i) => v - body.pos[i]),
            ),
        };
      }
      return body;
    }
    if (selection?.type === "clock")
      return this.clocks.find((c) => c.id === selection.id) || null;
    if (selection?.type === "telescope") {
      const telescope = this.telescopes.find((item) => item.id === selection.id);
      if (!telescope) return null;
      if (selection.endpoint === "aim") {
        return {
          pos: telescope.aim.slice(),
          commit: (aim) => {
            if (aim.some((value, axis) => value !== telescope.pos[axis])) telescope.aim = aim;
          },
        };
      }
      return telescope;
    }
    if (
      ["ruler", "laser"].includes(selection?.type) &&
      ["a", "b"].includes(selection.endpoint)
    ) {
      const ruler = (
          selection.type === "laser" ? this.lasers : this.rulers
        ).find((r) => r.id === selection.id),
        pos = ruler?.[selection.endpoint];
      if (!pos) return null;
      const d = visualDisplacement(
        pos,
        this.bodies,
        this.settings.amplifier,
        [],
      );
      return { pos, displayPos: pos.map((v, i) => v + d[i]) };
    }
    return null;
  }
  handleViewportShortcut(event) {
    if (
      event.target.closest("input,textarea,select,[contenteditable]") ||
      event.metaKey ||
      event.altKey
    )
      return false;

    const digit = /^(Digit|Numpad)([1-3])$/.exec(event.code)?.[2];
    let action;
    if (event.code === "Tab" && !event.ctrlKey && !event.shiftKey) {
      action = () => this.setMode(this.mode === "2d" ? "3d" : "2d");
    } else if (this.mode === "3d" && digit) {
      if (event.ctrlKey && !event.shiftKey) {
        action = () => this.togglePlane(["XY", "XZ", "YZ"][Number(digit) - 1]);
      } else if (event.shiftKey && !event.ctrlKey && digit !== "3") {
        action = () => this.setGridType(digit === "1" ? "volume" : "surface");
      }
    }
    if (!action) return false;
    // Držanje tastera ne sme da ponavlja promenu prikaza ili vidljivosti.
    event.preventDefault();
    if (!event.repeat) action();
    return true;
  }
  handleSelectionDelete(event) {
    if (event.key !== "Delete" && event.code !== "Delete") return false;
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.target.closest("input,textarea,select,[contenteditable]")
    )
      return false;
    if (
      !this.selection?.id ||
      !["body", "clock", "ruler", "laser", "telescope"].includes(this.selection.type)
    )
      return false;
    event.preventDefault();
    if (!event.repeat) this.removeSceneItem(this.selection.id);
    return true;
  }
  setTransformMode(mode) {
    this.finishScale();
    this.transformMode = mode;
    this.dirty2d = true;
    $("scaleHint").classList.toggle("hidden", mode !== "scale");
  }
  // Povla?enje po?inje samo na prstenu. ?uvamo pre?nik i masu da Esc mo?e ta?no da vrati po?etno stanje.
  beginScale(x, y, center) {
    const body = this.selectedBody();
    if (this.scaleDrag || this.transformMode !== "scale" || !body || !center)
      return false;
    const radius = Math.hypot(x - center[0], y - center[1]);
    if (Math.abs(radius - SCALE_RING_PX) > 14) return false;
    this.scaleDrag = {
      body,
      center: center.slice(),
      radius,
      direction: [(x - center[0]) / radius, (y - center[1]) / radius],
      diameter: body.diameter,
      mass: body.mass,
    };
    return true;
  }
  // Pomeraj mi?a projektujemo na pravac uhva?ene ru?ice. Prelazak preko centra ne sme ponovo da pove?a telo.
  moveScale(x, y) {
    const d = this.scaleDrag;
    if (!d || this.selectedBody() !== d.body) return;
    // Signed distance along the grabbed handle: crossing the centre must not
    // start growing the body again on the opposite side.
    const ratio = Math.max(
      0,
      ((x - d.center[0]) * d.direction[0] +
        (y - d.center[1]) * d.direction[1]) /
        d.radius,
    );
    this.resizeBody(d.body, d.diameter * ratio);
    if (d.body.diameter === d.diameter) d.body.mass = d.mass;
    this.invalidate(true);
    this.updateInspector();
  }
  scaleRingState() {
    const body = this.selectedBody(),
      d = this.scaleDrag;
    const ratio = d && d.body === body ? body.diameter / d.diameter : 1;
    return {
      radius: Math.max(4, SCALE_RING_PX * ratio),
      label: `${num(ratio, 3)}× · Ø ${num(body.diameter, 6)} km`,
    };
  }
  // Otpu?tanje mi?a potvr?uje izmenu; prekid vra?a sa?uvane vrednosti.
  finishScale(cancel = false) {
    if (!this.scaleDrag) return;
    const d = this.scaleDrag;
    this.scaleDrag = null;
    for (const view of Object.values(this.views || {}))
      if (view.drag?.type === "scale") view.drag = null;
    if (cancel) {
      d.body.diameter = d.diameter;
      d.body.mass = d.mass;
      this.updateInspector();
    }
    this.invalidate();
  }
  // Promena pre?nika poni?tava eksplicitnu masu: model je zatim izvodi iz pre?nika i povr?inske gravitacije.
  resizeBody(body, diameter) {
    const next = Math.max(0.000001, diameter);
    if (!Number.isFinite(next) || next === body.diameter) return;
    if (!Number.isFinite(massFromBody({ ...body, diameter: next, mass: null })))
      return;
    body.diameter = next;
    body.mass = null;
  }
  notify(text, ms = 4200) {
    const e = $("notice");
    e.textContent = text;
    e.classList.remove("hidden");
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => e.classList.add("hidden"), ms);
  }
  status(phase) {
    const e = $("renderStatus");
    e.className =
      "status-pill " + (phase === "CALCULATED" ? "" : phase.toLowerCase());
    e.innerHTML = `<span class="status-dot"></span> ${safe(phase)}`;
  }
  // Ozna?avamo prikaz za obnovu. Skuplji prora?un odla?emo dok se niz brzih izmena ne smiri.
  invalidate(preview = false) {
    this.dirty2d = true;
    this.glView.gridStale = true;
    this.status(preview ? "PREVIEW" : "COMPUTING");
    this.gridVersion++;
    const version = this.gridVersion;
    clearTimeout(this.calcTimer);
    this.calcTimer = setTimeout(
      () => {
        if (version !== this.gridVersion) return;
        const finish = () => {
          if (version !== this.gridVersion) return;
          if (this.mode === "3d") this.glView.buildGrid("full");
          this.dirty2d = true;
          this.status(this.model === "numerical" ? "PREVIEW" : "CALCULATED");
          this.refreshInspectorIfIdle();
        };
        if ("requestIdleCallback" in window)
          requestIdleCallback(finish, { timeout: 800 });
        else setTimeout(finish, 0);
      },
      preview ? 600 : 90,
    );
  }
  // Ovde povezujemo HTML kontrole i pre?ice sa stanjem aplikacije.
  setupUI() {
    setupObserverWindow($("laserObserver"), $("viewportArea"));
    this.telescopeView = new TelescopeView($("telescopePanel"), $("viewportArea"), this);
    const observerCanvas = $("laserObserverCanvas");
    const observerZoom = $("laserObserverZoom");
    const setObserverZoom = (zoom) => {
      this.observerZoom = zoom;
      observerZoom.textContent = `${num(zoom, 2)}×`;
    };
    observerCanvas.addEventListener("wheel", (event) => {
      if (event.ctrlKey || event.deltaY === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const zoom = (this.observerZoom ?? 1) * (event.deltaY < 0 ? 1.2 : 1 / 1.2);
      setObserverZoom(Math.max(0.25, Math.min(128, zoom)));
    }, { passive: false });
    observerZoom.addEventListener("click", () => setObserverZoom(1));
    $("closeLaserObserver").addEventListener("click", () => {
      this.observerLaserId = null;
      this.dirty2d = true;
      $("laserObserver").classList.add("hidden");
    });
    $("simPlay").addEventListener("click", () => {
      if (this.simulation.running) this.simulation.running = false;
      else {
        if (!this.bodies.length) {
          this.notify("Prvo dodaj nebesko telo.");
          return;
        }
        this.simulation.play(this.bodies);
      }
      this.lastSimulationFrame = performance.now();
      this.updateSimulationControls();
      this.invalidate();
    });
    $("simReset").addEventListener("click", () => {
      this.simulation.reset(this.bodies);
      if (this.selection?.type === "body" && !this.selectedBody()) this.select(null);
      this.updateObjectList();
      this.updateSimulationControls();
      this.updateInspector();
      this.invalidate();
    });
    $("simSpeed").addEventListener("input", (event) => {
      const value = Number(event.target.value.trim().replace(",", "."));
      if (Number.isFinite(value) && value > 0 && value <= 1e9)
        this.simulation.speed = value;
    });
    $("simSpeed").addEventListener("change", () => {
      $("simSpeed").value = String(this.simulation.speed).replace(".", ",");
    });
    const choose = (id) =>
      $(id).addEventListener("click", () =>
        this.setMode(id === "btn2d" ? "2d" : "3d"),
      );
    choose("btn2d");
    choose("btn3d");
    const c = $("gridLines");
    for (let n = 2; n <= 64; n += 2) {
      let o = document.createElement("option");
      o.value = n;
      o.textContent = n;
      if (n === 16) o.selected = true;
      c.appendChild(o);
    }
    c.addEventListener("change", () => {
      this.settings.lines = Number(c.value);
      this.invalidate();
    });
    for (const id of ["dimX", "dimY", "dimZ", "worldScale", "minimumPixels"])
      $(id).addEventListener("change", () =>
        this.commitSceneSetting(id, $(id)),
      );
    $("footerWorldScale").addEventListener("input", (e) =>
      formatLive(e.target),
    );
    $("footerWorldScale").addEventListener("change", () =>
      this.commitSceneSetting("worldScale", $("footerWorldScale")),
    );
    $("gridType").addEventListener("change", (e) =>
      this.setGridType(e.target.value),
    );
    document
      .querySelectorAll("[data-grid-choice]")
      .forEach((b) =>
        b.addEventListener("click", () =>
          this.setGridType(b.dataset.gridChoice),
        ),
      );
    document
      .querySelectorAll("[data-plane]")
      .forEach((button) =>
        button.addEventListener("click", () =>
          this.togglePlane(button.dataset.plane),
        ),
      );
    $("snapToggle").addEventListener("click", () =>
      this.setSnap2D(!this.snap2d),
    );
    $("gradientMode").addEventListener("change", (e) => {
      this.settings.gradientMode = e.target.value;
      this.syncTimeGradient();
      this.invalidate();
    });
    $("gamma").addEventListener("input", (e) => {
      this.settings.gamma = Number(e.target.value);
      $("gammaValue").textContent = num(this.settings.gamma, 2);
      this.syncTimeGradient();
      this.invalidate(true);
    });
    $("sensitivity").addEventListener("input", (e) => {
      this.settings.sensitivity = 10 ** Number(e.target.value);
      $("sensValue").textContent = num(Number(e.target.value), 2);
      this.syncTimeGradient();
      this.invalidate(true);
    });
    this.setupTimeGradient();
    $("amplifier").addEventListener("input", (e) => {
      this.settings.amplifier = 10 ** Number(e.target.value);
      $("ampLabel").textContent = `${num(this.settings.amplifier, 0)}×`;
      this.invalidate(true);
      this.updateInspector();
    });
    $("physicsModel").addEventListener("change", (e) => {
      this.model = e.target.value;
      if (this.model === "numerical")
        this.notify(
          "Numerički GR (puni Ajnštajnov solver) još nije implementiran: prikazuje se eksplicitno označen rezultat praktičnog GR modela. Nema lažne numeričke preciznosti.",
          9000,
        );
      this.invalidate();
    });
    this.setupQuickPanels();
    this.setupGridStyle();
    $("deselect").addEventListener("click", () => this.select(null));
    $("toggleInspector").addEventListener("click", () => {
      const collapsed = $("inspector").classList.toggle("collapsed");
      const button = $("toggleInspector");
      button.textContent = collapsed ? "›" : "‹";
      button.setAttribute("aria-expanded", String(!collapsed));
      button.title = button.ariaLabel = collapsed
        ? "Otvori inspektor"
        : "Sakrij inspektor";
      this.dirty2d = true;
    });
    // Confirmation is rendered inside the app: browser-native confirm() is silently suppressed in some previews.
    $("clearScene").addEventListener("click", () => this.openSceneConfirm());
    $("sceneConfirmCancel").addEventListener("click", () =>
      this.closeSceneConfirm(),
    );
    $("sceneConfirmApply").addEventListener("click", () => {
      const action = this.pendingSceneAction;
      this.closeSceneConfirm();
      if (action === "clear") this.clearScene();
    });
    $("sceneConfirm").addEventListener("pointerdown", (e) => {
      if (e.target === $("sceneConfirm")) this.closeSceneConfirm();
    });
    // Slider is logarithmic because scene dimensions span many orders of magnitude.
    $("cameraSpeed").addEventListener("input", (e) =>
      this.setCameraSpeed(10 ** Number(e.target.value)),
    );
    $("cameraSpeedInput").addEventListener("change", (e) => {
      const speed = parseLocale(e.target.value);
      if (!Number.isFinite(speed) || speed <= 0) {
        this.setCameraSpeed(this.glView.cam.speed);
        this.notify("Unesi pozitivnu brzinu kamere.");
        return;
      }
      this.setCameraSpeed(speed);
    });
    $("btnFocus").addEventListener("click", () => {
      this.focusAll();
      this.notify("Prikaz centriran na koordinatni početak.");
    });
    document.querySelectorAll("[data-max]").forEach((b) =>
      b.addEventListener("click", (e) => {
        const cell = e.target.closest(".view-cell"),
          grid = $("views2d");
        const maximize = !cell.classList.contains("maximized");
        grid.classList.toggle("maximized", maximize);
        document
          .querySelectorAll(".view-cell")
          .forEach((x) => x.classList.remove("maximized"));
        if (maximize) cell.classList.add("maximized");
        this.dirty2d = true;
      }),
    );
    const menu = $("radialMenu");
    menu.innerHTML =
      '<button type="button" class="radial-center" role="menuitem" aria-haspopup="dialog"><span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m4 7 5 5-5 5m9 0h7"/></svg></span><span>Konzola</span></button>';
    const consoleButton = menu.querySelector(".radial-center");
    const sceneConsole = $("sceneConsole");
    const consoleInput = $("sceneConsoleInput");
    const consoleOutput = $("sceneConsoleOutput");
    const viewport = $("viewportArea");
    const fitConsole = () => {
      const { left, top, width, height } = viewport.getBoundingClientRect();
      sceneConsole.style.setProperty("--console-x", `${left + width / 2}px`);
      sceneConsole.style.setProperty("--console-y", `${top + height / 2}px`);
      sceneConsole.style.setProperty("--console-width", `${Math.max(0, width - 12)}px`);
      sceneConsole.style.setProperty("--console-height", `${Math.max(0, height - 12)}px`);
    };
    new ResizeObserver(fitConsole).observe(viewport);
    window.addEventListener("resize", fitConsole);
    consoleButton.addEventListener("click", () => {
      this.toggleMenu(false);
      this.keys.clear();
      fitConsole();
      sceneConsole.showModal();
      consoleInput.focus();
    });
    $("closeSceneConsole").addEventListener("click", () => sceneConsole.close());
    const scriptInput = $("sceneScriptInput");
    const scriptStatus = $("sceneScriptStatus");
    const scriptLines = $("sceneScriptLines");
    let scriptStartLine = 1;
    const alignScriptLines = () => {
      scriptLines.style.transform = `translateY(${-scriptInput.scrollTop}px)`;
    };
    const markStartLine = (line) => {
      const previous = scriptLines.children[scriptStartLine - 1];
      if (previous) {
        previous.setAttribute("aria-pressed", "false");
        previous.tabIndex = -1;
      }
      scriptStartLine = line;
      const marker = scriptLines.children[line - 1];
      marker.setAttribute("aria-pressed", "true");
      marker.tabIndex = 0;
      $("runSceneScript").title = `Izvrši skriptu od reda ${line}`;
    };
    const updateScriptLines = () => {
      const count = scriptInput.value.split("\n").length;
      while (scriptLines.children.length > count) scriptLines.lastElementChild.remove();
      for (let line = scriptLines.children.length + 1; line <= count; line++) {
        const marker = document.createElement("button");
        marker.type = "button";
        marker.textContent = line;
        marker.dataset.line = line;
        marker.setAttribute("aria-label", `Počni od reda ${line}`);
        marker.setAttribute("aria-pressed", "false");
        marker.tabIndex = -1;
        scriptLines.appendChild(marker);
      }
      markStartLine(Math.min(scriptStartLine, count));
      alignScriptLines();
    };
    scriptInput.addEventListener("input", updateScriptLines);
    scriptInput.addEventListener("scroll", alignScriptLines);
    scriptLines.addEventListener("click", (e) => {
      const marker = e.target.closest("[data-line]");
      if (marker) markStartLine(Number(marker.dataset.line));
    });
    scriptLines.addEventListener("keydown", (e) => {
      const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      if (!step) return;
      e.preventDefault();
      const line = Math.min(scriptLines.children.length, Math.max(1, scriptStartLine + step));
      markStartLine(line);
      const rowHeight = scriptLines.children[0].offsetHeight;
      const top = (line - 1) * rowHeight;
      if (top < scriptInput.scrollTop) scriptInput.scrollTop = top;
      if (top + rowHeight > scriptInput.scrollTop + scriptInput.clientHeight - 18)
        scriptInput.scrollTop = top + rowHeight - scriptInput.clientHeight + 18;
      alignScriptLines();
      scriptLines.children[line - 1].focus({ preventScroll: true });
    });
    updateScriptLines();
    const suggestionsList = $("sceneScriptSuggestions");
    let completion = null;
    let selectedSuggestion = 0;
    const closeSuggestions = () => {
      completion = null;
      suggestionsList.classList.add("hidden");
      scriptInput.removeAttribute("aria-activedescendant");
    };
    const highlightSuggestion = () => {
      for (const [index, row] of [...suggestionsList.children].entries()) {
        row.setAttribute("aria-selected", String(index === selectedSuggestion));
      }
      scriptInput.setAttribute("aria-activedescendant", suggestionsList.children[selectedSuggestion].id);
    };
    const updateSuggestions = () => {
      if (scriptInput.selectionStart !== scriptInput.selectionEnd) {
        closeSuggestions();
        return;
      }
      completion = sceneScriptSuggestions(
        scriptInput.value, scriptInput.selectionStart, this.bodies,
        this.simulation?.absorbed, scriptStartLine,
      );
      if (!completion) {
        closeSuggestions();
        return;
      }
      selectedSuggestion = 0;
      const rows = completion.options.map(({ label }, index) => {
        const row = document.createElement("div");
        row.id = `sceneSuggestion${index}`;
        row.dataset.suggestion = index;
        row.setAttribute("role", "option");
        row.textContent = label;
        return row;
      });
      suggestionsList.replaceChildren(...rows);
      suggestionsList.classList.remove("hidden");
      highlightSuggestion();
    };
    const useSuggestion = (index) => {
      const { start, end, options } = completion;
      const option = options[index];
      scriptInput.setRangeText(option.text, start, end, "end");
      scriptInput.setSelectionRange(start + option.cursor, start + option.cursor);
      updateScriptLines();
      updateSuggestions();
    };
    scriptInput.addEventListener("input", (e) => {
      if (!e.isComposing) updateSuggestions();
    });
    scriptInput.addEventListener("compositionend", updateSuggestions);
    scriptInput.addEventListener("click", updateSuggestions);
    scriptInput.addEventListener("blur", closeSuggestions);
    scriptInput.addEventListener("keyup", (e) => {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) updateSuggestions();
    });
    scriptInput.addEventListener("keydown", (e) => {
      if (!completion || e.isComposing) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeSuggestions();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const size = completion.options.length;
        const step = e.key === "ArrowDown" ? 1 : -1;
        selectedSuggestion = (selectedSuggestion + step + size) % size;
        highlightSuggestion();
        const row = suggestionsList.children[selectedSuggestion];
        if (row.offsetTop < suggestionsList.scrollTop)
          suggestionsList.scrollTop = row.offsetTop;
        else if (row.offsetTop + row.offsetHeight > suggestionsList.scrollTop + suggestionsList.clientHeight)
          suggestionsList.scrollTop = row.offsetTop + row.offsetHeight - suggestionsList.clientHeight;
      } else if ((e.key === "Tab" && !e.shiftKey) || e.key === "Enter") {
        e.preventDefault();
        useSuggestion(selectedSuggestion);
      }
    });
    suggestionsList.addEventListener("mousedown", (e) => {
      if (e.target.closest("[data-suggestion]")) e.preventDefault();
    });
    suggestionsList.addEventListener("click", (e) => {
      const row = e.target.closest("[data-suggestion]");
      if (row && completion) useSuggestion(Number(row.dataset.suggestion));
    });
    $("runSceneScript").addEventListener("click", () => {
      try {
        const { count, names } = this.runSceneScript(scriptInput.value, scriptStartLine);
        scriptStatus.textContent = count
          ? `Izvršenih komandi: ${count}.${names.length ? " Dodato: " + names.join(", ") + "." : ""}`
          : `Nema komandi od reda ${scriptStartLine}.`;
        scriptStatus.classList.remove("error");
      } catch (error) {
        scriptStatus.textContent = error.message + (error.appliedCommands
          ? ` · Izvršeno pre greške: ${error.appliedCommands}.` : "");
        scriptStatus.classList.add("error");
      }
    });
    $("sceneConsoleForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const command = consoleInput.value.trim().toLowerCase();
      const action = command === "help" ? "/help" : command;
      if (!command) return;
      consoleInput.value = "";
      if (action === "clear") {
        consoleOutput.replaceChildren();
        return;
      }
      const messages = {
        "/help": () => sceneScriptHelp() + "\n\nKonzola: /help · status · list · clear",
        status: () => `Simulacija: ${this.simulation.running ? "pokrenuta" : "zaustavljena"} · ${num(this.simulation.elapsed, 2)} s\nNebeskih tela: ${this.bodies.length}\nPrikaz: ${this.mode.toUpperCase()}`,
        list: () => [
          ...this.bodies.map(body => body.scriptName && body.scriptName !== body.name.toLowerCase()
            ? `${body.name} (${body.scriptName})` : body.name),
          ...this.clocks.map(() => "Sat"),
          ...this.rulers.map(() => "Daljinometar"),
          ...this.lasers.map(() => "Laser"),
          ...this.telescopes.map(() => "Teleskop"),
        ].join("\n") || "Scena je prazna.",
      };
      const line = document.createElement("p");
      line.textContent = `› ${command}\n${Object.hasOwn(messages, action) ? messages[action]() : "Nepoznata komanda. Unesi /help."}`;
      consoleOutput.appendChild(line);
      consoleOutput.scrollTop = consoleOutput.scrollHeight;
    });
    for (const [index, [key, ico, label]] of tools.entries()) {
      const b = document.createElement("button");
      b.className = "radial-item";
      b.type = "button";
      b.dataset.tool = key;
      b.setAttribute("role", "menuitem");
      const angle = -Math.PI / 2 + index * 2 * Math.PI / tools.length;
      b.style.setProperty("--tool-x", `${Math.cos(angle) * 124}px`);
      b.style.setProperty("--tool-y", `${Math.sin(angle) * 124}px`);
      b.innerHTML = `<span class="ico" aria-hidden="true">${ico}</span><span>${label}</span>`;
      b.addEventListener("click", () => {
        this.activeTool = key;
        this.toggleMenu(false);
        this.finishScale();
        this.setTransformMode("move");
        this.glView.placementPointer = null;
        if (key !== "select" && this.mode === "3d") this.preparePlacement3d();
        $("toolHint").textContent =
          key === "select"
            ? "Selektuj objekat"
            : `ALAT: ${label} ? klikni ${this.mode === "3d" ? "na horizontalnu XY ravan" : "u TOP (XY) prikazu"}`;
        $("snapToggle").classList.toggle(
          "hidden",
          this.mode === "3d" && key === "select",
        );
        if (key === "select") this.setSnap2D(false);
        this.invalidate();
      });
      menu.appendChild(b);
    }
    menu.addEventListener("keydown", (e) => {
      const items = [...menu.querySelectorAll(".radial-item"), consoleButton];
      const index = items.indexOf(document.activeElement);
      const steps = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
      const step = e.key === "Tab" ? (e.shiftKey ? -1 : 1) : steps[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      items[(index + step + items.length) % items.length].focus();
    });
    document.addEventListener("keydown", (e) => {
      if (sceneConsole.open) return;
      if (!$("sceneConfirm").classList.contains("hidden")) {
        if (e.key === "Escape") {
          e.preventDefault();
          this.closeSceneConfirm();
        }
        return;
      }
      if (this.showMenu && e.key === "Escape") {
        e.preventDefault();
        this.toggleMenu(false);
        return;
      }
      if (this.handleViewportShortcut(e)) return;
      if (
        e.target.closest("input,textarea,select,[contenteditable]") ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      const digit = /^(Digit|Numpad)([1-7])$/.exec(e.code);
      if (this.handleSelectionDelete(e)) return;
      if (digit && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) this.openRibbonPanel(Number(digit[2]));
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) this.toggleMenu();
        return;
      }
      if (
        e.code === "KeyU" &&
        this.selectedBody() &&
        this.selection.endpoint !== "velocity"
      ) {
        e.preventDefault();
        if (!e.repeat) {
          this.finishScale();
          this.setTransformMode(
            this.transformMode === "scale" ? "move" : "scale",
          );
        }
        return;
      }
      if (e.code === "Escape") {
        if (this.transformMode === "scale") {
          this.finishScale(true);
          this.setTransformMode("move");
          return;
        }
        if (this.quickWindows.size) {
          this.closeQuickPanel([...this.quickWindows.keys()].at(-1));
          return;
        }
        this.toggleMenu(false);
        this.activeTool = "select";
        $("toolHint").textContent =
          "Klikni objekat da ga selektuješ · Space za alate";
        this.dirty2d = true;
        return;
      }
      if (e.key.toLowerCase() === "f" && this.selectedBody()) {
        e.preventDefault();
        this.setMode("3d");
        this.glView.focusBody(this.selectedBody());
        this.notify("Fokus kamere: " + this.selectedBody().name);
        return;
      }
      this.keys.add(e.key.toLowerCase());
      if (e.key === "Shift") this.keys.add("Shift");
    });
    document.addEventListener("keyup", (e) => {
      this.keys.delete(e.key.toLowerCase());
      if (e.key === "Shift") this.keys.delete("Shift");
    });
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.finishScale(true);
    });
    document.addEventListener(
      "pointermove",
      (e) => (this.mouse = [e.clientX, e.clientY]),
    );
    document.addEventListener("pointerdown", (e) => {
      if (this.showMenu && !e.target.closest("#radialMenu"))
        this.toggleMenu(false);
    });
    for (const view of Object.values(this.views)) this.attach2d(view);
    this.attach3d();
    window.addEventListener("resize", () => {
      this.dirty2d = true;
      if (this.showMenu) this.positionRadialMenu();
    });
    const resizeViews = new ResizeObserver(() => {
      if (this.mode === "2d")
        for (const view of Object.values(this.views))
          if (!view.hasFitted) view.fit();
      this.dirty2d = true;
    });
    for (const view of Object.values(this.views))
      resizeViews.observe(view.canvas);
    $("inspectorContent").addEventListener("input", (e) => {
      if (e.target.matches("[data-num]")) formatLive(e.target);
    });
    $("inspectorContent").addEventListener("change", (e) =>
      this.editSelected(e.target),
    );
    $("inspectorContent").addEventListener("focusout", () =>
      requestAnimationFrame(() => this.refreshInspectorIfIdle()),
    );
    $("inspectorContent").addEventListener("click", (e) => {
      if (e.target.id === "openTelescope") {
        const telescope = this.telescopes.find((item) => item.id === this.selection?.id);
        if (telescope) this.telescopeView.open(telescope);
      }
      if (e.target.id === "selectTelescopeAim" && this.selection?.type === "telescope")
        this.select({ ...this.selection, endpoint: "aim" });
      if (e.target.id === "openLaserObserver") {
        this.observerLaserId = this.selection.id;
        this.observerKey = null;
        $("laserObserver").classList.remove("hidden");
      }
      if (e.target.id === "focusSelected") {
        const b = this.selectedBody();
        if (b) {
          this.setMode("3d");
          this.glView.focusBody(b);
          this.notify("Kamera fokusirana na: " + b.name);
        }
        return;
      }
      if (e.target.id === "deleteSelected" && this.selection?.id) {
        this.removeSceneItem(this.selection.id);
      }
    });
    // Separate, accessible trash button on every scene row (including clocks and rulers).
    $("objectList").addEventListener("click", (e) => {
      const del = e.target.closest("[data-delete-id]");
      if (del) {
        e.preventDefault();
        e.stopPropagation();
        this.removeSceneItem(del.dataset.deleteId);
        return;
      }
      const pick = e.target.closest("[data-select-id]");
      if (pick) this.selectSceneItem(pick.dataset.selectId);
    });
    $("renderRibbonContent").addEventListener("input", (e) => {
      if (e.target.matches("input[data-num]")) formatLive(e.target);
      queueMicrotask(() => this.syncQuickPanels());
    });
    $("renderRibbonContent").addEventListener("change", () =>
      queueMicrotask(() => this.syncQuickPanels()),
    );
  }
  setupTimeGradient() {
    for (const key of [
      "timePalette",
      "timeReverse",
      "timeBands",
      "timeDecades",
      "timeLow",
      "timeHigh",
    ]) {
      $(key).addEventListener("input", (event) => {
        this.settings[key] =
          key === "timeReverse"
            ? event.target.checked
            : key === "timePalette"
              ? event.target.value
              : Number(event.target.value);
        if (
          key === "timeLow" &&
          this.settings.timeLow >= (this.settings.timeHigh ?? 1)
        )
          this.settings.timeHigh = this.settings.timeLow + 0.01;
        if (
          key === "timeHigh" &&
          this.settings.timeHigh <= (this.settings.timeLow ?? 0)
        )
          this.settings.timeLow = this.settings.timeHigh - 0.01;
        this.syncTimeGradient();
        this.invalidate();
      });
    }
    $("applyTimeColors").addEventListener("click", () => {
      this.settings.gridStyle = { ...gridStyle(this.settings), mode: "field" };
      this.settings.volumeStyle = {
        ...volumeStyle(this.settings),
        mode: "field",
      };
      $("gridStyleMode").value = "field";
      $("volumeStylemode").value = "field";
      this.invalidate();
    });
    $("resetTimeColors").addEventListener("click", () => {
      Object.assign(this.settings, {
        gradientMode: "auto",
        gamma: 1,
        sensitivity: 1e9,
        timePalette: "classic",
        timeReverse: false,
        timeBands: 0,
        timeDecades: 10,
        timeLow: 0,
        timeHigh: 1,
      });
      $("gradientMode").value = "auto";
      $("gamma").value = 1;
      $("gammaValue").textContent = "1";
      $("sensitivity").value = 9;
      $("sensValue").textContent = "9";
      this.syncTimeGradient();
      this.invalidate();
    });
    this.syncTimeGradient();
  }
  syncTimeGradient() {
    for (const [key, fallback] of Object.entries({
      timePalette: "classic",
      timeBands: 0,
      timeDecades: 10,
      timeLow: 0,
      timeHigh: 1,
    })) {
      $(key).value = this.settings[key] ?? fallback;
      const output = $(key + "Value");
      if (output) output.textContent = num(this.settings[key] ?? fallback, 2);
    }
    $("timeReverse").checked = !!this.settings.timeReverse;
    $("timeDecades").disabled = this.settings.gradientMode !== "auto";
    $("sensitivity").disabled = this.settings.gradientMode === "auto";
    const stops = Array.from({ length: 65 }, (_, i) => {
      const t = i / 64,
        d = this.settings.timeDecades ?? 10;
      const v =
        this.settings.gradientMode === "auto"
          ? (10 ** (t * d) - 1) * 10 ** -d
          : -Math.log(Math.max(1e-12, 1 - t)) / this.settings.sensitivity;
      return `rgb(${timeColor(v, this.settings, 1)
        .map((x) => Math.round(x * 255))
        .join(",")}) ${t * 100}%`;
    });
    $("timeGradientPreview").style.background =
      `linear-gradient(90deg,${stops.join(",")})`;
  }
  // Keep camera speed independent of focus, zoom and other camera operations.
  setCameraSpeed(value) {
    const speed = Math.max(0.01, Math.min(10000, value));
    this.glView.cam.speed = speed;
    $("cameraSpeed").value = Math.log10(speed).toFixed(4);
    $("cameraSpeedInput").value = num(speed, 5);
    $("cameraSpeedValue").textContent = num(speed, 4) + " u/s";
    this.syncQuickPanels();
  }
  openSceneConfirm() {
    this.closeRibbonPanels(true);
    this.pendingSceneAction = "clear";
    this.confirmPreviousFocus = document.activeElement;
    this.keys.clear();
    this.toggleMenu(false);
    $("sceneConfirmTitle").textContent = "Očisti celu scenu?";
    $("sceneConfirmMessage").textContent =
      "Sva nebeska tela, satovi i daljinometri biće uklonjeni. Mreža ostaje.";
    $("sceneConfirmApply").textContent = "Očisti scenu";
    $("sceneConfirmApply").classList.add("solid-danger");
    $("sceneConfirm").classList.remove("hidden");
    $("sceneConfirmCancel").focus();
  }
  closeSceneConfirm() {
    $("sceneConfirm").classList.add("hidden");
    this.pendingSceneAction = null;
    if (this.confirmPreviousFocus?.isConnected)
      this.confirmPreviousFocus.focus();
  }
  clearScene() {
    this.simulation?.reset(this.bodies);
    if (this.simulation) this.updateSimulationControls();
    this.finishScale();
    this.setTransformMode("move");
    this.bodies = [];
    this.clocks = [];
    this.rulers = [];
    this.lasers = [];
    this.telescopes = [];
    this.telescopeView?.close();
    this.selection = null;
    this.activeTool = "select";
    this.keys.clear();
    this.toggleMenu(false);
    $("toolHint").textContent =
      "Prazna scena · Space za dodavanje nebeskih tela i instrumenata";
    for (const view of Object.values(this.views)) {
      view.drag = null;
      view.snapHover = null;
      view.nodeCache = null;
      view.hasFitted = false;
    }
    this.updateInspector();
    this.updateObjectList();
    this.focus3d();
    this.invalidate();
    if (this.mode === "2d")
      requestAnimationFrame(() => {
        for (const view of Object.values(this.views)) view.fit();
        this.dirty2d = true;
      });
    this.notify("Scena je očišćena. Space → dodaj novo telo.");
  }
  // Sva polja za istu postavku prolaze ovuda. Promena jedinice prera?unava kamere, a ne fizi?ke objekte.
  commitSceneSetting(id, input) {
    let value = parseLocale(input.value);
    if (!Number.isFinite(value) || value <= 0) {
      input.value = num(this.settings[id], 6);
      this.notify("Unesi pozitivnu brojčanu vrednost.");
      this.syncQuickPanels();
      return;
    }
    if (id === "minimumPixels") value = Math.min(80, Math.max(2, value));
    if (id === "worldScale") {
      const ratio = this.settings.worldScale / value;
      // Camera coordinates use scene units; physical objects always use km.
      // Convert both 2D and 3D cameras when the unit changes, including hidden views.
      const vectors = [
        this.glView.cam.pos,
        this.glView.focusTarget,
        ...Object.values(this.views).map((v) => v.pan),
      ];
      if (
        !Number.isFinite(ratio) ||
        ratio <= 0 ||
        vectors.some((v) => v.some((n) => !Number.isFinite(n * ratio))) ||
        Object.values(this.views).some(
          (v) => !Number.isFinite(v.ppu / ratio) || v.ppu / ratio <= 0,
        )
      ) {
        input.value = num(this.settings[id], 6);
        this.notify("Razmera je izvan podržanog opsega.");
        this.syncQuickPanels();
        return;
      }
      this.finishScale();
      this.glView.cam.pos = this.glView.cam.pos.map((n) => n * ratio);
      this.glView.focusTarget = this.glView.focusTarget.map((n) => n * ratio);
      this.glView.gridReach = (this.glView.gridReach || 0) * ratio;
      this.glView.gridUploaded = false;
      for (const view of Object.values(this.views)) {
        view.pan = view.pan.map((n) => n * ratio);
        view.ppu /= ratio;
        view.drag = null;
        view.snapHover = null;
      }
    }
    this.settings[id] = value;
    $(id).value = num(value, 6);
    $("footerWorldScale").value = num(this.settings.worldScale, 6);
    this.syncQuickPanels();
    this.invalidate();
  }
  togglePlane(label) {
    if (!["XY", "XZ", "YZ"].includes(label)) return;
    const visibility = (this.settings.planeVisibility ??= {
      XY: true,
      XZ: true,
      YZ: true,
    });
    visibility[label] = !visibility[label];
    document
      .querySelectorAll("[data-plane]")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(visibility[button.dataset.plane]),
        ),
      );
    if (
      !visibility[label] &&
      this.selection?.type === "node" &&
      this.selection.plane?.label === label
    )
      this.select(null);
    this.invalidate();
  }
  setGridType(type) {
    if (type !== "surface" && type !== "volume") return;
    this.settings.gridType = type;
    this.syncShaderTarget();
    $("gridType").value = type;
    $("planeVisibility").classList.toggle("hidden", type !== "surface");
    document.querySelectorAll("[data-grid-choice]").forEach((b) => {
      const active = b.dataset.gridChoice === type;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    this.syncQuickPanels();
    this.invalidate();
  }
  snapHorizontalPoint(p) {
    const n = this.settings.lines,
      dx = this.settings.dimX / n,
      dy = this.settings.dimY / n;
    const x =
      -this.settings.dimX / 2 +
      (Math.round((p[0] + this.settings.dimX / 2) / dx - 0.5) + 0.5) * dx;
    const y =
      -this.settings.dimY / 2 +
      (Math.round((p[1] + this.settings.dimY / 2) / dy - 0.5) + 0.5) * dy;
    return Math.hypot(p[0], p[1]) < Math.hypot(dx, dy) / 2
      ? [0, 0, 0]
      : [x, y, 0];
  }
  setSnap2D(enabled) {
    if (enabled && this.mode === "3d" && this.activeTool === "select") return;
    this.snap2d = Boolean(enabled);
    const b = $("snapToggle");
    b.setAttribute("aria-pressed", String(this.snap2d));
    b.textContent = this.snap2d ? "⌖ SNAP · ON" : "⌖ SNAP · OFF";
    if (!this.snap2d)
      for (const v of Object.values(this.views)) v.snapHover = null;
    this.dirty2d = true;
  }
  // Kontrole izgleda ne menjaju fiziku ni polozaj cvorova.
  setupGridStyle() {
    const ids = {
      mode: "gridStyleMode",
      XY: "gridColorXY",
      XZ: "gridColorXZ",
      YZ: "gridColorYZ",
      width: "gridStylewidth",
      opacity: "gridStyleopacity",
      brightness: "gridStylebrightness",
      fog: "gridStylefog",
    };
    const sync = () => {
      const style = gridStyle(this.settings);
      for (const [key, id] of Object.entries(ids)) {
        $(id).value = style[key];
        const value = $("gridValue" + key);
        if (value) value.textContent = num(style[key], 2);
      }
      document
        .querySelectorAll("[data-plane]")
        .forEach((b) => (b.style.color = style[b.dataset.plane]));
      this.syncQuickPanels();
    };
    for (const [key, id] of Object.entries(ids))
      $(id).addEventListener("input", () => {
        const value =
          typeof GRID_STYLE_DEFAULTS[key] === "number"
            ? Number($(id).value)
            : $(id).value;
        this.settings.gridStyle = { ...gridStyle(this.settings), [key]: value };
        sync();
        this.invalidate(true);
      });
    $("resetGridStyle").addEventListener("click", () => {
      this.settings.gridStyle = { ...GRID_STYLE_DEFAULTS };
      sync();
      this.invalidate();
    });
    this.setupVolumeStyle();
    sync();
  }
  syncShaderTarget() {
    const volume = this.settings.gridType === "volume";
    $("planeShaderControls").classList.toggle("hidden", volume);
    $("volumeShaderControls").classList.toggle("hidden", !volume);
    document
      .querySelectorAll("[data-shader-target]")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.shaderTarget === this.settings.gridType),
        ),
      );
  }
  setupVolumeStyle() {
    const sync = () => {
      const style = volumeStyle(this.settings);
      for (const key of Object.keys(VOLUME_STYLE_DEFAULTS)) {
        $("volumeStyle" + key).value = style[key];
        const output = $("volumeValue" + key);
        if (output) output.textContent = num(style[key], 2);
      }
    };
    for (const key of Object.keys(VOLUME_STYLE_DEFAULTS))
      $("volumeStyle" + key).addEventListener("input", () => {
        const input = $("volumeStyle" + key);
        const value =
          typeof VOLUME_STYLE_DEFAULTS[key] === "number"
            ? Number(input.value)
            : input.value;
        this.settings.volumeStyle = {
          ...volumeStyle(this.settings),
          [key]: value,
        };
        sync();
        this.invalidate(true);
      });
    $("resetVolumeStyle").addEventListener("click", () => {
      this.settings.volumeStyle = { ...VOLUME_STYLE_DEFAULTS };
      sync();
      this.invalidate();
    });
    document
      .querySelectorAll("[data-shader-target]")
      .forEach((button) =>
        button.addEventListener("click", () =>
          this.setGridType(button.dataset.shaderTarget),
        ),
      );
    sync();
    this.syncShaderTarget();
  }
  setupQuickPanels() {
    // Each menu owns one scrollable body. Popover puts it in the browser's top
    // layer, above canvases and overlays, without clipping in the ribbon.
    const ribbon = $("renderRibbonContent");
    this.quickSources = [...ribbon.querySelectorAll(":scope > details")];
    for (const card of this.quickSources) {
      const trigger = card.querySelector("summary");
      const panel = card.querySelector(".ribbon-panel");
      card.open = false;
      panel.setAttribute("aria-label", trigger.textContent.trim());
      let pressedWhileOpen = false;
      trigger.addEventListener("pointerdown", () => {
        pressedWhileOpen = card.open;
      });
      trigger.addEventListener("click", (event) => {
        event.preventDefault();
        // Auto-popover dismissal can happen before click. Preserve the state
        // from pointerdown so clicking the same tab closes it reliably.
        if (event.detail > 0 ? pressedWhileOpen : card.open)
          this.closeRibbonPanels();
        else this.openRibbonPanel(Number(card.dataset.quickIndex));
      });
      panel.addEventListener("toggle", () => {
        // Native light-dismiss (outside click or Escape) also resets the tab.
        const open = panel.matches(":popover-open");
        card.open = open;
        trigger.setAttribute("aria-expanded", String(open));
      });
    }
    document.addEventListener(
      "keydown",
      (event) => {
        if (
          event.key !== "Escape" ||
          !this.quickSources.some((card) => card.open)
        )
          return;
        event.preventDefault();
        event.stopImmediatePropagation();
        this.closeRibbonPanels(true);
      },
      true,
    );
    document.addEventListener("pointerdown", (event) => {
      if (event.button === 0 && !event.target.closest("#renderRibbonContent"))
        this.closeRibbonPanels();
    });
    // Keep dropdowns inside the window even when tabs scroll horizontally.
    window.addEventListener("resize", () => this.positionRibbonPanel());
    ribbon.addEventListener("scroll", () => this.positionRibbonPanel());
  }
  closeRibbonPanels(restoreFocus = false) {
    const current = this.quickSources?.find((card) => card.open);
    for (const card of this.quickSources || []) {
      card.querySelector(".ribbon-panel").hidePopover();
      card.open = false;
      card.querySelector("summary").setAttribute("aria-expanded", "false");
    }
    if (restoreFocus) current?.querySelector("summary").focus();
  }
  openRibbonPanel(index) {
    const card = this.quickSources?.find(
      (item) => Number(item.dataset.quickIndex) === index,
    );
    if (!card) return;
    this.closeRibbonPanels();
    card.open = true;
    card.querySelector("summary").setAttribute("aria-expanded", "true");
    card.querySelector(".ribbon-panel").showPopover();
    this.positionRibbonPanel();
    this.keys.clear();
  }
  positionRibbonPanel() {
    const card = this.quickSources?.find((item) => item.open);
    if (!card) return;
    const panel = card.querySelector(".ribbon-panel");
    const rect = card.querySelector("summary").getBoundingClientRect();
    panel.style.maxHeight = Math.max(60, innerHeight - rect.bottom - 14) + "px";
    panel.style.left =
      Math.max(8, Math.min(rect.left, innerWidth - panel.offsetWidth - 8)) +
      "px";
    panel.style.top = Math.min(rect.bottom + 5, innerHeight - 65) + "px";
  }
  toggleQuickPanel(index) {
    this.quickWindows.has(index)
      ? this.closeQuickPanel(index)
      : this.openQuickPanel(index);
  }
  closeQuickPanel(index) {
    const panel = this.quickWindows.get(index);
    if (panel) {
      panel.remove();
      this.quickWindows.delete(index);
    }
  }
  openQuickPanel(index) {
    const source = this.quickSources[index - 1];
    if (!source) return;
    const panel = document.createElement("section");
    panel.className = "quick-panel";
    panel.dataset.quickIndex = index;
    panel.setAttribute("role", "dialog");
    panel.setAttribute(
      "aria-label",
      `Panel ${index}: ${source.querySelector("summary").textContent.trim()}`,
    );
    panel.style.top = `${Math.min(66 + (index - 1) * 38, Math.max(66, $("viewportArea").clientHeight - 155))}px`;
    panel.style.right = `${16 + (index - 1) * 14}px`;
    panel.style.zIndex = String(++this.quickZ);
    const header = document.createElement("div");
    header.className = "quick-header";
    header.innerHTML = `<span class="quick-number">${index}</span><span class="quick-title">${safe(source.querySelector("summary").textContent.trim())}</span><button type="button" class="quick-close" aria-label="Zatvori panel ${index}">×</button>`;
    const copy = source.cloneNode(true),
      body = document.createElement("div");
    body.className = "quick-body";
    copy.querySelector("summary")?.remove();
    for (const element of [...copy.querySelectorAll("[id]")]) {
      element.dataset.mirrorId = element.id;
      element.removeAttribute("id");
    }
    for (const element of copy.querySelectorAll("label[for]"))
      element.removeAttribute("for");
    while (copy.firstChild) body.appendChild(copy.firstChild);
    panel.append(header, body);
    $("quickPanels").append(panel);
    this.quickWindows.set(index, panel);
    header
      .querySelector(".quick-close")
      .addEventListener("click", () => this.closeQuickPanel(index));
    header.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      this.bringQuickToFront(panel);
      const area = $("viewportArea").getBoundingClientRect(),
        r = panel.getBoundingClientRect();
      const dx = e.clientX - r.left,
        dy = e.clientY - r.top;
      header.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const x = Math.max(
          0,
          Math.min(area.width - panel.offsetWidth, ev.clientX - area.left - dx),
        );
        const y = Math.max(
          0,
          Math.min(
            area.height - panel.offsetHeight,
            ev.clientY - area.top - dy,
          ),
        );
        panel.style.left = x + "px";
        panel.style.top = y + "px";
        panel.style.right = "auto";
      };
      const finish = () => {
        header.removeEventListener("pointermove", move);
        header.removeEventListener("pointerup", finish);
        header.removeEventListener("pointercancel", finish);
      };
      header.addEventListener("pointermove", move);
      header.addEventListener("pointerup", finish);
      header.addEventListener("pointercancel", finish);
    });
    panel.addEventListener("pointerdown", () => this.bringQuickToFront(panel));
    panel.addEventListener("input", (e) => this.forwardQuickInput(e, "input"));
    panel.addEventListener("change", (e) =>
      this.forwardQuickInput(e, "change"),
    );
    panel.addEventListener("click", (e) => this.forwardQuickClick(e));
    this.syncQuickPanels();
  }
  bringQuickToFront(panel) {
    panel.style.zIndex = String(++this.quickZ);
  }
  // Plutaju?i panel prosle?uje izmenu originalnoj kontroli, tako da oba koriste istu validaciju.
  forwardQuickInput(event, type) {
    const mirror = event.target.closest("[data-mirror-id]");
    if (!mirror || !mirror.matches("input,select,textarea")) return;
    const original = $(mirror.dataset.mirrorId);
    if (!original) return;
    if (type === "input" && mirror.matches("input[data-num]"))
      formatLive(mirror);
    original.value = mirror.value;
    if (mirror.type === "checkbox") original.checked = mirror.checked;
    original.dispatchEvent(new Event(type, { bubbles: true }));
    this.syncQuickPanels();
  }
  forwardQuickClick(event) {
    const del = event.target.closest("[data-delete-id]");
    if (del) {
      const original = [
        ...$("objectList").querySelectorAll("[data-delete-id]"),
      ].find((e) => e.dataset.deleteId === del.dataset.deleteId);
      original?.click();
      return;
    }
    const pick = event.target.closest("[data-select-id]");
    if (pick) {
      const original = [
        ...$("objectList").querySelectorAll("[data-select-id]"),
      ].find((e) => e.dataset.selectId === pick.dataset.selectId);
      original?.click();
      return;
    }
    const mirror = event.target.closest("button[data-mirror-id]");
    if (mirror) $(mirror.dataset.mirrorId)?.click();
  }
  syncQuickPanels() {
    if (!this.quickWindows?.size) return;
    for (const [index, panel] of this.quickWindows) {
      for (const mirror of panel.querySelectorAll("[data-mirror-id]")) {
        const original = $(mirror.dataset.mirrorId);
        if (!original) continue;
        if (mirror.matches("input,select,textarea")) {
          if (mirror !== document.activeElement) mirror.value = original.value;
          if (mirror.type === "checkbox") mirror.checked = original.checked;
        } else if (mirror.dataset.mirrorId === "objectList")
          mirror.innerHTML = original.innerHTML;
        else if (!mirror.querySelector("input,select,button"))
          mirror.textContent = original.textContent;
      }
      const title = panel.querySelector(".quick-title");
      if (index === 1 && title)
        title.textContent = `SCENE OBJECTS · ${$("objectCount").textContent}`;
    }
  }
  toggleMenu(force) {
    const open = force === undefined ? !this.showMenu : force;
    const wasOpen = this.showMenu;
    this.showMenu = open;
    const m = $("radialMenu");
    m.classList.toggle("hidden", !open);
    if (open) {
      if (!wasOpen) this.radialReturnFocus = document.activeElement;
      this.closeRibbonPanels();
      this.keys.clear();
      this.positionRadialMenu();
      m.querySelector(".radial-item").focus({ preventScroll: true });
    } else if (wasOpen) {
      this.radialReturnFocus?.focus({ preventScroll: true });
      this.radialReturnFocus = null;
    }
  }
  positionRadialMenu() {
    const menu = $("radialMenu");
    const rect = $("viewportArea").getBoundingClientRect();
    const size = menu.offsetWidth;
    const scale = Math.max(0, Math.min(1, (rect.width - 12) / size, (rect.height - 12) / size));
    const margin = size * scale / 2 + 6;
    const x = Math.max(margin, Math.min(rect.width - margin, this.mouse[0] - rect.left));
    const y = Math.max(margin, Math.min(rect.height - margin, this.mouse[1] - rect.top));
    menu.style.setProperty("--wheel-scale", scale);
    menu.style.left = `${x - size / 2}px`;
    menu.style.top = `${y - size / 2}px`;
  }
  preparePlacement3d() {
    this.setGridType("surface");
    this.settings.planeVisibility = { XY: true, XZ: false, YZ: false };
    document
      .querySelectorAll("[data-plane]")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(this.settings.planeVisibility[button.dataset.plane]),
        ),
      );
  }
  setMode(mode) {
    this.mode = mode;
    this.glView.placementPointer = null;
    if (mode === "3d" && this.activeTool !== "select")
      this.preparePlacement3d();
    $("snapToggle").classList.toggle(
      "hidden",
      mode !== "2d" && this.activeTool === "select",
    );
    $("btn2d").classList.toggle("active", mode === "2d");
    $("btn3d").classList.toggle("active", mode === "3d");
    $("views2d").classList.toggle("hidden", mode !== "2d");
    $("view3d").classList.toggle("hidden", mode !== "3d");
    this.dirty2d = true;
    this.finishScale();
    if (mode === "3d") this.invalidate();
    else
      requestAnimationFrame(() => {
        for (const v of Object.values(this.views)) if (!v.hasFitted) v.fit();
        this.dirty2d = true;
      });
  }
  focus3d() {
    const s = this.settings,
      r = Math.max(s.dimX, s.dimY, s.dimZ) / s.worldScale;
    this.glView.cam.pos = [r * 0.4, r * 0.4, r * 0.4];
    this.glView.cam.yaw = (-3 * Math.PI) / 4;
    this.glView.cam.pitch = -Math.asin(1 / Math.sqrt(3));
    this.glView.focusTarget = [0, 0, 0];
  }
  focusAll() {
    this.focus3d();
    for (const v of Object.values(this.views)) v.fit();
    this.invalidate();
  }
  select(sel) {
    this.finishScale();
    this.setTransformMode("move");
    this.selection = sel
      ? sel.type
        ? sel
        : { type: "body", id: sel.id }
      : null;
    this.updateInspector();
    this.updateObjectList();
    this.dirty2d = true;
  }
  selectSceneItem(id) {
    if (this.telescopes?.some((telescope) => telescope.id === id)) {
      this.select({ type: "telescope", id });
      return;
    }
    if ((this.lasers || []).some((l) => l.id === id)) {
      this.select({ type: "laser", id, endpoint: "a" });
      return;
    }
    if (this.bodies.some((b) => b.id === id)) this.select({ type: "body", id });
    else if (this.clocks.some((c) => c.id === id))
      this.select({ type: "clock", id });
    else if (this.rulers.some((r) => r.id === id))
      this.select({ type: "ruler", id });
  }
  removeSceneItem(id) {
    const all =
      this.bodies.length +
      this.clocks.length +
      this.rulers.length +
      (this.lasers || []).length +
      (this.telescopes || []).length;
    const item = this.bodies.find((b) => b.id === id);
    const label =
      item?.name ||
      (this.clocks.some((c) => c.id === id)
        ? "Sat"
        : this.rulers.some((r) => r.id === id)
          ? "Daljinometar"
          : (this.lasers || []).some((l) => l.id === id)
            ? "Laser"
            : this.telescopes?.some((telescope) => telescope.id === id)
              ? "Teleskop"
              : null);
    if (!label) return false;
    this.bodies = this.bodies.filter((b) => b.id !== id);
    this.clocks = this.clocks.filter((c) => c.id !== id);
    this.rulers = this.rulers.filter((r) => r.id !== id);
    this.lasers = (this.lasers || []).filter((l) => l.id !== id);
    this.telescopes = (this.telescopes || []).filter((telescope) => telescope.id !== id);
    if (this.telescopeView?.telescope?.id === id) this.telescopeView.close();
    if (this.activeTool === "laser" && !this.lasers.some((l) => !l.b))
      this.activeTool = "select";
    if (this.selection?.id === id) {
      this.finishScale();
      this.selection = null;
      this.setTransformMode("move");
    }
    if (this.activeTool === "ruler" && !this.rulers.some((r) => r.b === null))
      this.activeTool = "select";
    this.updateInspector();
    this.updateObjectList();
    this.invalidate();
    this.notify(`Uklonjeno iz scene: ${label}.`);
    return (
      this.bodies.length +
        this.clocks.length +
        this.rulers.length +
        (this.lasers || []).length +
        this.telescopes.length ===
      all - 1
    );
  }
  updateObjectList() {
    const list = $("objectList");
    const entries = [
      ...(this.telescopes || []).map((telescope) => ({
        id: telescope.id,
        label: "Teleskop",
        dot: "#9dd9e9",
        kind: "Instrument",
      })),
      ...(this.lasers || []).map((l) => ({
        id: l.id,
        label: "Laser",
        dot: "#ff404d",
        kind: "Instrument",
      })),
      ...this.bodies.map((b) => ({
        id: b.id,
        label: b.name,
        dot: b.color,
        kind:
          b.kind === "star"
            ? "Zvezda"
            : b.kind === "blackhole"
              ? "Crna rupa"
              : b.kind === "asteroid" ? "Asteroid" : "Planeta",
      })),
      ...this.clocks.map((c) => ({
        id: c.id,
        label: "Sat",
        dot: "#bdecb4",
        kind: "Instrument",
      })),
      ...this.rulers.map((r) => ({
        id: r.id,
        label: "Daljinometar",
        dot: "#f1c983",
        kind: "Instrument",
      })),
    ];
    $("objectCount").textContent = entries.length;
    list.innerHTML = entries.length
      ? entries
          .map(
            (x) =>
              `<div class="object-entry ${this.selection?.id === x.id ? "active" : ""}"><button type="button" class="object-select" data-select-id="${safe(x.id)}" title="Selektuj: ${safe(x.label)}"><span class="dot" style="background:${safe(x.dot)}"></span><span class="object-label">${safe(x.label)}</span></button><button type="button" class="object-trash" data-delete-id="${safe(x.id)}" title="Ukloni ${safe(x.label)} iz scene" aria-label="Obriši ${safe(x.label)} iz scene"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v7M14 10v7"/></svg></button></div>`,
          )
          .join("")
      : '<div class="empty-scene-list">Nema objekata na sceni.<small>Space → dodaj planetu, zvezdu, sat…</small></div>';
    this.syncQuickPanels();
  }
  refreshInspectorIfIdle() {
    if (!$("inspectorContent").contains(document.activeElement))
      this.updateInspector();
  }
  // Inspektor prikazuje svojstva izabrane stavke i razlikuje fizi?ke rezultate od uve?ane ilustracije.
  updateInspector() {
    const out = $("inspectorContent"),
      sel = this.selection;
    $("deselect").disabled = !sel;
    if (!sel) {
      out.innerHTML = "";
      return;
    }
    const b = this.selectedBody();
    let html = "";
    if (b) {
      const kindName = tools.find(([kind]) => kind === b.kind)?.[2] ?? "PLANETA";
      const g = b.kind === "blackhole" ? null : b.gravityG;
      html = `<div class="inner"><div class="type-label">${kindName}</div><h2>${safe(b.name)}</h2>
 <div class="field"><label>Naziv objekta</label><input data-edit="name" value="${safe(b.name)}" maxlength="64"></div>
 <div class="field"><label>Boja</label><input type="color" data-edit="color" value="${safe(b.color)}"></div>
 ${b.kind === "planet" ? `<div class="field"><label for="planetMaterial">Shader površine</label><select id="planetMaterial" data-edit="material">
 ${planetMaterialIndex(b.material) < 0 ? '<option value="" selected disabled>Jednobojna površina</option>' : ""}
 ${PLANET_MATERIALS.map(({id, name}) => `<option value="${id}" ${b.material === id ? "selected" : ""}>${name}</option>`).join("")}
 </select></div>` : ""}
 <div class="field"><label>Prečnik · km ${b.kind === "blackhole" ? "(horizont)" : ""}</label>${numInput("diameter", b.diameter)}</div>
 ${b.kind !== "blackhole" ? `<div class="field"><label>Površinska gravitacija · × g⊕</label>${numInput("gravityG", g)}</div>` : ""}
 <div class="field"><label>Specular (0–1)</label>${numInput("specular", b.specular)}</div>
 <div class="field"><label for="collisionMode">Ponašanje pri sudaru</label><select id="collisionMode" data-edit="collisionMode">
 ${COLLISION_MODES.map(({id, label}) => `<option value="${id}" ${(b.collisionMode ?? "soft") === id ? "selected" : ""}>${label}</option>`).join("")}
 </select></div>
 ${b.kind === "star" ? `<div class="field"><label><input type="checkbox" data-edit="rayTracing" ${b.rayTracing !== false ? "checked" : ""}> Ray tracing · osvetljenje planeta</label></div><div class="field"><label>Intenzitet svetlosti · ×</label>${numInput("lightIntensity", b.lightIntensity ?? 1)}</div><p class="helper">Direktna svetlost i senke drugih tela. Jačina opada sa kvadratom udaljenosti; 0 isključuje osvetljenje. Sjaj same zvezde ostaje vidljiv.</p>` : ""}
 <div class="type-label" style="margin-top:17px">COORDINATES · KM</div>${["X", "Y", "Z"].map((n, k) => `<div class="field"><label>${n} koordinata</label>${numInput("pos" + k, b.pos[k])}</div>`).join("")}
 <div class="type-label">POČETNO KRETANJE</div>
 <div class="field"><label>Početna brzina · km/s</label>${numInput("initialSpeed", initialMotion(b, this.simulation, this.settings).speed)}</div>
 <div class="field"><label>Konstantno ubrzanje · km/s²</label>${numInput("acceleration", b.acceleration ?? 0)}</div>
 <p class="helper">Pozitivna vrednost povećava brzinu, negativna koči do mirovanja. Iz mirovanja telo kreće u smeru vektora kretanja.</p>
 <label><input type="checkbox" data-edit="showVelocity" ${b.showVelocity ? "checked" : ""}> Vektor kretanja</label>
 <details><summary>Komponente početne brzine</summary>${["X", "Y", "Z"].map((axis, i) => `<div class="field"><label>V${axis} · km/s</label>${numInput("velocity" + i, (this.simulation?.initial.get(b)?.velocity ?? b.velocity)?.[i] ?? 0)}</div>`).join("")}</details>
 ${b.showVelocity ? '<p class="helper">Klikni crvenu strelicu i pomeri njen vrh pomoću gizma.</p>' : ""}
 ${this.simulation?.initial.has(b) ? '<p class="helper">Izmene početne brzine, smera i ubrzanja primenjuju se nakon reseta.</p>' : ""}
 <div class="statbox"><div class="k">IZVEDENA MASA</div><div class="v">${num(massFromBody(b), 4)} kg</div></div>
 <div class="readout"><span class="k">Švarcšildov radijus:</span><br><b>${num(rsKm(b), 9)} km</b></div>
 <button class="subtle full" id="focusSelected">◎ &nbsp; Fokusiraj kameru (F)</button><button class="subtle danger full" id="deleteSelected">Ukloni iz scene</button></div>`;
    } else if (sel.type === "node") {
      const p0 = sel.pos,
        extent = [this.settings.dimX, this.settings.dimY, this.settings.dimZ];
      const metric = nodeMetricOffset(p0, this.bodies, extent);
      const offset = sel.plane
        ? null
        : visualDisplacement(p0, this.bodies, this.settings.amplifier, extent);
      const pVisual = sel.plane
        ? this.glView.displayNode(p0, sel.plane)
        : p0.map((n, k) => n + offset[k]);
      const visual = pVisual.map((n, k) => n - p0[k]);
      const visualLength = Math.hypot(...visual),
        c = clockResults(p0, this.bodies);
      const coords = (p) =>
        ["X", "Y", "Z"]
          .map(
            (axis, k) =>
              `<div class="readout"><span class="k">${axis}:</span><b>${num(p[k], 8)} km</b></div>`,
          )
          .join("");
      html = `<div class="inner"><div class="type-label">GRID INSPECTOR</div><h2>Čvor mreže${sel.plane ? " · " + sel.plane.label : ""}</h2>
  <div class="type-label">P₀ · NEUTRALNA POZICIJA (BEZ TELA)</div>${coords(p0)}
  <div class="type-label" style="margin-top:16px">Pᵥ · PRIKAZANA POZICIJA</div>${coords(pVisual)}
  <div class="statbox"><div class="k">METRIČKI VIŠAK RADIJALNE DUŽINE · BEZ MNOŽIOCA</div><div class="v" data-metric-excess="${metric.valid ? metric.excessKm : ""}">${metric.valid ? num(metric.excessKm, 12) + " km" : "NEDOSTUPNO"}</div></div>
  <div class="readout"><span class="k">Radijalna projekcija ΔX / ΔY / ΔZ · BEZ MNOŽIOCA:</span><br><b>${metric.valid ? metric.vectorKm.map((v) => num(v, 12)).join(" / ") + " km" : "—"}</b></div>
  <div class="readout"><span class="k">Referentna sfera (radijus od najbližeg tela):</span><br><b>${num(metric.referenceKm, 6)} km</b></div>
  <div class="readout"><span class="k">Način proračuna:</span><br><b>${!metric.valid ? "Nedostupno za ovu poziciju" : !this.bodies.length ? "Ravna geometrija" : metric.exact ? "Egzaktno spoljašnje rešenje" : "Aproksimacija slabog polja"}</b></div>
  <div class="statbox"><div class="k">VIZUELNI POMAK · MNOŽILAC ${num(this.settings.amplifier, 0)}×</div><div class="v">${num(visualLength, 8)} km</div></div>
  <div class="readout"><span class="k">ΔX / ΔY / ΔZ (samo prikaz):</span><br>${visual.map((x) => num(x, 8)).join(" / ")} km</div>
  <div class="readout"><span class="k">Brzina sata u odnosu na daleki sat:</span><br><b>${c.alpha == null ? "NEDOSTUPNO" : num(c.alpha, 15)} ×</b></div>
  <div class="readout"><span class="k">Kašnjenje za jedan dan:</span><br><b>${num(c.dayLagMicroseconds, 9)} μs</b></div>
  <div class="caution">${safe(metric.reason)}. Metrički višak dužine je fizički definisano poređenje za navedenu putanju i referentnu sferu; nije jedinstven „pomeraj tačke“ u opštoj relativnosti. Taj rezultat i protok vremena nisu množeni koeficijentom. Vizuelno preslikavanje koristi kontinualno metričko radijalno istezanje (sa regularizacijom unutar tela), bez oštre granice i bez limita na dimenzije mreže. U 2D pogledima P₀ je izvorni čvor, Pᵥ prikazani čvor, a isprekidana strelica je razlika prikaza — ne putanja fizičkog kretanja.</div></div>`;
    } else if (sel.type === "clock") {
      const c = this.clocks.find((q) => q.id === sel.id);
      if (!c) {
        this.select(null);
        return;
      }
      const result = clockResults(c.pos, this.bodies);
      html = `<div class="inner"><div class="type-label">RELATIVISTIC CLOCK</div><h2>◷ Sat</h2>${["X", "Y", "Z"].map((v, i) => `<div class="readout"><span class="k">${v}:</span> <b>${num(c.pos[i], 3)} km</b></div>`).join("")}<div class="statbox"><div class="k">PROTOK VREMENA / DALEKI SAT</div><div class="v">${num(result.alpha, 15)} ×</div></div><div class="readout"><span class="k">Kašnjenje za 24 časa:</span><br><b>${num(result.dayLagMicroseconds, 9)} μs</b></div><div class="readout"><span class="k">U odnosu na sat na Zemlji:</span><br><b>${num(result.earthRatio, 15)} ×</b></div><div class="caution">${safe(result.earthNote)}. ${safe(result.reason)}.</div></div>`;
    } else if (sel.type === "telescope") {
      html = '<div class="inner"><h2>Teleskop</h2><button id="openTelescope" class="subtle full">Pogled kroz teleskop</button><button id="selectTelescopeAim" class="subtle full">Izaberi tačku smera</button></div>';
    } else if (sel.type === "laser") {
      const laser = this.lasers.find((l) => l.id === sel.id);
      if (!laser) {
        this.select(null);
        return;
      }
      const trace = instrumentGeometry(this).lasers.find(
        (l) => l.id === sel.id,
      );
      const status = {
        pending: "Izaberi tačku smera",
        direction: "Izvor i smer moraju biti različite tačke",
        escaped: "Zrak nastavlja ka beskonačnosti",
        blocked: "Zrak je pogodio površinu tela",
        captured: "Zrak je stigao do horizonta",
        limit: "Dostignuta granica proračuna",
      }[trace.status];
      html = `<div class="inner"><div class="type-label">SVETLOSNI ZRAK</div><h2>Laser</h2><div class="readout">${status}</div><label>Debljina zraka (px)<input type="range" min="0.5" max="6" step="0.1" value="${laser.width}" data-edit="laserWidth"></label><div class="readout">Klikni ikonicu izvora ili tačku smera, pa pomeri gizmo. Drugi klik pri crtanju određuje smer, ne kraj zraka.</div><div class="caution">Približna putanja svetlosti u statičkom gravitacionom polju. ${trace.strong ? "Jako polje: rezultat je samo ilustracija, ne tačna geodezika. " : ""}Zrak se računa do daleke oblasti scene; beskonačnost se prikazuje produžetkom. Vizuelni množilac menja prikaz, ne fizički proračun.</div></div>`;
      if (sel.endpoint === "b" && laser.b)
        html += '<button id="openLaserObserver" class="subtle full">Pogled prema laseru</button>';
    } else if (sel.type === "ruler") {
      const r = this.rulers.find((q) => q.id === sel.id);
      if (!r) {
        this.select(null);
        return;
      }
      let res = r.b ? distanceResult(r.a, r.b, this.bodies, 256) : null;
      html = `<div class="inner"><div class="type-label">DISTANCE MEASUREMENT</div><h2>⌁ Daljinometar</h2><div class="statbox"><div class="k">EUKLIDSKI</div><div class="v">${res ? num(res.eu, 8) + " km" : "Izaberi tačku B"}</div></div><div class="statbox"><div class="k">SOPSTVENA DUŽINA ZADATE PRAVE</div><div class="v">${res ? num(res.proper, 8) + " km" : "—"}</div></div><div class="readout"><span class="k">Razlika:</span><br><b>${res && res.valid ? num(res.excess, 9) + " km" : "—"}</b></div><div class="caution">${res?.valid === false ? "Putanja prolazi kroz oblast u kojoj model nije podržan." : "Ovo je dužina zadate koordinatne prave, ne najkraća prostorna geodezika."}</div></div>`;
    }
    out.innerHTML = html;
  }
  editSelected(target) {
    if (
      this.selection?.type === "laser" &&
      target.dataset.edit === "laserWidth"
    ) {
      const laser = this.lasers.find((l) => l.id === this.selection.id);
      const width = Number(target.value);
      if (laser && Number.isFinite(width)) {
        laser.width = Math.max(0.5, Math.min(6, width));
        this.invalidate();
      }
      return;
    }
    const b = this.selectedBody();
    if (!b || !target.matches("[data-edit]")) return;
    const field = target.dataset.edit;
    if (field === "initialSpeed" || field === "showVelocity") {
      const motion = initialMotion(b, this.simulation, this.settings);
      if (field === "initialSpeed")
        setInitialMotion(
          b,
          this.simulation,
          parseLocale(target.value),
          motion.offset,
        );
      else {
        b.showVelocity = target.checked;
        b.velocityHandle ??= motion.offset.slice();
        if (!b.showVelocity) delete this.selection.endpoint;
      }
      this.updateInspector();
    } else if (field === "rayTracing" && b.kind === "star") {
      b.rayTracing = target.checked;
    } else if (field === "name") {
      b.name = target.value.trim().slice(0, 64) || "Novo telo";
    } else if (field === "color") {
      b.color = target.value;
    } else if (field === "material" && b.kind === "planet") {
      if (planetMaterialIndex(target.value) < 0) return;
      b.material = target.value;
      this.dirty2d = true;
      return;
    } else if (field === "collisionMode") {
      if (COLLISION_MODES.some(({ id }) => id === target.value)) b.collisionMode = target.value;
      return;
    } else {
      let v = parseLocale(target.value);
      if (!Number.isFinite(v)) return;
      if (field === "diameter") this.resizeBody(b, v);
      else if (field === "acceleration") b.acceleration = v;
      else if (field === "gravityG") {
        b.gravityG = Math.max(0, v);
        b.mass = null;
      } else if (field === "specular") b.specular = Math.max(0, Math.min(1, v));
      else if (field === "lightIntensity" && b.kind === "star")
        b.lightIntensity = Math.max(0, Math.min(10000, v));
      else if (field.startsWith("pos")) b.pos[Number(field.at(-1))] = v;
      else if (field.startsWith("velocity")) {
        const motion = initialMotion(b, this.simulation, this.settings);
        const components = (
          this.simulation?.initial.get(b)?.velocity ??
          b.velocity ?? [0, 0, 0]
        ).slice();
        components[Number(field.at(-1))] = v;
        const speed = Math.hypot(...components);
        const offset = speed
          ? components.map((c) => (c / speed) * Math.hypot(...motion.offset))
          : motion.offset;
        setInitialMotion(b, this.simulation, speed, offset);
        this.updateInspector();
      }
    }
    this.updateObjectList();
    this.invalidate();
  }
  makeBody(pos, kind) {
    const templates = {
      planet: {
        diameter: 12742,
        gravityG: 1,
        color: "#68b8e9",
        specular: 0.52,
      },
      star: {
        diameter: 1392700,
        gravityG: 27.9,
        color: "#ffd17d",
        specular: 0.18,
        rayTracing: true,
        lightIntensity: 1,
      },
      blackhole: {
        diameter: 60,
        gravityG: 0,
        color: "#070d17",
        specular: 0,
      },
      asteroid: {
        diameter: 525,
        gravityG: 0.025,
        color: "#b5b2ab",
        specular: 0,
      },
    };
    const id = "body-" + Date.now() + "-" + ++nextSceneBodyId,
      scriptName = nextScriptName(kind, this.bodies, this.simulation?.absorbed),
      b = { id, kind, name: scriptName, scriptName, pos: pos.slice(), mass: null, ...templates[kind] };
    if (kind === "planet") {
      const index = Math.floor(Math.random() * PLANET_MATERIALS.length);
      b.material = PLANET_MATERIALS[index].id;
      b.color = PLANET_MATERIALS[index].colors[1];
    }
    return b;
  }
  createAt(pos, kind) {
    const b = this.makeBody(pos, kind);
    this.bodies.push(b);
    this.select({ type: "body", id: b.id });
    this.activeTool = "select";
    this.updateObjectList();
    this.invalidate();
    this.notify(`Dodat objekat: ${b.name}. Svojstva menjaj u levom panelu.`);
  }
  runSceneScript(source, startLine = 1) {
    const added = new Set();
    const lookup = name => this.bodies.find(body => body.scriptName === name);
    let count = 0;
    try {
      for (const command of sceneCommands(source, lookup, startLine, this.simulation?.absorbed)) {
        if (count === 0) this.finishScale();
        const { type, body, name, scriptName, position, diameter, speed, acceleration, offset } = command;
        if (type === "create") {
          const created = this.makeBody([0, 0, 0], command.kind);
          this.bodies.push(created);
          added.add(created);
        } else if (type === "delete") {
          this.bodies.splice(this.bodies.indexOf(body), 1);
          added.delete(body);
        } else if (name !== undefined) Object.assign(body, { name, scriptName });
        else if (position) body.pos = position;
        else if (diameter !== undefined) this.resizeBody(body, diameter);
        else if (acceleration !== undefined) body.acceleration = acceleration;
        else {
          const motion = initialMotion(body, this.simulation, this.settings);
          setInitialMotion(body, this.simulation, speed ?? motion.speed, offset ?? motion.offset);
          if (offset) body.showVelocity = true;
        }
        count++;
      }
      return { count, names: [...added].map(body => body.scriptName) };
    } catch (error) {
      error.appliedCommands = count;
      throw error;
    } finally {
      if (count) {
        const lastAdded = [...added].at(-1);
        if (lastAdded) this.select({ type: "body", id: lastAdded.id });
        else if (this.selection?.type === "body" && !this.selectedBody()) this.select(null);
        else {
          this.updateInspector();
          this.updateObjectList();
        }
        this.invalidate();
      }
    }
  }
  handleToolClick(pos) {
    if (this.activeTool === "telescope") {
      const { dimX, dimY, dimZ } = this.settings;
      const telescope = createTelescope(pos, this.bodies, 0.14 * Math.min(dimX, dimY, dimZ));
      this.telescopes.push(telescope);
      this.activeTool = "select";
      this.select({ type: "telescope", id: telescope.id });
      this.invalidate();
      return;
    }
    if (this.activeTool === "laser") {
      this.lasers ??= [];
      let pending = this.lasers.find((l) => !l.b);
      if (!pending) {
        pending = {
          id: "laser-" + Date.now(),
          a: pos.slice(),
          b: null,
          width: 1.2,
        };
        this.lasers.push(pending);
        this.notify("Laser: drugim klikom odredi smer zraka.");
      } else {
        if (Math.hypot(...pos.map((v, i) => v - pending.a[i])) === 0) {
          this.notify("Izaberi tačku smera različitu od izvora.");
          return;
        }
        pending.b = pos.slice();
        this.activeTool = "select";
      }
      this.select({
        type: "laser",
        id: pending.id,
        endpoint: pending.b ? "b" : "a",
      });
      this.updateObjectList();
      this.invalidate();
      return;
    }
    if (["planet", "star", "blackhole", "asteroid"].includes(this.activeTool)) {
      this.createAt(pos, this.activeTool);
      return;
    }
    if (this.activeTool === "clock") {
      const id = "clock-" + Date.now();
      this.clocks.push({ id, pos });
      this.select({ type: "clock", id });
      this.activeTool = "select";
      this.updateObjectList();
      this.invalidate();
      return;
    }
    if (this.activeTool === "ruler") {
      let pending = this.rulers.find((r) => !r.b);
      if (!pending) {
        pending = { id: "ruler-" + Date.now(), a: pos, b: null };
        this.rulers.push(pending);
        this.notify("Daljinometar: izaberi drugu tačku u TOP pogledu.");
      } else {
        pending.b = pos;
        this.activeTool = "select";
        this.notify("Merenje je završeno.");
      }
      this.select({ type: "ruler", id: pending.id });
      this.updateObjectList();
      this.invalidate();
    }
  }
  // Doga?aji jednog ortografskog pogleda: izbor, postavljanje, pomeranje i skaliranje.
  attach2d(view) {
    const can = view.canvas;
    can.addEventListener("contextmenu", (e) => e.preventDefault());
    can.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (this.scaleDrag) return;
        const r = can.getBoundingClientRect(),
          x = e.clientX - r.left,
          y = e.clientY - r.top,
          at = view.fromScreen(x, y),
          f = e.deltaY < 0 ? 1.19 : 1 / 1.19;
        view.ppu = Math.max(
          (0.00005 * this.settings.worldScale) / 1e7,
          Math.min((5e5 * this.settings.worldScale) / 1e7, view.ppu * f),
        );
        const projected = view.screen(at);
        view.pan[0] += (projected[0] - x) / view.ppu;
        view.pan[1] -= (projected[1] - y) / view.ppu;
        this.dirty2d = true;
      },
      { passive: false },
    );
    can.addEventListener("pointerdown", (e) => {
      if (this.scaleDrag) return;
      const rect = can.getBoundingClientRect(),
        x = e.clientX - rect.left,
        y = e.clientY - rect.top;
      can.setPointerCapture(e.pointerId);
      if (e.button === 1 || e.button === 2) {
        view.drag = {
          type: "pan",
          x,
          y,
          pan: view.pan.slice(),
        };
        return;
      }
      const sel = this.selectedTransformTarget();
      if (
        e.button === 0 &&
        sel &&
        this.beginScale(x, y, view.screen(sel.pos))
      ) {
        view.drag = { type: "scale" };
        return;
      }
      if (
        this.activeTool === "select" &&
        this.selection?.endpoint !== "velocity"
      ) {
        const arrow = hitVelocityArrow(this, (p) => view.screen(p), x, y);
        if (arrow) {
          this.select(arrow);
          return;
        }
      }
      if (this.activeTool === "select" && this.selection?.type === "telescope") {
        const handle = view.hitInstrument(x, y);
        if (handle?.id === this.selection.id && handle.endpoint !== this.selection.endpoint) {
          this.select(handle);
          return;
        }
      }
      const axis = this.transformMode === "scale" ? null : view.findGizmo(x, y);
      if (axis !== null && sel) {
        view.drag = { type: "gizmo", x, y, axis, origin: sel.pos.slice() };
        return;
      }
      if (this.activeTool !== "select") {
        if (view.kind !== "top") {
          this.notify(
            "Nova tela i instrumente postavljaš klikom u TOP (XY) prikazu.",
          );
          return;
        }
        this.handleToolClick(
          this.snap2d
            ? view.findSnapPoint(x, y)?.pos || view.fromScreen(x, y)
            : view.fromScreen(x, y),
        );
        return;
      }
      const instrument =
        hitVelocityArrow(this, (p) => view.screen(p), x, y) ||
        view.hitInstrument(x, y);
      if (instrument) {
        this.select(instrument);
        return;
      }
      const body = view.findObject(x, y);
      if (body) {
        this.select({ type: "body", id: body.id });
        return;
      }
      const node = view.findNode(x, y);
      this.select(node ? { type: "node", pos: node } : null);
    });
    can.addEventListener("pointermove", (e) => {
      const rect = can.getBoundingClientRect(),
        x = e.clientX - rect.left,
        y = e.clientY - rect.top;
      if (this.snap2d && this.mode === "2d") {
        view.snapHover = view.findSnapPoint(x, y);
        this.dirty2d = true;
      }
      if (!view.drag) return;
      const d = view.drag;
      if (d.type === "scale") {
        this.moveScale(x, y);
        return;
      }
      if (d.type === "pan") {
        view.pan = [
          d.pan[0] - (x - d.x) / view.ppu,
          d.pan[1] + (y - d.y) / view.ppu,
        ];
        this.dirty2d = true;
        return;
      }
      if (d.type === "gizmo") {
        const b = this.selectedTransformTarget();
        if (!b) return;
        const i = view.kind === "left" ? 1 : 0;
        const axis = d.axis;
        for (const component of Array.isArray(axis) ? axis : [axis]) {
          const pixels = component === i ? x - d.x : d.y - y;
          const proposed = d.origin[component] + pixels * this.settings.worldScale / view.ppu;
          b.pos[component] = this.snap2d ? view.snapAxis(component, proposed) : proposed;
        }
        b.commit?.(b.pos);
        this.invalidate(true);
        this.updateInspector();
      }
    });
    can.addEventListener("pointerleave", () => {
      view.snapHover = null;
      this.dirty2d = true;
    });
    const up = (e) => {
      if (view.drag?.type === "gizmo") this.invalidate();
      if (view.drag?.type === "scale") this.finishScale(e.type !== "pointerup");
      view.drag = null;
    };
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
      can.addEventListener(event, up);
    can.addEventListener("dblclick", () => {
      view.fit();
      this.dirty2d = true;
    });
  }
  // Doga?aji perspektivnog pogleda. Pomeranje tela prati projekciju izabrane prostorne ose.
  attach3d() {
    const can = $("canvas3d"),
      gl = this.glView;
    let dragging = null;
    can.addEventListener("contextmenu", (e) => e.preventDefault());
    can.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (!this.scaleDrag) gl.zoom(e.deltaY);
      },
      { passive: false },
    );
    can.addEventListener("pointerdown", (e) => {
      if (this.scaleDrag) return;
      can.setPointerCapture(e.pointerId);
      let r = can.getBoundingClientRect(),
        x = e.clientX - r.left,
        y = e.clientY - r.top;
      if (e.button === 2) {
        dragging = { type: "camera", x, y };
        return;
      }
      if (e.button === 0) {
        if (this.activeTool !== "select") {
          const point = gl.findPlacementPoint(x, y);
          if (!point) {
            this.notify("Kamera ne se?e horizontalnu ravan Z=0.");
            return;
          }
          this.handleToolClick(point.pos);
          if (this.activeTool === "select") {
            gl.placementPointer = null;
            $("snapToggle").classList.add("hidden");
            $("toolHint").textContent = "Space: alati";
          }
          return;
        }
        const selected = this.selectedBody();
        const center = selected && gl.positionToScreen(selected.pos);
        if (center && this.beginScale(x, y, center)) {
          dragging = { type: "scale" };
          return;
        }
        if (!e.altKey && this.selection?.endpoint !== "velocity") {
          const arrow = hitVelocityArrow(
            this,
            (p) => gl.positionToScreen(p),
            x,
            y,
          );
          if (arrow) {
            this.select(arrow);
            return;
          }
        }
        if (!e.altKey && this.selection?.type === "telescope") {
          const handle = gl.hitInstrument(x, y);
          if (handle?.id === this.selection.id && handle.endpoint !== this.selection.endpoint) {
            this.select(handle);
            return;
          }
        }
        const g =
          this.transformMode === "scale" || e.altKey ? null : gl.gizmoHit(x, y);
        if (g) {
          const start = g.axes ? gl.rayToPlane(x, y, g.normal, g.offset) : null;
          if (g.axes && !start) return;
          dragging = {
            type: "gizmo",
            start,
            x,
            y,
            origin: this.selectedTransformTarget().pos.slice(),
            g,
          };
          return;
        }
        const instrument = e.altKey
          ? null
          : hitVelocityArrow(this, (p) => gl.positionToScreen(p), x, y) ||
            gl.hitInstrument(x, y);
        if (instrument) {
          this.select(instrument);
          return;
        }
        const b = e.altKey ? null : gl.hitTest(x, y);
        if (b) {
          this.select({ type: "body", id: b.id });
          return;
        }
        const node = gl.findNode(x, y);
        this.select(
          node ? { type: "node", pos: node.pos, plane: node.plane } : null,
        );
      }
    });
    can.addEventListener("dblclick", (e) => {
      const r = can.getBoundingClientRect(),
        b = gl.hitTest(e.clientX - r.left, e.clientY - r.top);
      if (b) {
        this.select({ type: "body", id: b.id });
        gl.focusBody(b);
      }
    });
    can.addEventListener("pointerleave", () => {
      gl.placementPointer = null;
    });
    can.addEventListener("pointermove", (e) => {
      const rect = can.getBoundingClientRect(),
        x = e.clientX - rect.left,
        y = e.clientY - rect.top;
      gl.placementPointer = [x, y];
      if (!dragging) return;
      if (dragging.type === "scale") {
        this.moveScale(x, y);
        return;
      }
      if (dragging.type === "camera") {
        gl.orient(x - dragging.x, y - dragging.y);
        dragging.x = x;
        dragging.y = y;
        return;
      }
      const b = this.selectedTransformTarget();
      if (!b) return;
      const g = dragging.g;
      if (g.axes) {
        const point = gl.rayToPlane(x, y, g.normal, g.offset);
        if (!point) return;
        for (const axis of g.axes)
          b.pos[axis] = dragging.origin[axis] + (point[axis] - dragging.start[axis]);
      } else {
        const dx = g.tip[0] - g.origin[0],
          dy = g.tip[1] - g.origin[1],
          l = dx * dx + dy * dy;
        const t =
          g.endOn || l < 1
            ? -(y - dragging.y) / 96
            : ((x - dragging.x) * dx + (y - dragging.y) * dy) / l;
        b.pos[g.axis] = dragging.origin[g.axis] + g.km * t;
      }
      b.commit?.(b.pos);
      this.invalidate(true);
      this.updateInspector();
    });
    const up = (e) => {
      if (dragging?.type === "gizmo") this.invalidate();
      if (dragging?.type === "scale") this.finishScale(e.type !== "pointerup");
      dragging = null;
    };
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
      can.addEventListener(event, up);
  }
  // Glavna petlja: 3D se osve?ava svakog frejma, a 2D samo kada je ozna?en kao promenjen.
  updateSimulationControls() {
    const sim = this.simulation;
    $("simPlay").textContent = sim.running ? "Ⅱ" : "▶";
    $("simPlay").setAttribute("aria-pressed", String(sim.running));
    $("simPlay").title = sim.running
      ? "Pauziraj simulaciju"
      : "Pokreni simulaciju";
    $("simPlay").setAttribute("aria-label", $("simPlay").title);
    $("simReset").disabled = !sim.initial.size;
    $("simTime").textContent = num(sim.elapsed, 2) + " s";
  }
  renderLaserObserver(time) {
    if (!this.observerLaserId) return;
    if (this.observerKey === null || time - (this.observerUpdated ?? 0) > 150) {
      this.observerUpdated = time;
      const laser = this.lasers.find(l => l.id === this.observerLaserId);
      if (!laser) {
        this.observerLaserId = null;
        this.dirty2d = true;
        $("laserObserver").classList.add("hidden");
        return;
      }
      const key = JSON.stringify([laser.a, laser.b, this.bodies]);
      if (key !== this.observerKey) {
        this.observerKey = key;
        this.observerResult = observeLaser(laser, this.bodies);
        this.dirty2d = true;
      }
    }
    const result = this.observerResult;
    if (!result) return;
    const markers = $("laserObserverCanvas");
    const zoom = this.observerZoom ?? 1;
    const scene = $("laserObserverScene");
    scene.classList.toggle("hidden", !result.camera);
    if (result.camera && scene.clientWidth) {
      const renderer = this.observerView ??= new Renderer3D(scene, this);
      const { position, forward, up, distance } = result.camera;
      const worldScale = this.settings.worldScale;
      renderer.cam.pos = position.map(value => value / worldScale);
      renderer.cam.forward = forward;
      renderer.cam.up = up;
      renderer.cam.fov = observerFieldOfView(zoom);
      renderer.cam.near = distance / worldScale * 1e-5;
      renderer.focusTarget = renderer.cam.pos.map(
        (value, i) => value + forward[i] * distance / worldScale,
      );
      renderer.render(true);
    }
    drawObserver(markers, result, $("laserObserverAngle"), zoom);
  }
  frame(time) {
    let dt = Math.min(0.05, (time - this.lastTime) / 1000 || 0.016);
    this.lastTime = time;
    if (this.simulation.running && time - this.lastSimulationFrame >= 50) {
      const seconds = Math.min(0.5, (time - this.lastSimulationFrame) / 1000);
      this.lastSimulationFrame = time;
      const revision = this.simulation.sceneRevision;
      this.simulation.advance(this.bodies, seconds);
      if (revision !== this.simulation.sceneRevision) {
        if (this.selection?.type === "body" && !this.selectedBody())
          this.select(null);
        this.updateObjectList();
        this.updateInspector();
      }
      this.gridVersion++;
      this.dirty2d = this.glView.gridStale = true;
      this.updateSimulationControls();
      if (time - (this.lastSimulationInspector ?? 0) > 250) {
        this.lastSimulationInspector = time;
        this.refreshInspectorIfIdle();
      }
    }
    this.frameCount++;
    if (time - this.lastFps > 1000) {
      $("fps").textContent =
        `${Math.round((this.frameCount * 1000) / (time - this.lastFps))} fps`;
      this.frameCount = 0;
      this.lastFps = time;
    }
    this.renderLaserObserver(time);
    this.telescopeView?.render();
    if (this.mode === "3d") {
      if (!this.scaleDrag) this.glView.updateCamera(this.keys, dt);
      this.glView.render();
    } else if (this.dirty2d) {
      for (const v of Object.values(this.views))
        if (v.canvas.clientWidth > 0 && v.canvas.clientHeight > 0) v.render();
      this.dirty2d = false;
    }
    requestAnimationFrame((t) => this.frame(t));
  }
}
try {
  window.app = new Application();
} catch (err) {
  console.error(err);
  const error = document.createElement("div");
  error.style.cssText =
    "position:fixed;inset:15%;z-index:9999;background:#1d2d3f;border:1px solid #b66565;border-radius:12px;padding:25px;font:16px system-ui;overflow:auto";
  error.textContent =
    "Greška pri inicijalizaciji WebGL aplikacije: " + err.message;
  document.body.appendChild(error);
}

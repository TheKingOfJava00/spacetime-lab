import { V } from "./math.js";
import { Renderer3D } from "./render3d.js";
import { setupObserverWindow } from "./observer.js";

export function createTelescope(pos, bodies, handleDistance = 1e6) {
  let direction = [0, 1, 0];
  let nearest = Infinity;
  for (const body of bodies) {
    const offset = V.sub(body.pos, pos);
    const distance = V.norm(offset);
    if (distance > 0 && distance < nearest) {
      direction = offset;
      nearest = distance;
    }
  }
  return {
    id: "telescope-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    pos: pos.slice(),
    aim: V.add(pos, V.mul(V.unit(direction), handleDistance)),
    focalLength: 400,
    eyepiece: 32,
    apparentField: 50,
    showOrbits: false,
  };
}

export function telescopeOrientation(telescope) {
  const [x, y, z] = V.sub(telescope.aim, telescope.pos);
  return { yaw: Math.atan2(x, y), pitch: Math.atan2(z, Math.hypot(x, y)) };
}

export function telescopeOptics(telescope) {
  const magnification = telescope.focalLength / telescope.eyepiece;
  const apparentHalfAngle = telescope.apparentField * Math.PI / 360;
  const fov = 2 * Math.atan(Math.tan(apparentHalfAngle) / magnification);
  return { magnification, fov };
}

export class TelescopeView {
  constructor(panel, viewport, app) {
    this.panel = panel;
    this.app = app;
    this.canvas = panel.querySelector("canvas");
    this.magnificationReadout = panel.querySelector("[data-magnification]");
    this.fieldReadout = panel.querySelector("[data-actual-field]");
    this.controls = [...panel.querySelectorAll("[data-optics]")];
    setupObserverWindow(panel, viewport);
    panel.querySelector("header button").addEventListener("click", () => this.close());
    for (const input of this.controls) {
      input.addEventListener("input", () => {
        if (!this.telescope) return;
        const key = input.dataset.optics;
        if (input.type === "checkbox") this.telescope[key] = input.checked;
        else if (Number.isFinite(input.valueAsNumber)) {
          this.telescope[key] = Math.max(+input.min, Math.min(+input.max, input.valueAsNumber));
        }
        this.updateReadout();
      });
      input.addEventListener("change", () => this.syncControls());
    }
    this.canvas.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      const bounds = this.canvas.getBoundingClientRect();
      const radius = bounds.width / 2;
      const distance = Math.hypot(
        event.clientX - bounds.left - radius,
        event.clientY - bounds.top - radius,
      );
      if (distance > radius) return;
      this.canvas.setPointerCapture(event.pointerId);
      this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      this.canvas.style.cursor = "grabbing";
      event.preventDefault();
      event.stopPropagation();
    });
    this.canvas.addEventListener("pointermove", event => {
      if (this.drag?.id !== event.pointerId || !this.telescope) return;
      const fov = telescopeOptics(this.telescope).fov;
      const sensitivity = event.shiftKey ? 0.006 : fov / this.canvas.clientWidth;
      let { yaw, pitch } = telescopeOrientation(this.telescope);
      yaw -= (event.clientX - this.drag.x) * sensitivity;
      pitch += (event.clientY - this.drag.y) * sensitivity;
      pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch));
      const distance = V.norm(V.sub(this.telescope.aim, this.telescope.pos)) ||
        0.14 * this.app.settings.dimY;
      const direction = [
        Math.sin(yaw) * Math.cos(pitch),
        Math.cos(yaw) * Math.cos(pitch),
        Math.sin(pitch),
      ];
      this.telescope.aim = V.add(this.telescope.pos, V.mul(direction, distance));
      this.app.dirty2d = true;
      this.drag.x = event.clientX;
      this.drag.y = event.clientY;
    });
    this.canvas.addEventListener("lostpointercapture", () => {
      this.drag = null;
      this.canvas.style.cursor = "";
    });
  }
  open(telescope) {
    this.renderer ??= new Renderer3D(this.canvas, this.app);
    this.telescope = telescope;
    this.syncControls();
    this.panel.classList.remove("hidden");
  }
  close() {
    this.telescope = null;
    this.panel.classList.add("hidden");
  }
  syncControls() {
    if (!this.telescope) return;
    for (const input of this.controls) {
      const value = this.telescope[input.dataset.optics];
      if (input.type === "checkbox") input.checked = value;
      else input.value = value;
    }
    this.updateReadout();
  }
  updateReadout() {
    const { magnification, fov } = telescopeOptics(this.telescope);
    const format = (value, digits) => value.toLocaleString("sr-Latn", {
      maximumFractionDigits: digits,
    });
    this.magnificationReadout.textContent = `${format(magnification, 1)}×`;
    this.fieldReadout.textContent = `${format(fov * 180 / Math.PI, 2)}°`;
  }
  render() {
    const telescope = this.telescope;
    if (!telescope || !this.canvas.clientWidth) return;
    if (!this.app.telescopes.includes(telescope)) {
      this.close();
      return;
    }
    const renderer = this.renderer;
    const scale = this.app.settings.worldScale;
    const { cam } = renderer;
    cam.pos = telescope.pos.map(value => value / scale);
    const { yaw, pitch } = telescopeOrientation(telescope);
    cam.yaw = yaw;
    cam.pitch = pitch;
    cam.fov = telescopeOptics(telescope).fov;
    cam.near = 0.001 / scale;
    cam.physicalSizes = true;
    cam.up = [
      -Math.sin(cam.yaw) * Math.sin(cam.pitch),
      -Math.cos(cam.yaw) * Math.sin(cam.pitch),
      Math.cos(cam.pitch),
    ];
    renderer.focusTarget = cam.pos;
    renderer.render(true, telescope.showOrbits);
  }
}

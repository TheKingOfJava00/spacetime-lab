import { drawInstrumentScene, hitInstrumentScene } from "./instruments.js";
import { drawAsteroid, drawStar, drawLitPlanet, drawPlainBody, planetMaterialIndex } from "./objectShaders.js";
/**
 * Tri ortografska pogleda: TOP (XY), FRONT (XZ) i LEFT (YZ).
 */
import { visualDisplacement, fieldStrength } from "./physics.js";
import {
  drawScaleRing,
  planeHandle,
  insidePlaneHandle,
  drawPlaneHandle,
  gridStyle,
  planeGridColor,
  timeColor,
} from "./math.js";
const AXES = { top: [0, 1, 2], front: [0, 2, 1], left: [1, 2, 0] };
export const GIZMO_SIZE_2D_PX = 84;
export class View2D {
  constructor(canvas, kind, app) {
    this.canvas = canvas;
    this.kind = kind;
    this.app = app;
    this.pan = [0, 0];
    this.ppu = 0.3;
    this.drag = null;
    this.maximized = false;
    this.snapHover = null;
  }
  coords(p) {
    const [i, j] = AXES[this.kind],
      s = this.app.settings.worldScale;
    return [p[i] / s, p[j] / s];
  }
  // Projektuje kilometre u CSS piksele izabrane ravni. Pan i zoom pripadaju samo ovom pogledu.
  screen(p) {
    const [a, b] = this.coords(p);
    return [
      this.canvas.clientWidth / 2 + (a - this.pan[0]) * this.ppu,
      this.canvas.clientHeight / 2 - (b - this.pan[1]) * this.ppu,
    ];
  }
  // Obrnuta projekcija za postavljanje objekata; koordinata normalna na ravan ostaje nula.
  fromScreen(x, y) {
    const s = this.app.settings.worldScale,
      [i, j] = AXES[this.kind],
      q = [0, 0, 0];
    q[i] = (this.pan[0] + (x - this.canvas.clientWidth / 2) / this.ppu) * s;
    q[j] = (this.pan[1] - (y - this.canvas.clientHeight / 2) / this.ppu) * s;
    return q;
  }
  // Obuhvata deformisanu mre?u. Skriveni panel ?eka da dobije stvarne dimenzije.
  fit() {
    if (this.canvas.clientWidth <= 0 || this.canvas.clientHeight <= 0) {
      this.hasFitted = false;
      return;
    }
    this.hasFitted = true;
    const s = this.app.settings,
      [i, j] = AXES[this.kind],
      dims = [s.dimX, s.dimY, s.dimZ];
    if (!this.app.bodies.length) {
      this.ppu =
        Math.min(
          this.canvas.clientWidth / (dims[i] / s.worldScale),
          this.canvas.clientHeight / (dims[j] / s.worldScale),
        ) * 0.88;
      this.pan = [0, 0];
      return;
    }
    // Fit the DEFORMED grid, not just the neutral rectangular limits. This
    // preserves the chosen fixed physical grid dimensions while letting the
    // user zoom out to see vertices stretched beyond those original bounds.
    let loX = Infinity,
      hiX = -Infinity,
      loY = Infinity,
      hiY = -Infinity;
    const add = (p) => {
      const [x, y] = this.coords(p);
      loX = Math.min(loX, x);
      hiX = Math.max(hiX, x);
      loY = Math.min(loY, y);
      hiY = Math.max(hiY, y);
    };
    const transform = (p) => {
      const d = visualDisplacement(p, this.app.bodies, s.amplifier, dims);
      add(p.map((v, k) => v + d[k]));
    };
    for (const n of this.gridNodes()) add(n.display);
    // Include actual line ends: half-cell centres alone under-estimate the
    // bounding rectangle when deformation is particularly strong.
    for (const axis of [i, j])
      for (let g = 0; g < s.lines; g++)
        for (const end of [-0.5, 0.5]) {
          const p = [0, 0, 0],
            other = axis === i ? j : i;
          p[axis] = (-0.5 + (g + 0.5) / s.lines) * dims[axis];
          p[other] = end * dims[other];
          transform(p);
        }
    transform([0, 0, 0]);
    const width = Math.max(1e-9, hiX - loX),
      height = Math.max(1e-9, hiY - loY);
    this.ppu =
      Math.min(
        this.canvas.clientWidth / width,
        this.canvas.clientHeight / height,
      ) * 0.84;
    this.pan = [(loX + hiX) / 2, (loY + hiY) / 2];
  }
  resize() {
    let dpr = devicePixelRatio || 1,
      w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr)),
      h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const ctx = this.canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }
  // Crta mre?u, tela i instrumente, pa preko njih selekciju i ru?ice.
  render() {
    const ctx = this.resize(),
      w = this.canvas.clientWidth,
      h = this.canvas.clientHeight,
      s = this.app.settings,
      [i, j, k] = AXES[this.kind],
      ext = [s.dimX, s.dimY, s.dimZ],
      N = s.lines;
    ctx.fillStyle = "#0a1522";
    ctx.fillRect(0, 0, w, h);
    // The viewport title is rendered once as an HTML overlay (no duplicated canvas label).
    const appearance = gridStyle(s);
    const plane = { top: "XY", front: "XZ", left: "YZ" }[this.kind];
    ctx.lineWidth = appearance.width;
    ctx.lineCap = "round";
    const maxStrength = Math.max(
      1e-18,
      ...this.app.bodies.map((b) =>
        fieldStrength(
          [b.pos[0] + b.diameter / 2, b.pos[1], b.pos[2]],
          this.app.bodies,
        ),
      ),
    );
    const gradient = (v) => {
      const field = timeColor(v, s, maxStrength);
      return `rgb(${planeGridColor(plane, field, s)
        .map((v) => Math.round(v * 255))
        .join(",")})`;
    };
    const show = (p) => {
      const dv = visualDisplacement(p, this.app.bodies, s.amplifier, ext);
      return this.screen([p[0] + dv[0], p[1] + dv[1], p[2] + dv[2]]);
    };
    for (let axis = 0; axis < 2; axis++)
      for (let g = 0; g < N; g++) {
        let fixed = -0.5 + (g + 0.5) / N;
        const samples = this.app.bodies.length ? 72 : 1;
        for (let a = 0; a < samples; a++) {
          let t0 = -0.5 + a / samples,
            t1 = -0.5 + (a + 1) / samples,
            p = [0, 0, 0],
            q = [0, 0, 0];
          p[axis === 0 ? i : j] = fixed * ext[axis === 0 ? i : j];
          q[axis === 0 ? i : j] = p[axis === 0 ? i : j];
          p[axis === 0 ? j : i] = t0 * ext[axis === 0 ? j : i];
          q[axis === 0 ? j : i] = t1 * ext[axis === 0 ? j : i];
          const u = show(p),
            v = show(q);
          if (
            (u[0] < -100 && v[0] < -100) ||
            (u[0] > w + 100 && v[0] > w + 100) ||
            (u[1] < -100 && v[1] < -100) ||
            (u[1] > h + 100 && v[1] > h + 100)
          )
            continue;
          ctx.strokeStyle = gradient(fieldStrength(p, this.app.bodies));
          ctx.globalAlpha = appearance.opacity;
          ctx.beginPath();
          ctx.moveTo(...u);
          ctx.lineTo(...v);
          ctx.stroke();
        }
      }
    ctx.globalAlpha = 1;
    // Fundamental coordinate axes always remain readable.
    const o = this.screen([0, 0, 0]);
    ctx.strokeStyle = "rgba(130,157,177,.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, o[1]);
    ctx.lineTo(w, o[1]);
    ctx.moveTo(o[0], 0);
    ctx.lineTo(o[0], h);
    ctx.stroke();
    // Selected grid node and nearest physical grid points are projected via the visual map.
    if (this.app.selection?.type === "node" && !this.app.selection.plane) {
      const neutral = this.app.selection.pos;
      const origin = this.screen(neutral);
      const displayed = show(neutral);
      const vx = displayed[0] - origin[0],
        vy = displayed[1] - origin[1],
        lengthPx = Math.hypot(vx, vy);
      // Cyan dashed reference + amber displacement arrow. This is a visual
      // correspondence between two states, not a dynamical trajectory in time.
      ctx.save();
      if (lengthPx > 1) {
        ctx.strokeStyle = "#e3ba72";
        ctx.lineWidth = 2.1;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(origin[0], origin[1]);
        ctx.lineTo(...displayed);
        ctx.stroke();
        ctx.setLineDash([]);
        const ux = vx / lengthPx,
          uy = vy / lengthPx;
        ctx.fillStyle = "#f6d18c";
        ctx.beginPath();
        ctx.moveTo(...displayed);
        ctx.lineTo(
          displayed[0] - ux * 12 - uy * 5,
          displayed[1] - uy * 12 + ux * 5,
        );
        ctx.lineTo(
          displayed[0] - ux * 12 + uy * 5,
          displayed[1] - uy * 12 - ux * 5,
        );
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = "#62cfe8";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(origin[0], origin[1], 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#98dce9";
      ctx.font = "bold 11px ui-monospace,monospace";
      ctx.fillText("P₀", origin[0] + 10, origin[1] - 10);
      ctx.strokeStyle = "#ffda9a";
      ctx.fillStyle = "#ffda9a";
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(displayed[0], displayed[1], 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(displayed[0], displayed[1], 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "bold 11px ui-monospace,monospace";
      ctx.fillText("Pᵥ", displayed[0] + 10, displayed[1] + 16);
      ctx.restore();
    }
    for (const b of this.app.bodies) {
      if (b.hidden) continue;
      const p = this.screen(b.pos),
        rad = Math.max(
          s.minimumPixels / 2,
          (b.diameter / 2 / s.worldScale) * this.ppu,
        ),
        outline = b.kind === "asteroid" ? rad * 1.22 : rad;
      if (
        p[0] < -outline - 45 ||
        p[0] > w + outline + 45 ||
        p[1] < -outline - 45 ||
        p[1] > h + outline + 45
      )
        continue;
      if (b.kind === "star") drawStar(ctx, p[0], p[1], rad, b.color);
      else if (b.kind === "asteroid") drawAsteroid(ctx, p[0], p[1], rad, b, AXES[this.kind]);
      else if (b.kind !== "planet" || planetMaterialIndex(b.material) < 0) {
        drawPlainBody(ctx, p[0], p[1], rad, b);
      }
      if (b.kind === "planet")
        drawLitPlanet(
          ctx,
          p[0],
          p[1],
          rad,
          b,
          this.app.bodies,
          AXES[this.kind],
        );
      if (this.app.selection?.id === b.id) {
        ctx.strokeStyle = "#8de6ee";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p[0], p[1], outline + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (rad > 4 || this.app.selection?.id === b.id) {
        ctx.fillStyle = "#b9d0df";
        ctx.font = "10px system-ui";
        ctx.fillText(b.name, p[0] + rad + 5, p[1] - rad - 1);
      }
    }
    drawInstrumentScene(ctx, this.app, (p) => this.screen(p));
    const sel = this.app.selectedTransformTarget ? this.app.selectedTransformTarget() : this.app.selectedBody();
    if (sel && this.app.transformMode === "scale")
      drawScaleRing(ctx, this.screen(sel.pos), this.app.scaleRingState());
    else if (sel) {
      const p = this.screen(sel.displayPos || sel.pos),
        axColors = ["#ff6978", "#68e28f", "#77a9ff"];
      drawPlaneHandle(ctx, this.gizmoPlane(sel));
      for (const axis of [i, j]) {
        const ux = axis === i ? 1 : 0,
          uy = axis === j ? -1 : 0;
        const tip = [
            p[0] + ux * GIZMO_SIZE_2D_PX,
            p[1] + uy * GIZMO_SIZE_2D_PX,
          ],
          color = axColors[axis];
        ctx.save();
        ctx.lineCap = "round";
        ctx.strokeStyle = "#081521";
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(p[0] + ux * 13, p[1] + uy * 13);
        ctx.lineTo(...tip);
        ctx.stroke();
        ctx.strokeStyle = color;
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(p[0] + ux * 13, p[1] + uy * 13);
        ctx.lineTo(tip[0] - ux * 8, tip[1] - uy * 8);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(...tip);
        ctx.lineTo(tip[0] - ux * 14 - uy * 7, tip[1] - uy * 14 + ux * 7);
        ctx.lineTo(tip[0] - ux * 14 + uy * 7, tip[1] - uy * 14 - ux * 7);
        ctx.closePath();
        ctx.fill();
        ctx.font = "bold 12px system-ui";
        ctx.strokeStyle = "#081521";
        ctx.lineWidth = 3;
        const tx = tip[0] + ux * 10 - 5,
          ty = tip[1] + uy * 10 + 4;
        ctx.strokeText(["X", "Y", "Z"][axis], tx, ty);
        ctx.fillText(["X", "Y", "Z"][axis], tx, ty);
        ctx.restore();
      }
    }
    if (this.app.activeTool !== "select") {
      ctx.fillStyle = "#a7ddeb";
      ctx.font = "11px system-ui";
      ctx.fillText(
        `ALAT: ${this.app.activeTool.toUpperCase()}${this.kind !== "top" ? " (postavljanje u TOP pogledu)" : ""}`,
        14,
        h - 15,
      );
    }
    if (this.app.snap2d && this.snapHover) {
      const p = this.snapHover.screen;
      ctx.strokeStyle = "#c4fff3";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p[0], p[1], 8, 0, Math.PI * 2);
      ctx.moveTo(p[0] - 13, p[1]);
      ctx.lineTo(p[0] + 13, p[1]);
      ctx.moveTo(p[0], p[1] - 13);
      ctx.lineTo(p[0], p[1] + 13);
      ctx.stroke();
      if (this.snapHover.kind === "origin") {
        ctx.fillStyle = "#c4fff3";
        ctx.font = "bold 10px ui-monospace,monospace";
        ctx.fillText("0,0,0", p[0] + 15, p[1] - 13);
      }
    }
    const scaleKm = (100 / this.ppu) * s.worldScale;
    ctx.fillStyle = "rgba(9,19,30,.94)";
    ctx.fillRect(w - 141, 43, 131, 24);
    ctx.fillStyle = "#b0c8d8";
    ctx.font = "10px ui-monospace, monospace";
    ctx.textAlign = "right";
    ctx.fillText(`${this.app.format(scaleKm, 0)} km / 100px`, w - 14, 59);
    ctx.textAlign = "left";
  }
  findObject(x, y) {
    let best = null,
      dist = 1e9;
    for (const b of this.app.bodies) {
      if (b.hidden) continue;
      const p = this.screen(b.pos),
        r = Math.max(
          10,
          this.app.settings.minimumPixels / 2,
          (b.diameter / 2 / this.app.settings.worldScale) * this.ppu,
        );
      const d = Math.hypot(x - p[0], y - p[1]);
      const outline = b.kind === "asteroid" ? r * 1.22 : r;
      if (d <= outline + 5 && d < dist) {
        best = b;
        dist = d;
      }
    }
    return best;
  }
  gizmoPlane(body) {
    const size = GIZMO_SIZE_2D_PX * this.app.settings.worldScale / this.ppu;
    return planeHandle(body.displayPos || body.pos, size, AXES[this.kind].slice(0, 2), p => this.screen(p));
  }
  findGizmo(x, y) {
    const b = this.app.selectedTransformTarget ? this.app.selectedTransformTarget() : this.app.selectedBody();
    if (!b) return null;
    const plane = this.gizmoPlane(b);
    if (insidePlaneHandle(plane, x, y)) return plane.axes;
    const [i, j] = AXES[this.kind],
      p = this.screen(b.displayPos || b.pos);
    for (const axis of [i, j]) {
      const ux = axis === i ? 1 : 0,
        uy = axis === j ? -1 : 0;
      const dx = x - p[0],
        dy = y - p[1],
        t = (dx * ux + dy * uy) / GIZMO_SIZE_2D_PX;
      const distance = Math.abs(dx * uy - dy * ux);
      if (t > 0.17 && t < 1.13 && distance < 13) return axis;
    }
    return null;
  }
  snapAxis(axis, value) {
    const size = [
        this.app.settings.dimX,
        this.app.settings.dimY,
        this.app.settings.dimZ,
      ][axis],
      n = this.app.settings.lines,
      step = size / n,
      first = -size / 2 + step / 2;
    const grid =
      first +
      Math.max(0, Math.min(n - 1, Math.round((value - first) / step))) * step;
    // Coordinate zero is always a valid snap target, even when an even-sized
    // grid has no line or vertex at the origin.
    return Math.abs(value) <= Math.abs(value - grid) ? 0 : grid;
  }
  // Cache the physical and warped positions of every 2D intersection. A node
  // can now be displayed many grid cells away from its neutral coordinate;
  // searching only the old +/-2 neighbour cells would make it impossible to pick.
  // Ke? ?uva neutralnu i prikazanu poziciju. Selekcija i snap tra?e stvarno nacrtane ?vorove.
  gridNodes() {
    const s = this.app.settings,
      version = this.app.gridVersion || 0;
    const key = `${version}:${s.lines}:${s.dimX}:${s.dimY}:${s.dimZ}:${s.amplifier}`;
    if (this.nodeCache?.key === key) return this.nodeCache.nodes;
    const [i, j] = AXES[this.kind],
      dims = [s.dimX, s.dimY, s.dimZ],
      N = s.lines,
      nodes = [];
    for (let a = 0; a < N; a++)
      for (let b = 0; b < N; b++) {
        const pos = [0, 0, 0];
        pos[i] = (-0.5 + (a + 0.5) / N) * dims[i];
        pos[j] = (-0.5 + (b + 0.5) / N) * dims[j];
        const disp = visualDisplacement(
          pos,
          this.app.bodies,
          s.amplifier,
          dims,
        );
        nodes.push({ pos, display: pos.map((v, k) => v + disp[k]) });
      }
    this.nodeCache = { key, nodes };
    return nodes;
  }
  hitInstrument(x, y) {
    return hitInstrumentScene(this.app, (p) => this.screen(p), x, y);
  }
  findSnapPoint(x, y) {
    const origin = [0, 0, 0],
      originScreen = this.screen(origin);
    let nearest = {
      pos: origin,
      screen: originScreen,
      distance: Math.hypot(x - originScreen[0], y - originScreen[1]),
      kind: "origin",
    };
    for (const node of this.gridNodes()) {
      const screen = this.screen(node.display),
        distance = Math.hypot(x - screen[0], y - screen[1]);
      if (distance < nearest.distance)
        nearest = { pos: node.pos, screen, distance, kind: "grid" };
    }
    return nearest;
  }
  findNode(x, y) {
    let best = null,
      bestDistance = 13;
    for (const node of this.gridNodes()) {
      const p = this.screen(node.display),
        distance = Math.hypot(x - p[0], y - p[1]);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = node.pos;
      }
    }
    return best;
  }
}

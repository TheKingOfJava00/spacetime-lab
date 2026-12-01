// Shared instrument geometry and drawing keep 2D and 3D views consistent.
import {
  volumeDisplacement,
  clockResults,
  fmt,
  laserTrace,
} from "./physics.js";

// This curve is the visual mapping of the measured coordinate segment. It is
// not a light ray or a geodesic; distanceResult still integrates the metric.
export function rulerPaths(ruler, bodies, amplifier) {
  if (!ruler.b) {
    const d = volumeDisplacement(ruler.a, bodies, amplifier);
    return { neutral: [ruler.a], deformed: [ruler.a.map((v, i) => v + d[i])] };
  }
  const delta = ruler.b.map((v, i) => v - ruler.a[i]);
  const lengthSquared = delta.reduce((sum, v) => sum + v * v, 0);
  const parameters = new Set(Array.from({ length: 129 }, (_, i) => i / 128));
  // Extra samples near a small source prevent a long ruler from stepping over
  // its bend entirely. Uniform samples alone can miss a planet-sized region.
  if (lengthSquared > 0)
    for (const body of bodies) {
      const t =
        delta.reduce((sum, v, i) => sum + (body.pos[i] - ruler.a[i]) * v, 0) /
        lengthSquared;
      const step = Math.max(body.diameter / Math.sqrt(lengthSquared), 1e-9);
      for (const multiplier of [0, 0.125, 0.25, 0.5, 1, 2, 4, 8, 16])
        for (const sign of [-1, 1]) {
          const sample = t + sign * step * multiplier;
          if (sample > 0 && sample < 1) parameters.add(sample);
        }
    }
  const neutral = [...parameters]
    .sort((a, b) => a - b)
    .map((t) => ruler.a.map((v, i) => v + delta[i] * t));
  return {
    neutral,
    deformed: neutral.map((p) => {
      const displacement = volumeDisplacement(p, bodies, amplifier);
      return p.map((v, i) => v + displacement[i]);
    }),
  };
}

const instrumentCache = new WeakMap();
export function instrumentGeometry(app) {
  const key = JSON.stringify([
    app.gridVersion,
    app.settings.amplifier,
    app.bodies,
    app.rulers,
    app.clocks,
    app.lasers,
    app.settings.dimX,
    app.settings.dimY,
    app.settings.dimZ,
  ]);
  const previous = instrumentCache.get(app);
  if (previous?.key === key) return previous.value;
  const value = {
    lasers: (app.lasers || []).map((laser) => {
      const extent = Math.max(
        app.settings.dimX || 1,
        app.settings.dimY || 1,
        app.settings.dimZ || 1,
      );
      const trace = laserTrace(laser, app.bodies, extent);
      const points = trace.points.slice();
      // Continue the outgoing asymptote far beyond the scene. No artificial
      // endpoint marker: the direction handle is not the end of the beam.
      if (trace.status === "escaped") {
        const last = points.at(-1);
        for (let k = 1; k <= 12; k++)
          points.push(
            last.map(
              (v, i) => v + trace.direction[i] * extent * 1000 * 10 ** k,
            ),
          );
      }
      const display = (p) => {
        const d = volumeDisplacement(p, app.bodies, app.settings.amplifier);
        return p.map((v, i) => v + d[i]);
      };
      return {
        ...laser,
        ...trace,
        points: points.map(display),
        source: display(laser.a),
        target: laser.b && display(laser.b),
      };
    }),
    rulers: (app.rulers || []).map((r) => ({
      id: r.id, hidden: r.hidden,
      ...rulerPaths(r, app.bodies, app.settings.amplifier),
    })),
    clocks: (app.clocks || []).map((c) => ({
      ...c,
      alpha: clockResults(c.pos, app.bodies).alpha,
    })),
  };
  instrumentCache.set(app, { key, value });
  return value;
}

function visibleInstruments(app) {
  const { lasers, clocks, rulers } = instrumentGeometry(app);
  const visible = item => !item.hidden;
  return { lasers: lasers.filter(visible), clocks: clocks.filter(visible), rulers: rulers.filter(visible) };
}

export function drawInstrumentScene(ctx, app, project) {
  const geometry = visibleInstruments(app);
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.font = "600 12px system-ui";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const text = (label, p, color) => {
    ctx.fillStyle = "#081422";
    ctx.fillRect(p[0] + 12, p[1] - 23, ctx.measureText(label).width + 12, 22);
    ctx.fillStyle = color;
    ctx.fillText(label, p[0] + 18, p[1] - 8);
  };
  const path = (points, color, dash, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    let connected = false;
    for (const point of points) {
      const p = project(point);
      if (!p) {
        connected = false;
        continue;
      }
      if (connected) ctx.lineTo(p[0], p[1]);
      else ctx.moveTo(p[0], p[1]);
      connected = true;
    }
    ctx.stroke();
    ctx.setLineDash([]);
  };
  for (const body of app.bodies) {
    if (body.hidden) continue;
    const arrow = projectedMotion(app, body, project);
    if (arrow) {
      const { a, b } = arrow;
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle = "#ff434f";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.translate(b[0], b[1]);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-14, -6);
      ctx.lineTo(-14, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    const trail = app.simulation?.trails.get(body);
    if (trail?.length > 1) {
      const color = body.kind === "blackhole" ? "#baa8ea" : body.color;
      path(trail, color + "bb", [], 1.5);
    }
  }
  for (const telescope of app.telescopes ?? []) {
    if (telescope.hidden) continue;
    const p = project(telescope.pos);
    const aim = project(telescope.aim);
    const selected = app.selection?.type === "telescope" && app.selection.id === telescope.id;
    if (aim) {
      path([telescope.pos, telescope.aim], "#9dd9e9", [4, 4], 1);
      ctx.save();
      ctx.fillStyle = selected && app.selection.endpoint === "aim" ? "#d5f8ff" : "#9dd9e9";
      ctx.strokeStyle = "#102332";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(aim[0], aim[1], 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    if (!p) continue;
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.fillStyle = "#102332";
    ctx.strokeStyle = selected ? "#d5f8ff" : "#9dd9e9";
    ctx.lineWidth = selected ? 2.4 : 1.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 5);
    ctx.lineTo(-5, 11);
    ctx.moveTo(0, 5);
    ctx.lineTo(5, 11);
    ctx.stroke();
    const angle = aim && Math.hypot(aim[0] - p[0], aim[1] - p[1]) > 0.5
      ? Math.atan2(aim[1] - p[1], aim[0] - p[0])
      : -Math.PI / 6;
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.rect(-10, -3, 21, 6);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(6, -3);
    ctx.lineTo(6, 3);
    ctx.stroke();
    ctx.restore();
  }
  for (const laser of geometry.lasers) {
    path(laser.points, "#ff3548", [], laser.width || 1.2);
    const source = project(laser.source),
      target = laser.target && project(laser.target);
    if (laser.b) {
      if (app.observerLaserId === laser.id) {
        // Compare the actual sightline and its straight reference in the same
        // coordinates as the observer camera, without the grid's visual warp.
        path([laser.b, laser.a], "#ff8e98", [3, 4], 1);
        if (app.observerResult?.points)
          path(app.observerResult.points, "#8de6ee", [5, 3], 2);
      } else {
        path([laser.source, laser.target], "#ff8e98", [3, 4], 1);
      }
    }
    for (const [endpoint, p] of [
      ["a", source],
      ["b", target],
    ]) {
      if (!p) continue;
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.strokeStyle = "#ff8994";
      ctx.fillStyle = "#30121b";
      ctx.lineWidth =
        app.selection?.id === laser.id && app.selection.endpoint === endpoint
          ? 3
          : 1.5;
      if (endpoint === "a") {
        if (target) ctx.rotate(Math.atan2(target[1] - p[1], target[0] - p[0]));
        ctx.beginPath();
        ctx.rect(-10, -6, 18, 12);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(15, 0);
        ctx.stroke();
      } else {
        const dx = source ? source[0] - p[0] : 0;
        const dy = source ? source[1] - p[1] : 0;
        const length = Math.hypot(dx, dy);
        const lookX = length > 1e-6 ? dx / length : 0;
        const lookY = length > 1e-6 ? dy / length : 0;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(0, 5);
        ctx.lineTo(0, 11);
        ctx.lineTo(-4, 16);
        ctx.moveTo(0, 11);
        ctx.lineTo(4, 16);
        ctx.moveTo(-5, 10);
        ctx.lineTo(0, 6);
        ctx.lineTo(5, 10);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (length > 1e-6) {
          ctx.beginPath();
          ctx.moveTo(lookX * 4, lookY * 4);
          ctx.lineTo(lookX * 7, lookY * 7);
          ctx.stroke();
        }
        ctx.fillStyle = "#ffe6ea";
        ctx.beginPath();
        ctx.arc(lookX * 2, lookY * 2, 1.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    if (source) text("Laser", source, "#ff8994");
  }
  for (const ruler of geometry.rulers) {
    const selected = app.selection?.id === ruler.id;
    path(ruler.neutral, "#8bbce0", [5, 5], selected ? 2 : 1.4);
    path(ruler.deformed, "#ffd080", [], selected ? 3.5 : 2.3);
    for (const [endpoint, point] of [
      ["a", ruler.deformed[0]],
      ["b", ruler.deformed.at(-1)],
    ]) {
      if (endpoint === "b" && ruler.deformed.length === 1) continue;
      const p = project(point);
      if (!p) continue;
      ctx.fillStyle = "#ffd080";
      ctx.strokeStyle = "#081422";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p[0], p[1], selected ? 6 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (selected && app.selection.endpoint === endpoint) {
        ctx.strokeStyle = "#c4fff3";
        ctx.beginPath();
        ctx.arc(p[0], p[1], 9, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "#ffd080";
      ctx.fillText(endpoint.toUpperCase(), p[0] - 16, p[1] - 10);
    }
    const labelPoint = project(
      ruler.deformed[Math.floor(ruler.deformed.length / 2)],
    );
    if (labelPoint) text("Daljinometar", labelPoint, "#ffd080");
  }
  for (const clock of geometry.clocks) {
    const p = project(clock.pos);
    if (!p) continue;
    ctx.fillStyle = "#10252d";
    ctx.strokeStyle = "#bdecb4";
    ctx.lineWidth = app.selection?.id === clock.id ? 3 : 1.8;
    ctx.beginPath();
    ctx.arc(p[0], p[1], 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p[0], p[1] - 6);
    ctx.lineTo(p[0], p[1]);
    ctx.lineTo(p[0] + 5, p[1] + 2);
    ctx.stroke();
    text(
      clock.alpha == null
        ? "Sat · nedostupno"
        : `Sat · ${fmt(clock.alpha, 9)} ×`,
      p,
      "#bdecb4",
    );
  }
  if (geometry.rulers.length) {
    const y = Math.max(25, ctx.canvas.clientHeight - 62);
    ctx.fillStyle = "#081422";
    ctx.fillRect(12, y - 16, 252, 44);
    ctx.font = "11px system-ui";
    ctx.fillStyle = "#8bbce0";
    ctx.fillText("- - Neutralna putanja", 22, y);
    ctx.fillStyle = "#ffd080";
    ctx.fillText("── Deformisana putanja (prikaz)", 22, y + 17);
  }
  ctx.restore();
}

export function hitInstrumentScene(app, project, x, y) {
  const geometry = visibleInstruments(app);
  for (const telescope of [...(app.telescopes ?? [])].reverse()) {
    if (telescope.hidden) continue;
    const p = project(telescope.pos);
    const aim = project(telescope.aim);
    const centerDistance = p ? Math.hypot(x - p[0], y - p[1]) : Infinity;
    const aimDistance = aim ? Math.hypot(x - aim[0], y - aim[1]) : Infinity;
    if (aimDistance <= 10 && aimDistance < centerDistance)
      return { type: "telescope", id: telescope.id, endpoint: "aim" };
    if (centerDistance <= 14)
      return { type: "telescope", id: telescope.id };
  }
  for (const laser of [...geometry.lasers].reverse()) {
    for (const [endpoint, point] of [
      ["b", laser.target],
      ["a", laser.source],
    ]) {
      const p = point && project(point);
      if (!p) continue;
      const dx = x - p[0], dy = y - p[1];
      const hitsFigure = endpoint === "b" && Math.abs(dx) <= 7 && dy >= 8 && dy <= 18;
      if (Math.hypot(dx, dy) <= 12 || hitsFigure)
        return { type: "laser", id: laser.id, endpoint };
    }
  }
  for (const clock of [...geometry.clocks].reverse()) {
    const p = project(clock.pos);
    if (p && Math.hypot(x - p[0], y - p[1]) <= 14)
      return { type: "clock", id: clock.id };
  }
  let closest = null,
    endpointDistance = 12;
  for (const ruler of geometry.rulers)
    for (const points of [ruler.deformed, ruler.neutral]) {
      for (const [endpoint, point] of [
        ["a", points[0]],
        ["b", points.at(-1)],
      ]) {
        if (endpoint === "b" && points.length === 1) continue;
        const p = project(point);
        if (!p) continue;
        const distance = Math.hypot(x - p[0], y - p[1]);
        if (distance < endpointDistance) {
          endpointDistance = distance;
          closest = { type: "ruler", id: ruler.id, endpoint };
        }
      }
    }
  if (closest) return closest;
  for (const ruler of [...geometry.rulers].reverse())
    for (const points of [ruler.deformed, ruler.neutral]) {
      let previous = null;
      for (const point of points) {
        const p = project(point);
        if (p) {
          if (Math.hypot(x - p[0], y - p[1]) < 9)
            return { type: "ruler", id: ruler.id };
          if (previous) {
            const dx = p[0] - previous[0],
              dy = p[1] - previous[1],
              l = dx * dx + dy * dy;
            const t = l
              ? Math.max(
                  0,
                  Math.min(
                    1,
                    ((x - previous[0]) * dx + (y - previous[1]) * dy) / l,
                  ),
                )
              : 0;
            if (
              Math.hypot(x - previous[0] - t * dx, y - previous[1] - t * dy) < 8
            )
              return { type: "ruler", id: ruler.id };
          }
        }
        previous = p;
      }
    }
  return null;
}

export function drawSnapTarget(ctx, p, origin = false) {
  ctx.save();
  ctx.strokeStyle = "#c4fff3";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(p[0], p[1], 8, 0, Math.PI * 2);
  ctx.moveTo(p[0] - 13, p[1]);
  ctx.lineTo(p[0] + 13, p[1]);
  ctx.moveTo(p[0], p[1] - 13);
  ctx.lineTo(p[0], p[1] + 13);
  ctx.stroke();
  if (origin) {
    ctx.fillStyle = "#c4fff3";
    ctx.font = "600 11px system-ui";
    ctx.fillText("0,0,0", p[0] + 16, p[1] - 13);
  }
  ctx.restore();
}
import { initialMotion } from "./simulation.js";

function projectedMotion(app, body, project) {
  if (body.hidden || !body.showVelocity) return null;
  const a = project(body.pos),
    b = project(initialMotion(body, app.simulation, app.settings).tip);
  return a && b ? { a, b } : null;
}

export function hitVelocityArrow(app, project, x, y) {
  for (const body of [...app.bodies].reverse()) {
    const arrow = projectedMotion(app, body, project);
    if (!arrow) continue;
    const { a, b } = arrow,
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dx, dy);
    if (length < 4 && Math.hypot(x - b[0], y - b[1]) < 10)
      return { type: "body", id: body.id, endpoint: "velocity" };
    if (Math.hypot(x - a[0], y - a[1]) < 12) continue;
    const t = Math.max(
      0,
      Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (length * length)),
    );
    if (Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) <= 8)
      return { type: "body", id: body.id, endpoint: "velocity" };
  }
  return null;
}

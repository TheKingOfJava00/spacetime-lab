import { laserTrace } from "./physics.js";
import { V } from "./math.js";

// A centered 24 × 24 mm crop of a 36 × 24 mm full-frame sensor.
const halfFrameOverFocalLength = 12 / 50;
const degrees = 180 / Math.PI;

export function observerFieldOfView(zoom = 1) {
  return 2 * Math.atan(halfFrameOverFocalLength / zoom);
}

export function observerProjection(direction, size, zoom = 1) {
  if (direction[2] <= 0) return null;
  const scale = (size * zoom) / (2 * halfFrameOverFocalLength * direction[2]);
  const x = size / 2 + direction[0] * scale;
  const y = size / 2 - direction[1] * scale;
  return { x, y, inFrame: x >= 0 && y >= 0 && x <= size && y <= size };
}

// Trace backwards from the observer and adjust the launch direction until
// the ray reaches the source plane at the source. This finds one weak-field
// image; a failed solve must not be displayed as an apparent source.
export function observeLaser(laser, bodies) {
  if (!laser?.b) return { error: "Izaberi tačku posmatrača." };
  const delta = laser.a.map((v, i) => v - laser.b[i]);
  const distance = Math.hypot(...delta);
  if (!distance) return { error: "Posmatrač je na izvoru." };
  const forward = delta.map((v) => v / distance);
  const right = V.unit(
    V.cross(forward, Math.abs(forward[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]),
  );
  const up = V.cross(right, forward);
  const camera = { position: laser.b.slice(), forward, up, distance };
  const toCamera = (v) => [V.dot(v, right), V.dot(v, up), V.dot(v, forward)];
  const backdrop = bodies
    .map((body) => ({
      direction: toCamera(V.sub(body.pos, laser.b)),
      radius: body.diameter / 2,
    }))
    .filter((body) => body.direction[2] > 0)
    .sort((a, b) => b.direction[2] - a.direction[2]);
  const traceAt = ([x, y]) => {
    const aim = laser.a.map(
      (v, i) => v + distance * (x * right[i] + y * up[i]),
    );
    const trace = laserTrace({ a: laser.b, b: aim }, bodies, distance, {
      point: laser.a,
      normal: forward,
    });
    if (trace.status !== "arrived") return null;
    const miss = trace.points.at(-1).map((v, i) => v - laser.a[i]);
    return {
      miss: [V.dot(miss, right) / distance, V.dot(miss, up) / distance],
      points: trace.points,
      strong: trace.strong,
    };
  };
  const solve = (seed) => {
    let aim = seed;
    for (let i = 0; i < 16; i++) {
      const sample = traceAt(aim);
      if (!sample) return null;
      const [mx, my] = sample.miss;
      const error = Math.hypot(mx, my);
      if (error < 1e-8) return { aim, points: sample.points, strong: sample.strong };
      const step = 1e-6;
      const sx = traceAt([aim[0] + step, aim[1]]),
        sy = traceAt([aim[0], aim[1] + step]);
      let dx = mx,
        dy = my;
      if (sx && sy) {
        const [a, c] = sx.miss.map((v, k) => (v - sample.miss[k]) / step);
        const [b, d] = sy.miss.map((v, k) => (v - sample.miss[k]) / step);
        const det = a * d - b * c;
        if (Math.abs(det) > 1e-8) {
          dx = (d * mx - b * my) / det;
          dy = (a * my - c * mx) / det;
        }
      }
      let next = null;
      for (const factor of [1, 0.5, 0.25, 0.125]) {
        const candidate = [aim[0] - dx * factor, aim[1] - dy * factor];
        const trial = traceAt(candidate);
        if (trial && Math.hypot(...trial.miss) < error) {
          next = candidate;
          break;
        }
      }
      if (!next) return null;
      aim = next;
    }
    return null;
  };
  const seeds = [[0, 0]];
  // The straight trial can hit a body even when a bent route exists beside it.
  for (const body of backdrop
    .filter(
      (b) =>
        b.direction[2] < distance &&
        Math.hypot(b.direction[0], b.direction[1]) < 2 * b.radius,
    )
    .slice(-2)) {
    const offset = body.radius / body.direction[2];
    for (const sign of [-1, 1])
      for (const scale of [1.1, 3, 10]) {
        seeds.push([sign * offset * scale, 0], [0, sign * offset * scale]);
      }
  }
  for (const seed of seeds) {
    const solution = solve(seed);
    if (solution) {
      const [x, y] = solution.aim;
      return {
        direction: V.unit([x, y, 1]),
        angleDegrees: Math.atan(Math.hypot(x, y)) * degrees,
        camera,
        points: solution.points,
        strong: solution.strong,
      };
    }
  }
  return { camera, error: "Nije pronađena vidljiva putanja do izvora." };
}

export function drawObserver(canvas, result, readout, zoom = 1) {
  const size = canvas.clientWidth;
  if (!size) return;
  const pixels = Math.round(size * (globalThis.devicePixelRatio || 1));
  if (canvas.width !== pixels || canvas.height !== pixels)
    canvas.width = canvas.height = pixels;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(pixels / size, 0, 0, pixels / size, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const point = (x, y, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const center = size / 2;
  // Otvor u nišanu ostavlja crvenu tačku vidljivom i kada je tačno u centru.
  ctx.beginPath();
  ctx.arc(center, center, 6, 0, Math.PI * 2);
  for (const sign of [-1, 1]) {
    ctx.moveTo(center + sign * 6, center);
    ctx.lineTo(center + sign * 11, center);
    ctx.moveTo(center, center + sign * 6);
    ctx.lineTo(center, center + sign * 11);
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#07101c";
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#d4e7f2";
  ctx.stroke();
  if (result.error) {
    readout.textContent = result.error;
    return;
  }
  const apparent = observerProjection(result.direction, size, zoom);
  if (apparent?.inFrame) point(apparent.x, apparent.y, "#ff4050", 3);
  else if (apparent) {
    const dx = apparent.x - center,
      dy = apparent.y - center;
    const scale = (center - 7) / Math.max(Math.abs(dx), Math.abs(dy));
    ctx.strokeStyle = "#ff4050";
    ctx.beginPath();
    ctx.arc(center + dx * scale, center + dy * scale, 4, 0, Math.PI * 2);
    ctx.stroke();
  }
  const angle = result.angleDegrees.toLocaleString("sr-Latn", {
    maximumSignificantDigits: 6,
  });
  readout.textContent = `Ugaoni pomak ${angle}°${apparent?.inFrame ? "" : " · izvor van kadra"}${result.strong ? " · približno, jako polje" : ""}`;
}

export function setupObserverWindow(panel, viewport) {
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const frame = panel.querySelector(".laser-observer-frame");
  const maxWidth = () => {
    // Kadar je kvadratan. Od visine viewporta oduzimamo zaglavlje,
    // očitavanje ugla, kontrole i vertikalne ivice.
    const chrome = panel.offsetHeight - frame.offsetHeight;
    const horizontalBorders = panel.offsetWidth - panel.clientWidth;
    return Math.max(1, Math.min(
      viewport.clientWidth,
      viewport.clientHeight - chrome + horizontalBorders,
    ));
  };
  const place = (x, y) => {
    panel.style.right = "auto";
    panel.style.left =
      clamp(x, 0, Math.max(0, viewport.clientWidth - panel.offsetWidth)) + "px";
    panel.style.top =
      clamp(y, 0, Math.max(0, viewport.clientHeight - panel.offsetHeight)) +
      "px";
  };
  let drag;
  const edgeAt = (event) => {
    const box = panel.getBoundingClientRect();
    return {
      x:
        event.clientX - box.left < 7
          ? -1
          : box.right - event.clientX < 7
            ? 1
            : 0,
      y:
        event.clientY - box.top < 7
          ? -1
          : box.bottom - event.clientY < 7
            ? 1
            : 0,
    };
  };
  panel.addEventListener("pointerdown", (event) => {
    if (drag || event.button !== 0 || event.target.closest("button")) return;
    const edge = edgeAt(event);
    if (!edge.x && !edge.y && !event.target.closest("header")) return;
    drag = {
      id: event.pointerId,
      edge,
      x: event.clientX,
      y: event.clientY,
      left: panel.offsetLeft,
      top: panel.offsetTop,
      width: panel.offsetWidth,
      height: panel.offsetHeight,
    };
    panel.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  panel.addEventListener("pointermove", (event) => {
    if (!drag) {
      const { x, y } = edgeAt(event);
      panel.style.cursor =
        x && y
          ? x === y
            ? "nwse-resize"
            : "nesw-resize"
          : x
            ? "ew-resize"
            : y
              ? "ns-resize"
              : "";
      return;
    }
    if (event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x,
      dy = event.clientY - drag.y;
    const { x, y } = drag.edge;
    if (!x && !y) {
      place(drag.left + dx, drag.top + dy);
      return;
    }
    const change =
      x && y
        ? Math.abs(dx) > Math.abs(dy)
          ? x * dx
          : y * dy
        : x * dx + y * dy;
    const limit = maxWidth();
    const width = clamp(drag.width + change, Math.min(190, limit), limit);
    panel.style.width = width + "px";
    place(
      drag.left + (x < 0 ? drag.width - panel.offsetWidth : 0),
      drag.top + (y < 0 ? drag.height - panel.offsetHeight : 0),
    );
  });
  panel.addEventListener("lostpointercapture", () => {
    drag = null;
  });
  const fitToViewport = () => {
    if (!panel.offsetWidth) return;
    const limit = maxWidth() + "px";
    if (panel.style.maxWidth !== limit) panel.style.maxWidth = limit;
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = panel;
    if (
      offsetLeft < 0 || offsetTop < 0 ||
      offsetLeft + offsetWidth > viewport.clientWidth ||
      offsetTop + offsetHeight > viewport.clientHeight
    ) place(offsetLeft, offsetTop);
  };
  const observer = new ResizeObserver(() => requestAnimationFrame(fitToViewport));
  observer.observe(viewport);
  observer.observe(panel);
}

/**
 * Vektori, matrice, projekcija i zajedni?ko crtanje ru?ice za scale.
 */
// Shared appearance settings for the three planes; volume rendering stays independent.
export const GRID_STYLE_DEFAULTS = Object.freeze({
  width: 1.1,
  opacity: 0.55,
  brightness: 1.1,
  fog: 1,
  mode: "plane",
  XY: "#46cddd",
  XZ: "#ffb454",
  YZ: "#b39aff",
});
export function gridStyle(settings) {
  return { ...GRID_STYLE_DEFAULTS, ...settings.gridStyle };
}
export const VOLUME_STYLE_DEFAULTS = Object.freeze({
  width: 1,
  opacity: 0.64,
  brightness: 1.25,
  fog: 1,
  minor: 0.4,
  majorEvery: 3,
  density: 1,
  axes: "all",
  mode: "field",
  color: "#5c9cad",
});
export function volumeStyle(settings) {
  return { ...VOLUME_STYLE_DEFAULTS, ...settings.volumeStyle };
}
// One transfer function for the legend and every viewport. fieldStrength is
// the clock-rate deficit (1-alpha), not the visual deformation multiplier.
export function timeColor(value, settings, maximum = 1) {
  const decades = settings.timeDecades ?? 10;
  let t =
    settings.gradientMode === "auto"
      ? Math.log10(
          1 + Math.max(0, value) / (Math.max(maximum, 1e-22) * 10 ** -decades),
        ) / decades
      : -Math.expm1(-Math.max(0, value) * (settings.sensitivity ?? 1e9));
  const low = settings.timeLow ?? 0,
    high = Math.max(low + 0.01, settings.timeHigh ?? 1);
  t = Math.pow(
    Math.max(0, Math.min(1, (t - low) / (high - low))),
    settings.gamma ?? 1,
  );
  if (settings.timeReverse) t = 1 - t;
  const bands = settings.timeBands ?? 0;
  if (bands > 1) t = Math.round(t * (bands - 1)) / (bands - 1);
  return timePaletteColor(t, settings.timePalette);
}
export function timePaletteColor(t, palette = "classic") {
  const palettes = {
    classic: ["#3d5970", "#38b0c7", "#7578de", "#e88ab8"],
    viridis: ["#440154", "#31688e", "#35b779", "#fde725"],
    heat: ["#120d31", "#8c2981", "#f37819", "#fcffa4"],
    ice: ["#081c35", "#1764ab", "#48cad0", "#efffff"],
  };
  const colors = (palettes[palette] || palettes.classic).map(hexRgb);
  const q = Math.max(0, Math.min(1, t)) * 3,
    i = Math.min(2, Math.floor(q)),
    f = q - i;
  return colors[i].map((v, k) => v + (colors[i + 1][k] - v) * f);
}

export function planeGridColor(plane, fieldColor, settings) {
  const style = gridStyle(settings),
    base = hexRgb(style[plane]);
  const blend = style.mode === "field" ? 1 : style.mode === "mixed" ? 0.4 : 0;
  return base.map((v, i) =>
    Math.min(
      1,
      Math.max(0, (v * (1 - blend) + fieldColor[i] * blend) * style.brightness),
    ),
  );
}

// Direct stellar illumination: straight shadow rays, inverse-square falloff.
// Normalize around the receiving body's physical radius, never its minimum
// screen size, so zoom and UNIT SCALE cannot change the illumination.
export function stellarLighting(body, bodies) {
  const radius = Math.max(body.diameter / 2, 1e-9);
  const relative = (b) => b.pos.map((v, i) => (v - body.pos[i]) / radius);
  const stars = bodies.filter((b) => b.kind === "star" && b.id !== body.id);
  const lights = stars
    .filter((b) => b.rayTracing !== false && (b.lightIntensity ?? 1) > 0)
    .sort((a, b) => {
      const flux = (s) =>
        ((s.lightIntensity ?? 1) * s.diameter ** 2) /
        Math.max(1, Math.hypot(...s.pos.map((v, i) => v - body.pos[i])) ** 2);
      return flux(b) - flux(a);
    })
    .slice(0, 8)
    .map((b) => ({
      pos: relative(b),
      radius: b.diameter / 2 / radius,
      color: hexRgb(b.color),
      intensity: b.lightIntensity ?? 1,
      id: b.id,
    }));
  const blockers = bodies
    .filter((b) => b.id !== body.id)
    .map((b) => ({
      pos: relative(b),
      radius: b.diameter / 2 / radius,
      id: b.id,
    }))
    .filter((b) =>
      lights.some((l) => {
        if (l.id === b.id) return false;
        const length = Math.hypot(...l.pos),
          dir = l.pos.map((v) => v / length);
        const t = b.pos.reduce((s, v, i) => s + v * dir[i], 0);
        return (
          t > 0 &&
          t < length &&
          Math.hypot(...b.pos.map((v, i) => v - dir[i] * t)) < b.radius + 1
        );
      }),
    )
    .sort((a, b) => Math.hypot(...a.pos) - Math.hypot(...b.pos))
    .slice(0, 32);
  return { enabled: stars.length > 0, lights, blockers };
}
export function stellarIrradiance(
  normal,
  scene,
  view = [0, 0, 1],
  specular = 0,
  shininess = 48,
) {
  // Only the extra light: default scene illumination is always preserved.
  const result = [0, 0, 0];
  for (const light of scene.lights) {
    const delta = light.pos.map((v, i) => v - normal[i]),
      distance = Math.hypot(...delta);
    if (distance <= 1e-9) continue;
    const dir = delta.map((v) => v / distance),
      cosine = Math.max(
        0,
        normal.reduce((s, v, i) => s + v * dir[i], 0),
      );
    if (cosine <= 0) continue;
    let blocked = false;
    for (const b of scene.blockers) {
      if (b.id === light.id) continue;
      const offset = normal.map((v, i) => v + normal[i] * 1e-4 - b.pos[i]);
      const along = offset.reduce((s, v, i) => s + v * dir[i], 0),
        discriminant =
          along * along -
          offset.reduce((s, v) => s + v * v, 0) +
          b.radius * b.radius;
      if (discriminant < 0) continue;
      const near = -along - Math.sqrt(discriminant),
        far = -along + Math.sqrt(discriminant);
      if (far > 1e-4 && near < distance - light.radius) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    const half = dir.map((v, i) => v + view[i]),
      halfLength = Math.hypot(...half);
    const highlight =
      halfLength > 0
        ? Math.pow(
            Math.max(
              0,
              normal.reduce((s, v, i) => s + (v * half[i]) / halfLength, 0),
            ),
            shininess,
          ) *
          specular *
          0.83
        : 0;
    const energy =
      ((light.intensity * 25 * light.radius ** 2) /
        Math.max(distance ** 2, light.radius ** 2)) *
      (cosine + highlight);
    for (let i = 0; i < 3; i++) result[i] += light.color[i] * energy;
  }
  return result;
}
export const V = {
  add: (a, b) => a.map((x, i) => x + b[i]),
  sub: (a, b) => a.map((x, i) => x - b[i]),
  mul: (a, s) => a.map((x) => x * s),
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  norm: (a) => Math.hypot(...a),
  unit: (a) => {
    let r = Math.hypot(...a) || 1;
    return a.map((x) => x / r);
  },
};
// Pravi matricu pogleda iz polo?aja kamere i cilja. Vektorski proizvod odre?uje desnu i gornju osu.
export function lookAt(eye, target, up = [0, 0, 1]) {
  const z = V.unit(V.sub(eye, target)),
    x = V.unit(V.cross(up, z)),
    y = V.cross(z, x);
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -V.dot(x, eye),
    -V.dot(y, eye),
    -V.dot(z, eye),
    1,
  ]);
}
export function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2),
    nf = 1 / (near - far);
  return new Float32Array([
    f / aspect,
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    (far + near) * nf,
    -1,
    0,
    0,
    2 * far * near * nf,
    0,
  ]);
}
export function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = 0;
      for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    }
  return out;
}
// Perspektivno deli koordinate sa w. Ta?ke iza kamere nemaju ekransku projekciju.
export function project(p, m, width, height) {
  const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  if (w <= 0) return null;
  return [((x / w + 1) * width) / 2, ((1 - y / w) * height) / 2, w];
}
export const hexRgb = (h) => {
  const x = parseInt(h.slice(1), 16);
  return [((x >> 16) & 255) / 255, ((x >> 8) & 255) / 255, (x & 255) / 255];
};

export const SCALE_RING_PX = 72;
// Prsten i natpis crtaju se u CSS pikselima; rezoluciju canvasa pode?ava renderer.
export function drawScaleRing(
  ctx,
  center,
  { radius = SCALE_RING_PX, label = "" } = {},
) {
  ctx.save();
  ctx.strokeStyle = "#071422";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(center[0], center[1], radius, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.strokeStyle = "#ffda91";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#ffda91";
  for (const [x, y] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ]) {
    ctx.fillRect(center[0] + x * radius - 4, center[1] + y * radius - 4, 8, 8);
  }
  if (label) {
    // Draw text once: outlining the glyphs thickens and merges small characters.
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const width = Math.ceil(ctx.measureText(label).width) + 24,
      height = 34;
    const viewportWidth = ctx.canvas.clientWidth,
      viewportHeight = ctx.canvas.clientHeight;
    const x = Math.round(
      Math.max(8, Math.min(viewportWidth - width - 8, center[0] - width / 2)),
    );
    let y = center[1] + radius + 12;
    if (y + height > viewportHeight - 8) y = center[1] - radius - height - 12;
    y = Math.round(Math.max(8, Math.min(viewportHeight - height - 8, y)));
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.setLineDash([]);
    ctx.fillStyle = "#08111e";
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = "#879bb3";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, x + width / 2, y + height / 2);
  }
  ctx.restore();
}
// Kvadrat je definisan u svetu, tako da zajedno sa svojom ravni menja nagib na ekranu.
export function planeHandle(position, size, axes, projectPoint) {
  const [a, b] = axes;
  const normal = 3 - a - b;
  const corners = [[0.20, 0.20], [0.44, 0.20], [0.44, 0.44], [0.20, 0.44]].map(([u, v]) => {
    const point = position.slice();
    point[a] += size * u;
    point[b] += size * v;
    return projectPoint(point);
  });
  if (corners.some(p => !p)) return null;
  const area = corners.reduce((sum, p, i) => {
    const q = corners[(i + 1) % 4];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0);
  if (Math.abs(area) < 40) return null;
  return { axes, normal, offset: position[normal], corners };
}

export function insidePlaneHandle(handle, x, y) {
  if (!handle) return false;
  const sides = handle.corners.map(([px, py], i) => {
    const [qx, qy] = handle.corners[(i + 1) % 4];
    return (qx - px) * (y - py) - (qy - py) * (x - px);
  });
  return sides.every(s => s >= 0) || sides.every(s => s <= 0);
}

export function drawPlaneHandle(ctx, handle) {
  if (!handle) return;
  const color = ["#ff6978", "#68e28f", "#77a9ff"][handle.normal];
  ctx.save();
  ctx.fillStyle = color + "65";
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const [first, ...rest] = handle.corners;
  ctx.moveTo(first[0], first[1]);
  for (const p of rest) ctx.lineTo(p[0], p[1]);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

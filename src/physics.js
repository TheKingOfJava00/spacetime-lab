/**
 * Fizi?ki prora?uni i odvojena ilustracija deformacije. Rastojanja su u km, masa u kg; SI konverzije su lokalne.
 */
export const G = 6.6743e-11,
  C = 299792458,
  C2 = C * C,
  G_EARTH = 9.80665;
const KM = 1000;
// Fermat ray in the weak-field optical index n = 1 + sum(rs/r).
// Its transverse acceleration gives the GR weak-field deflection 2rs/b.
// This is an approximation, not an exact multi-body spacetime solution.
export function laserTrace(laser, bodies, extent = 1e10, stopPlane = null) {
  const start = laser.a.slice(),
    points = [start];
  if (!laser.b) return { points, status: "pending" };
  const unit = (v) => {
    const n = Math.hypot(...v);
    return n > 0 ? v.map((x) => x / n) : null;
  };
  let direction = unit(laser.b.map((v, i) => v - start[i]));
  if (!direction) return { points, status: "direction" };
  const sources = bodies.map((b) => ({
    pos: b.pos,
    rs: rsKm(b),
    radius: Math.max(b.diameter / 2, rsKm(b)),
    blackhole: b.kind === "blackhole",
  }));
  const reach = Math.max(
    1,
    extent,
    ...sources.map(
      (b) => Math.hypot(...b.pos.map((v, i) => v - start[i])) + b.radius,
    ),
  );
  const limit = reach * 1000;
  let p = start,
    travelled = 0,
    strong = false;
  const bend = (at, dir) => {
    let n = 1;
    const gradient = [0, 0, 0];
    for (const b of sources) {
      const delta = b.pos.map((v, i) => v - at[i]),
        r = Math.max(Math.hypot(...delta), b.radius, 1e-12);
      n += b.rs / r;
      if (b.rs / r > 0.05) strong = true;
      for (let i = 0; i < 3; i++)
        gradient[i] += (b.rs * delta[i]) / (r * r * r);
    }
    const parallel = gradient.reduce((s, v, i) => s + v * dir[i], 0);
    return gradient.map((v, i) => (v - parallel * dir[i]) / n);
  };
  for (let step = 0; step < 6000 && travelled < limit; step++) {
    let h = Math.max(reach / 128, travelled * 0.08);
    for (const b of sources) {
      const r = Math.hypot(...b.pos.map((v, i) => v - p[i]));
      if (r <= b.radius * (1 + 1e-10))
        return { points, status: b.blackhole ? "captured" : "blocked", strong };
      h = Math.min(h, r * 0.04);
    }
    h = Math.min(h, limit - travelled);
    const k = bend(p, direction);
    const middleDir = unit(direction.map((v, i) => v + (k[i] * h) / 2));
    const middle = p.map((v, i) => v + (direction[i] * h) / 2);
    const kMid = bend(middle, middleDir);
    const next = p.map((v, i) => v + middleDir[i] * h);
    // Clip the segment at the first opaque surface / horizon it hits.
    let hit = null;
    let visibleStep = h;
    if (stopPlane) {
      const before=p.reduce((sum,v,i)=>sum+(v-stopPlane.point[i])*stopPlane.normal[i],0);
      const after=next.reduce((sum,v,i)=>sum+(v-stopPlane.point[i])*stopPlane.normal[i],0);
      if(before<0 && after>=0) visibleStep=h*(-before/(after-before));
    }
    for (const b of sources) {
      const offset = p.map((v, i) => v - b.pos[i]);
      const along = offset.reduce((s, v, i) => s + v * middleDir[i], 0);
      const discriminant =
        along * along -
        offset.reduce((s, v) => s + v * v, 0) +
        b.radius * b.radius;
      if (discriminant < 0) continue;
      const t = -along - Math.sqrt(discriminant);
      if (t >= 0 && t <= visibleStep && (!hit || t < hit.t)) hit = { t, b };
    }
    if (hit) {
      points.push(p.map((v, i) => v + middleDir[i] * hit.t));
      return {
        points,
        status: hit.b.blackhole ? "captured" : "blocked",
        strong,
      };
    }
    if (stopPlane) {
      const before = p.reduce((sum,v,i)=>sum+(v-stopPlane.point[i])*stopPlane.normal[i],0);
      const after = next.reduce((sum,v,i)=>sum+(v-stopPlane.point[i])*stopPlane.normal[i],0);
      if (before < 0 && after >= 0) {
        points.push(p.map((v,i)=>v+(next[i]-v)*(-before/(after-before))));
        return {points, status:"arrived", strong};
      }
    }
    direction = unit(direction.map((v, i) => v + kMid[i] * h));
    p = next;
    travelled += h;
    points.push(p);
  }
  return {
    points,
    direction,
    status: travelled >= limit ? "escaped" : "limit",
    strong,
  };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
// Masa je u kg. Za obi?na tela izvodimo je iz g = GM/R?, a za crnu rupu iz pre?nika horizonta.
export function massFromBody(b) {
  if (b.kind === "blackhole") {
    return b.mass ?? (b.diameter * 1000 * C2) / (4 * G);
  }
  return (
    b.mass ?? ((b.gravityG ?? 1) * G_EARTH * Math.pow(b.diameter * 500, 2)) / G
  );
}
export function rsKm(b) {
  return (2 * G * massFromBody(b)) / C2 / 1000;
}
// Vra?a lokalne fizi?ke veli?ine. Jedan spolja?nji sferni izvor koristi ?varc?ildovo re?enje; vi?e izvora aproksimaciju slabog polja.
export function physicalAt(pos, bodies, mode = "practical") {
  if (!bodies.length)
    return {
      alpha: 1,
      phi: 0,
      spatial: 1,
      exact: true,
      valid: true,
      reason: "Prazan prostor",
    };
  let phi = 0,
    invalid = false;
  for (const b of bodies) {
    const d = length(subtract(pos, b.pos)),
      r = Math.max(d, b.diameter / 2);
    if (b.kind === "blackhole" && d <= rsKm(b)) invalid = true;
    const M = massFromBody(b),
      R = b.diameter * 500;
    let contribution;
    if (b.kind !== "blackhole" && d < r) {
      contribution = ((-G * M) / (2 * R)) * (3 - ((d * KM) / R) ** 2);
    } else {
      contribution = (-G * M) / (r * KM);
    }
    phi += contribution;
  }
  if (invalid)
    return {
      alpha: null,
      phi,
      spatial: null,
      exact: false,
      valid: false,
      reason: "Unutar horizonta: statički sat nije definisan",
    };
  // Exact exterior single-source Schwarzschild, for coordinate radius interpreted as areal radius.
  if (bodies.length === 1) {
    const b = bodies[0],
      r = length(subtract(pos, b.pos)),
      rs = rsKm(b),
      surface = b.diameter / 2;
    if (r >= surface && r > rs) {
      const u = rs / r;
      return {
        alpha: Math.sqrt(1 - u),
        phi,
        spatial: 1 / Math.sqrt(1 - u),
        exact: true,
        valid: true,
        reason: "Švarcšild — spoljašnja oblast",
      };
    }
  }
  const val = 1 + (2 * phi) / C2;
  if (val < 0.98)
    return {
      alpha: null,
      phi,
      spatial: null,
      exact: false,
      valid: false,
      reason: "Jako polje: aproksimacija slabog polja nije pouzdana",
    };
  return {
    alpha: Math.sqrt(val),
    phi,
    spatial: Math.sqrt(1 - (2 * phi) / C2),
    exact: false,
    valid: true,
    reason: "Aproksimacija slabog polja",
  };
}
export function earthReference(bodies) {
  const earth = bodies.find((b) => b.name === "Zemlja");
  if (!earth)
    return {
      alpha: Math.sqrt(
        1 - (2 * G * 5.97217e24) / (6371000 * C2) - 465.1 ** 2 / C2,
      ),
      note: "Standardizovana Zemlja bez drugih tela",
    };
  const r = earth.diameter / 2;
  const near = [earth.pos[0] + r, earth.pos[1], earth.pos[2]];
  const v = physicalAt(near, bodies);
  // Earth equator rotation ~465.1 m/s; velocity reference in simplified inertial frame.
  return {
    alpha: v.alpha == null ? null : v.alpha * Math.sqrt(1 - 465.1 ** 2 / C2),
    note: "Približno: gravitacija prisutnih tela + rotacija Zemlje; bez punog relativističkog modela rotacije i plime",
  };
}
// Iz lokalnog faktora protoka vremena ra?unamo ka?njenje i pore?enje sa referentnom Zemljom.
export function clockResults(pos, bodies) {
  const v = physicalAt(pos, bodies),
    ref = earthReference(bodies);
  return {
    ...v,
    earthAlpha: ref.alpha,
    earthNote: ref.note,
    dayLagMicroseconds:
      v.alpha == null
        ? null
        : ((v.exact && bodies.length === 1
            ? rsKm(bodies[0]) /
              Math.max(length(subtract(pos, bodies[0].pos)), 1e-30)
            : (-2 * v.phi) / C2) /
            (1 + v.alpha)) *
          86400 *
          1e6,
    earthRatio:
      v.alpha != null && ref.alpha != null ? v.alpha / ref.alpha : null,
  };
}
// Sopstvenu du?inu integri?emo du? zadatog pravog koordinatnog segmenta; to nije pretraga geodezije.
export function distanceResult(a, b, bodies, steps = 256) {
  const dx = subtract(b, a),
    eu = length(dx);
  // Simpson integration of proper spatial length along the specified straight coordinate segment.
  // Single-source Schwarzschild: gamma_ij = delta_ij + (rs/(r-rs))*n_i*n_j.
  // Multi-source: first post-Newtonian weak-field conformal approximation gamma_ij=(1-2Phi/c²)*delta_ij.
  const single = bodies.length === 1 ? bodies[0] : null;
  const dir = eu ? dx.map((v) => v / eu) : [0, 0, 0],
    cuts = new Set([0, eu]);
  const invalid = { eu, proper: null, excess: null, valid: false };
  for (const source of bodies) {
    const from = subtract(source.pos, a),
      along = dot(from, dir);
    const impact = length(from.map((v, i) => v - along * dir[i]));
    const nearest = length(
      from.map((v, i) => v - Math.max(0, Math.min(eu, along)) * dir[i]),
    );
    const rs = rsKm(source),
      surface = source.diameter / 2;
    // Detect crossings geometrically even if the object lies between samples.
    if ((source.kind === "blackhole" || single) && nearest <= rs)
      return invalid;
    if (single && nearest < surface) return invalid;
    if (along > 0 && along < eu) cuts.add(along);
    for (
      let gap = Math.max(impact, surface);
      gap > 0 && gap < eu + Math.abs(along);
      gap *= 2
    ) {
      for (const cut of [along - gap, along + gap])
        if (cut > 0 && cut < eu) cuts.add(cut);
    }
  }
  const knots = [...cuts].sort((x, y) => x - y);
  const count = Math.max(
    2,
    2 * Math.ceil(steps / (2 * Math.max(1, knots.length - 1))),
  );
  let excess = 0;
  for (let k = 1; k < knots.length; k++) {
    const lo = knots[k - 1],
      hi = knots[k],
      step = (hi - lo) / count;
    let sum = 0;
    for (let i = 0; i <= count; i++) {
      const p = a.map((v, j) => v + dir[j] * (lo + i * step));
      let epsilon;
      if (single) {
        const rv = subtract(p, single.pos),
          r = length(rv),
          rs = rsKm(single);
        const projection = dot(rv, dir) / r;
        epsilon = (rs / (r - rs)) * projection ** 2;
      } else {
        const state = physicalAt(p, bodies);
        if (!state.valid) return invalid;
        epsilon = (-2 * state.phi) / C2;
      }
      sum +=
        ((i === 0 || i === count ? 1 : i % 2 ? 4 : 2) * epsilon) /
        (1 + Math.sqrt(1 + epsilon));
    }
    excess += (sum * step) / 3;
  }
  return { eu, proper: eu + excess, excess, valid: true };
}
// Mathematical visual mapping of the radial weak-field metric, in chosen coordinate convention.
// Its 2D/3D Euclidean positions are NOT a unique GR prediction for 'node displacement'.
// Stable integral used for the physical radial metric readout (not display deformation).
function radialExcessKm(start, span, rs) {
  if (!(span > 0) || !(rs > 0)) return 0;
  const end = start + span;
  const v0 = Math.sqrt(Math.max(0, 1 - rs / start));
  const v1 = Math.sqrt(Math.max(0, 1 - rs / end));
  const deltaV = ((rs / start) * (span / end)) / (v0 + v1);
  // Equivalent to integrating sqrt(1-rs/(core+u))^(-1)-1 from 0 to r,
  // rearranged to avoid subtracting nearly equal lengths in weak fields.
  return (
    rs *
    (0.5 * Math.log1p(span / start) +
      Math.log1p(deltaV / (1 + v0)) +
      deltaV / ((1 + v0) * (1 + v1)))
  );
}
export function visualDisplacement(pos, bodies, amplifier, extent) {
  return volumeDisplacement(pos, bodies, amplifier);
}
// A metrically meaningful, unamplified measurement for an inspected grid node:
// excess proper radial distance from the node to a *specified outer reference sphere*,
// relative to the same straight radial segment in Euclidean space.
// This is not an intrinsic coordinate displacement of a material node: curved space
// does not assign a unique displacement vector in a flat 3D embedding.
// For a single exterior Schwarzschild source the expression is exact in areal radius.
// For multiple sources we integrate the weak-field spatial metric along a radial ray
// from the nearest source, and explicitly identify that approximation.
// Metri?ki vi?ak je fizi?ka du?ina u odnosu na izabranu referencu. Nije isto ?to i vizuelni pomeraj ?vora.
export function nodeMetricOffset(pos, bodies, extent) {
  const zero = [0, 0, 0];
  if (!bodies.length)
    return {
      valid: true,
      excessKm: 0,
      vectorKm: zero,
      exact: true,
      referenceKm: Math.max(...extent),
      reason: "Prazan prostor: ravna metrika",
    };
  const nearest = bodies.reduce((best, b) => {
    const r = length(subtract(pos, b.pos));
    return !best || r < best.r ? { b, r } : best;
  }, null);
  const source = nearest.b,
    r = nearest.r,
    rs = rsKm(source),
    surface = source.diameter / 2;
  const referenceKm = Math.max(
    2 * Math.max(...extent),
    r * 1.05,
    1.05 * surface,
    1.05 * rs,
  );
  if (r === 0 || r <= Math.max(surface, rs) * 1.0000000001)
    return {
      valid: false,
      excessKm: null,
      vectorKm: null,
      exact: false,
      referenceKm,
      reason:
        "Čvor je u telu, u centru izvora ili na horizontu; spoljašnji radijalni metrički model ovde nije primenljiv",
    };
  const direction = subtract(pos, source.pos).map((v) => v / r);
  let excessKm = 0,
    exact = bodies.length === 1;
  if (exact) {
    // Stable rearrangement of the Schwarzschild radial proper-length integral:
    // int_r^R [ 1/sqrt(1-rs/u) - 1 ] du.
    // Avoid subtracting two near-equal enormous lengths in weak fields.
    excessKm = radialExcessKm(r, referenceKm - r, rs);
  } else {
    // First post-Newtonian spatial metric: dl²=(1-2 Phi/c²) dx².
    // Integrate the excess rather than subtracting two long distances,
    // which would lose precision when the distortion is tiny.
    const steps = 256,
      h = (referenceKm - r) / steps;
    let weighted = 0;
    for (let i = 0; i <= steps; i++) {
      const radius = r + i * h;
      const p = source.pos.map((v, k) => v + radius * direction[k]);
      const state = physicalAt(p, bodies);
      if (!state.valid || !Number.isFinite(state.phi))
        return {
          valid: false,
          excessKm: null,
          vectorKm: null,
          exact: false,
          referenceKm,
          reason:
            "Polje je izvan pouzdanog područja aproksimacije slabog polja",
        };
      const eps = (-2 * state.phi) / C2,
        root = Math.sqrt(1 + eps);
      const delta = eps / (root + 1);
      weighted += (i === 0 || i === steps ? 1 : i % 2 === 0 ? 2 : 4) * delta;
    }
    excessKm = (h * weighted) / 3;
  }
  if (!Number.isFinite(excessKm) || excessKm < 0)
    return {
      valid: false,
      excessKm: null,
      vectorKm: null,
      exact,
      referenceKm,
      reason: "Numerički rezultat nije pouzdan za ove parametre",
    };
  return {
    valid: true,
    excessKm,
    vectorKm: direction.map((v) => -v * excessKm),
    exact,
    referenceKm,
    reason: exact
      ? "Egzaktan Švarcšildov radijalni metrički višak između čvora i referentne sfere"
      : "Radijalni metrički višak u aproksimaciji slabog polja (najbliži izvor kao referentni centar)",
  };
}

// Shared display embedding for all views. Each source is evaluated at the
// SAME neutral position: body order cannot change the deformation.
// The slider sets the display strength. Each source adapts its gain at each
// node using a softened tidal profile, normalized to one at the source.
// Zajedni?ka ilustracija za sve prikaze. Izvori se ra?unaju iz neutralne ta?ke, pa redosled tela ne menja rezultat.
export function volumeDisplacement(pos, bodies, amplifier) {
  const amp = Math.max(0, amplifier),
    weighted = [0, 0, 0];
  let weight = 0;
  if (!amp || !bodies.length) return weighted;
  for (const b of bodies) {
    const rs = rsKm(b);
    if (!(rs > 0)) continue;
    const radius = Math.max(b.diameter / 2, 1e-9);
    const core = b.kind === "blackhole" ? Math.max(radius, rs) + rs : radius;
    const dv = subtract(b.pos, pos),
      r = length(dv);
    const inverseRadiusSquared = 1 / (1 + (r / core) ** 2);
    // Outside the core the tidal contrast falls as 1/r³. A weaker background
    // keeps distant lines continuous, and compactness supplies the mass scale.
    const tidalContrast = inverseRadiusSquared * Math.sqrt(inverseRadiusSquared);
    const localGain = 0.4 + 3.6 * tidalContrast;
    // Increase compression smoothly inside the material sphere. Both the
    // correction and its slope vanish at the surface.
    const depth = Math.max(0, 1 - (r / radius) ** 2);
    const interiorGain = b.kind === "blackhole" ? 1 : 1 + depth * depth;
    const raw = amp * (rs / core) * inverseRadiusSquared * localGain * interiorGain;
    weight += raw;
    for (let k = 0; k < 3; k++) weighted[k] += dv[k] * raw;
  }
  // For an isolated source the displayed radius is r/(1+weight).
  // A fixed multiplier here would leave a hollow core even at extreme gain.
  return weighted.map((v) => v / (1 + weight));
}
// Compatibility helper: the normal component of the SAME vector field.
// A source exactly in a plane produces in-plane contraction, not an arbitrary
// jump to a positive or negative normal branch.
export function warpSurface(pos, bodies, amplifier, extent, normal = 2) {
  return volumeDisplacement(pos, bodies, amplifier)[normal];
}
export function fieldStrength(pos, bodies) {
  const p = physicalAt(pos, bodies);
  const deficit =
    p.exact && bodies.length === 1
      ? rsKm(bodies[0]) / length(subtract(pos, bodies[0].pos))
      : (-2 * p.phi) / C2;
  return p.alpha == null ? 1 : Math.max(0, deficit / (1 + p.alpha));
}
export function fmt(n, digits = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("sr-RS", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(n);
}
// Unos prati srpski zapis: ta?ka razdvaja hiljade, a zarez decimale.
export function parseLocale(s) {
  if (typeof s === "number") return s;
  return Number(
    String(s).replace(/\./g, "").replace(",", ".").replace(/\s/g, ""),
  );
}

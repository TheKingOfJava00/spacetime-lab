import { G, G_EARTH, C2, massFromBody } from "./physics.js";
import { V } from "./math.js";

export const COLLISION_MODES = [
  { id: "soft", label: "Soft · spajanje" },
  { id: "hard", label: "Hard · lomljenje" },
  { id: "bounce", label: "Elastično · odbijanje" },
];

export function sphereContact(a, b, previous) {
  const radius = (a.diameter + b.diameter) / 2;
  const end = V.sub(b.pos, a.pos);
  const startA = previous.get(a), startB = previous.get(b);
  const start = startA && startB ? V.sub(startB, startA) : end;
  const motion = V.sub(end, start);
  const distanceSquared = V.dot(start, start);
  const boundary = distanceSquared - radius ** 2;
  const approach = V.dot(start, motion);
  let time = 0;
  if (boundary > 0) {
    const travelSquared = V.dot(motion, motion);
    const discriminant = approach ** 2 - travelSquared * boundary;
    if (approach >= 0 || discriminant < 0) return null;
    time = boundary / (-approach + Math.sqrt(discriminant));
    if (time > 1) return null;
  } else if (approach >= 0 && V.norm(end) > radius) {
    return null;
  }
  const separation = V.add(start, V.mul(motion, time));
  const relativeVelocity = V.sub(b.velocity, a.velocity);
  const normal = V.norm(separation) > 0 ? V.unit(separation)
    : V.norm(relativeVelocity) > 0 ? V.mul(V.unit(relativeVelocity), -1)
      : [1, 0, 0];
  return { normal, radius, time, closing: Math.max(0, -V.dot(relativeVelocity, normal)) };
}

export function rebound(a, b, contact, restitution, previous, dt) {
  const { normal, radius, time, closing } = contact;
  const ma = massFromBody(a), mb = massFromBody(b);
  const weightA = ma + mb > 0 ? mb / (ma + mb) : 0.5;
  const weightB = 1 - weightA;
  const impulse = closing * (1 + restitution);
  a.velocity = V.sub(a.velocity, V.mul(normal, impulse * weightA));
  b.velocity = V.add(b.velocity, V.mul(normal, impulse * weightB));
  // Rewind a swept hit to first contact, then drift through the rest of the step.
  const startA = previous.get(a), startB = previous.get(b);
  if (startA && startB) {
    a.pos = V.add(startA, V.mul(V.sub(a.pos, startA), time));
    b.pos = V.add(startB, V.mul(V.sub(b.pos, startB), time));
  }
  const overlap = radius * 1.000001 - V.dot(V.sub(b.pos, a.pos), normal);
  if (overlap > 0) {
    a.pos = V.sub(a.pos, V.mul(normal, overlap * weightA));
    b.pos = V.add(b.pos, V.mul(normal, overlap * weightB));
  }
  if (startA && startB) {
    a.pos = V.add(a.pos, V.mul(a.velocity, dt * (1 - time)));
    b.pos = V.add(b.pos, V.mul(b.velocity, dt * (1 - time)));
  }
}

// A regular volume sample clips a nearest-site Voronoi partition to a sphere.
// Cell volumes and centroids are measured from the same samples.
function sampleVoronoi(count, impactAxis) {
  const sideways = V.unit(V.cross(impactAxis, Math.abs(impactAxis[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]));
  const other = V.cross(impactAxis, sideways);
  const sites = Array.from({ length: count }, (_, index) => {
    const axial = 1 - (2 * index + 1) / count;
    const phase = index * Math.PI * (3 - Math.sqrt(5));
    const radial = Math.sqrt(1 - axial ** 2) * (index % 2 ? 0.68 : 0.49);
    const axialBias = axial * 0.65 + 0.12;
    return V.add(V.mul(impactAxis, axialBias), V.add(
      V.mul(sideways, radial * Math.cos(phase)),
      V.mul(other, radial * Math.sin(phase)),
    ));
  });
  const cells = sites.map(() => ({ volume: 0, sum: [0, 0, 0] }));
  const resolution = 15;
  let samples = 0;
  for (let x = -resolution; x <= resolution; x++) {
    for (let y = -resolution; y <= resolution; y++) {
      for (let z = -resolution; z <= resolution; z++) {
        if (x * x + y * y + z * z > resolution ** 2) continue;
        const point = [x / resolution, y / resolution, z / resolution];
        let nearest = 0, best = Infinity;
        for (const [i, site] of sites.entries()) {
          const dx = point[0] - site[0], dy = point[1] - site[1], dz = point[2] - site[2];
          const squared = dx * dx + dy * dy + dz * dz;
          if (squared < best) {
            nearest = i;
            best = squared;
          }
        }
        const cell = cells[nearest];
        cell.volume++;
        for (let axis = 0; axis < 3; axis++) cell.sum[axis] += point[axis];
        samples++;
      }
    }
  }
  return cells.filter(cell => cell.volume > 0).map(cell => ({
    fraction: cell.volume / samples,
    center: V.mul(cell.sum, 1 / cell.volume),
  }));
}

export function fractureBody(body, impactAxis, impactSpeed, otherMass, nextId) {
  const mass = massFromBody(body);
  const radius = body.diameter / 2;
  const massRatio = mass + otherMass > 0 ? otherMass / (mass + otherMass) : 0.5;
  const escapeSpeed = Math.sqrt(2 * G * mass / (1e9 * radius));
  const severity = impactSpeed * Math.sqrt(massRatio) / Math.max(escapeSpeed, 1e-6);
  const count = 2 + Math.min(5, Math.floor(Math.log2(1 + severity) * 2));
  const cells = sampleVoronoi(count, impactAxis);
  const kind = body.kind === "planet" ? "asteroid" : body.kind;
  const fragments = cells.map(({ fraction, center }, i) => {
    const fragmentMass = mass * fraction;
    const diameter = kind === "blackhole" && fragmentMass > 0
      ? 4 * G * fragmentMass / (C2 * 1000) : body.diameter * Math.cbrt(fraction);
    return {
      ...body,
      id: nextId(),
      scriptName: undefined,
      name: `${body.name || "Telo"} · fragment ${i + 1}`,
      kind,
      diameter,
      mass: fragmentMass,
      gravityG: G * fragmentMass / ((diameter * 500) ** 2 * G_EARTH),
      acceleration: 0,
      collisionMode: "bounce",
      showVelocity: false,
      velocityHandle: undefined,
      pos: center,
    };
  });
  // Collisions still use equivalent spheres, so space them to avoid instant
  // contacts between siblings. The Voronoi centers have a zero weighted mean.
  let spread = radius;
  for (const [i, fragment] of fragments.entries()) {
    for (const other of fragments.slice(i + 1)) {
      const distance = V.norm(V.sub(fragment.pos, other.pos));
      spread = Math.max(spread, 0.505 * (fragment.diameter + other.diameter) / distance);
    }
  }
  for (const fragment of fragments) {
    fragment.velocity = V.add(body.velocity, V.mul(fragment.pos, impactSpeed * massRatio * 0.35));
    fragment.pos = V.add(body.pos, V.mul(fragment.pos, spread));
  }
  return fragments;
}

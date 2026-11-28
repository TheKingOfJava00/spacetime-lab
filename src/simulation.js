import { G, G_EARTH, C2, massFromBody } from "./physics.js";
import { V } from "./math.js";
import { sphereContact, rebound, fractureBody } from "./collisions.js";

// Positions are km, velocities km/s and time seconds. Apply each pair's
// attraction to both bodies in the same pass to conserve linear momentum.
const gravityKm = G / 1e9;
// The handle has a length in scene coordinates. Only its direction contributes
// to the initial velocity, whose magnitude is entered separately in km/s.
export function initialMotion(body, simulation, settings) {
  const saved = simulation?.initial.get(body);
  const velocity = saved?.velocity ?? body.velocity ?? [0, 0, 0];
  const speed = Math.hypot(...velocity);
  const length = Math.max(
    body.diameter,
    Math.max(settings.dimX, settings.dimY, settings.dimZ) * 0.18,
  );
  const offset =
    body.velocityHandle ??
    (speed
      ? velocity.map((value) => (value / speed) * length)
      : [length, 0, 0]);
  return {
    speed,
    offset,
    tip: body.pos.map((value, axis) => value + offset[axis]),
  };
}

export function setInitialMotion(body, simulation, speed, offset) {
  const length = Math.hypot(...offset);
  if (
    !Number.isFinite(speed) ||
    speed < 0 ||
    !Number.isFinite(length) ||
    !length
  )
    return false;
  const velocity = offset.map((value) => (value / length) * speed);
  body.velocityHandle = offset.slice();
  const saved = simulation?.initial.get(body);
  if (saved) saved.velocity = velocity;
  else body.velocity = velocity;
  return true;
}
function gravitySample(bodies, masses) {
  const acceleration = bodies.map(() => [0, 0, 0]);
  let safeStep = Infinity;
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i],
        b = bodies[j];
      const delta = b.pos.map((v, k) => v - a.pos[k]);
      // Inside touching spheres, continue with a finite, linear restoring
      // force. Outside contact the usual inverse-square law is exact.
      const r = Math.max(
        Math.hypot(...delta),
        (a.diameter + b.diameter) / 2,
        1e-9,
      );
      const factor = gravityKm / r ** 3;
      const speed = Math.hypot(...a.velocity.map((v, k) => v - b.velocity[k]));
      safeStep = Math.min(
        safeStep,
        0.04 / Math.sqrt(factor * (masses[i] + masses[j])),
        (0.08 * r) / speed,
      );
      for (let k = 0; k < 3; k++) {
        acceleration[i][k] += delta[k] * factor * masses[j];
        acceleration[j][k] -= delta[k] * factor * masses[i];
      }
    }
  }
  return { acceleration, safeStep };
}

// Integrate the prescribed change in speed between the two gravity kicks.
// Braking only acts until the body stops, including within a single step.
function driftBody(body, dt, { acceleration, direction }) {
  if (acceleration !== 0) {
    const speed = Math.hypot(...body.velocity);
    if (speed > 0 || acceleration > 0) {
      const activeTime = acceleration < 0 ? Math.min(dt, -speed / acceleration) : dt;
      const nextSpeed = Math.max(0, speed + acceleration * activeTime);
      const distance = (speed + nextSpeed) * 0.5 * activeTime;
      const heading = speed > 0 ? body.velocity.map(value => value / speed) : direction;
      for (let axis = 0; axis < 3; axis++) {
        body.pos[axis] += heading[axis] * distance;
        body.velocity[axis] = heading[axis] * nextSpeed;
      }
    }
    return;
  }
  for (let axis = 0; axis < 3; axis++) body.pos[axis] += body.velocity[axis] * dt;
}

export class NewtonSimulation {
  running = false;
  elapsed = 0;
  speed = 1;
  initial = new Map();
  trails = new Map();
  absorbed = new Set();
  fragments = new Set();
  nextFragment = 0;
  sceneRevision = 0;

  resolveContacts(bodies, previous = new Map(), dt = 0) {
    const rank = { asteroid: 0, planet: 1, star: 2, blackhole: 3 };
    let changed = false;
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i],
          b = bodies[j];
        const contact = sphereContact(a, b, previous);
        if (!contact) continue;
        const modeA = a.collisionMode ?? "soft", modeB = b.collisionMode ?? "soft";
        if (modeA !== "soft" || modeB !== "soft") {
          const breaks = contact.closing > 1e-9 && (modeA === "hard" || modeB === "hard");
          if (breaks) {
            this.fractureContact(bodies, a, b, modeA, modeB, contact, previous);
          } else if (contact.closing > 0 || V.norm(V.sub(b.pos, a.pos)) < contact.radius) {
            rebound(a, b, contact, 1, previous, dt);
          } else {
            continue;
          }
          previous.delete(a);
          previous.delete(b);
          changed = true;
          // Parts generated in this pass already have separated collision spheres.
          if (breaks) {
            i = -1;
            break;
          }
          continue;
        }
        const ma = massFromBody(a),
          mb = massFromBody(b),
          mass = ma + mb;
        const winner =
          rank[b.kind] > rank[a.kind] || (a.kind === b.kind && mb > ma) ? b : a;
        const other = winner === a ? b : a;
        const weight = mass ? mb / mass : 0.5;
        const diameter =
          winner.kind === "blackhole"
            ? (4 * G * mass) / C2 / 1000
            : Math.cbrt(a.diameter ** 3 + b.diameter ** 3);
        winner.pos = a.pos.map((v, k) => v + (b.pos[k] - v) * weight);
        winner.velocity = a.velocity.map(
          (v, k) => v + (b.velocity[k] - v) * weight,
        );
        Object.assign(winner, {
          mass,
          diameter,
          gravityG: (G * mass) / (diameter * 500) ** 2 / G_EARTH,
        });
        this.absorbed.add(other);
        bodies.splice(bodies.indexOf(other), 1);
        this.trails.delete(other);
        previous.delete(winner);
        this.sceneRevision++;
        changed = true;
        i = -1;
        break;
      }
    }
    return changed;
  }

  fractureContact(bodies, a, b, modeA, modeB, contact, previous) {
    rebound(a, b, contact, 0.25, previous, 0);
    const ma = massFromBody(a), mb = massFromBody(b);
    const nextId = () => "fragment-" + ++this.nextFragment;
    const partsA = modeA === "hard"
      ? fractureBody(a, contact.normal, contact.closing, mb, nextId) : [a];
    const partsB = modeB === "hard"
      ? fractureBody(b, V.mul(contact.normal, -1), contact.closing, ma, nextId) : [b];
    const rightEdge = Math.max(...partsA.map(part => V.dot(part.pos, contact.normal) + part.diameter / 2));
    const leftEdge = Math.min(...partsB.map(part => V.dot(part.pos, contact.normal) - part.diameter / 2));
    const overlap = Math.max(0, rightEdge - leftEdge + contact.radius * 1e-6);
    const weight = ma + mb > 0 ? mb / (ma + mb) : 0.5;
    for (const part of partsA) part.pos = V.sub(part.pos, V.mul(contact.normal, overlap * weight));
    for (const part of partsB) part.pos = V.add(part.pos, V.mul(contact.normal, overlap * (1 - weight)));
    for (const [body, parts] of [[a, partsA], [b, partsB]]) {
      if (parts[0] === body) continue;
      this.absorbed.add(body);
      this.trails.delete(body);
      bodies.splice(bodies.indexOf(body), 1, ...parts);
      for (const part of parts) this.fragments.add(part);
    }
    this.sceneRevision++;
    this.sync(bodies);
  }

  sync(bodies) {
    for (const body of this.initial.keys()) {
      if (!bodies.includes(body) && !this.absorbed.has(body)) {
        this.initial.delete(body);
        this.trails.delete(body);
      }
    }
    for (const body of bodies) {
      body.velocity ??= [0, 0, 0];
      if (this.initial.has(body)) continue;
      const handle = body.velocityHandle ?? body.velocity;
      const length = Math.hypot(...handle);
      this.initial.set(body, {
        pos: body.pos.slice(),
        velocity: body.velocity.slice(),
        mass: body.mass,
        diameter: body.diameter,
        gravityG: body.gravityG,
        acceleration: Number.isFinite(body.acceleration) ? body.acceleration : 0,
        direction: length > 0 ? handle.map(value => value / length) : [1, 0, 0],
      });
      this.trails.set(body, [body.pos.slice()]);
    }
  }
  play(bodies) {
    this.sync(bodies);
    this.running = bodies.length > 0;
  }
  reset(bodies) {
    this.running = false;
    for (let i = bodies.length - 1; i >= 0; i--) {
      if (this.fragments.has(bodies[i])) bodies.splice(i, 1);
    }
    for (const body of this.absorbed) {
      if (!this.fragments.has(body)) bodies.push(body);
    }
    this.absorbed.clear();
    this.fragments.clear();
    for (const body of bodies) {
      const state = this.initial.get(body);
      if (state) {
        body.pos = state.pos.slice();
        body.velocity = state.velocity.slice();
        Object.assign(body, {
          mass: state.mass,
          diameter: state.diameter,
          gravityG: state.gravityG,
        });
      }
    }
    this.initial.clear();
    this.trails.clear();
    this.elapsed = 0;
  }
  advance(bodies, seconds) {
    if (!this.running || seconds <= 0) return;
    this.sync(bodies);
    if (!bodies.length) {
      this.running = false;
      return;
    }
    this.resolveContacts(bodies);
    let masses = bodies.map(massFromBody);
    let remaining = seconds * this.speed;
    // Velocity Verlet. At extreme playback rates prefer fewer simulated
    // seconds over taking an unstable step or blocking the interface.
    let field = gravitySample(bodies, masses);
    for (let step = 0; remaining > 0 && step < 128; step++) {
      const dt = Math.min(remaining, field.safeStep);
      const previous = new Map(bodies.map((b) => [b, b.pos.slice()]));
      for (const [i, body] of bodies.entries()) {
        for (let k = 0; k < 3; k++) {
          body.velocity[k] += (field.acceleration[i][k] * dt) / 2;
        }
        driftBody(body, dt, this.initial.get(body));
      }
      field = gravitySample(bodies, masses);
      for (const [i, body] of bodies.entries()) {
        for (let k = 0; k < 3; k++)
          body.velocity[k] += (field.acceleration[i][k] * dt) / 2;
      }
      this.elapsed += dt;
      if (this.resolveContacts(bodies, previous, dt)) {
        masses = bodies.map(massFromBody);
        field = gravitySample(bodies, masses);
      }
      remaining -= dt;
      if (remaining <= 0 || step % 8 === 7) {
        for (const body of bodies) {
          const trail = this.trails.get(body);
          if (body.pos.every((v, k) => v === trail.at(-1)[k])) continue;
          trail.push(body.pos.slice());
          if (trail.length > 1024) trail.shift();
        }
      }
    }
  }
}

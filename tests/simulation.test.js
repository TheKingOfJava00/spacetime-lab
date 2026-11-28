import test from "node:test";
import assert from "node:assert/strict";
import { NewtonSimulation } from "../src/simulation.js";
import { G } from "../src/physics.js";

test("two equal masses orbit their common center for one period", () => {
  const mass = 1e24,
    separation = 100000;
  const speed = Math.sqrt((G * mass) / (2e9 * separation));
  const period = (Math.PI * separation) / speed;
  const bodies = [-1, 1].map((sign) => ({
    mass,
    diameter: 1000,
    pos: [(sign * separation) / 2, 0, 0],
    velocity: [0, sign * speed, 0],
  }));
  const sim = new NewtonSimulation();
  sim.play(bodies);
  sim.speed = period;
  for (let i = 0; i < 100; i++) sim.advance(bodies, 0.01);
  assert.ok(Math.abs(sim.elapsed / period - 1) < 1e-10);
  assert.ok(
    Math.hypot(bodies[0].pos[0] + separation / 2, bodies[0].pos[1]) <
      separation * 0.003,
  );
  assert.deepEqual(
    bodies[0].pos,
    bodies[1].pos.map((v) => (v === 0 ? 0 : -v)),
  );
  assert.ok(sim.trails.get(bodies[0]).length > 50);
});

test("fractional speed, pause, resume and reset retain the correct state", () => {
  const b = { diameter: 2, mass: 1, pos: [0, 0, 0], velocity: [4, 0, 0] };
  const sim = new NewtonSimulation();
  sim.speed = 0.25;
  sim.play([b]);
  sim.advance([b], 2);
  assert.equal(b.pos[0], 2);
  sim.running = false;
  sim.advance([b], 20);
  assert.equal(b.pos[0], 2);
  sim.play([b]);
  sim.advance([b], 2);
  assert.equal(b.pos[0], 4);
  sim.reset([b]);
  assert.deepEqual(b.pos, [0, 0, 0]);
  assert.deepEqual(b.velocity, [4, 0, 0]);
  assert.equal(sim.elapsed, 0);
  assert.equal(sim.trails.size, 0);
});

test("bodies initially at rest attract; coincident centers stay finite", () => {
  for (const x of [0, 10000]) {
    const bodies = [0, x].map((p) => ({
      pos: [p, 0, 0],
      mass: 1e24,
      diameter: 10,
    }));
    const sim = new NewtonSimulation();
    sim.play(bodies);
    sim.advance(bodies, 10);
    assert.ok(bodies.every((b) => b.pos.every(Number.isFinite)));
    if (x) assert.ok(bodies[0].velocity[0] > 0 && bodies[1].velocity[0] < 0);
  }
});

test("constant acceleration uses the launch direction and edits take effect after reset", () => {
  const body = {
    diameter: 2, mass: 1, pos: [0, 0, 0],
    velocityHandle: [0, 10, 0], acceleration: 2,
  };
  const sim = new NewtonSimulation();
  sim.play([body]);
  sim.advance([body], 2);
  assert.deepEqual(body.pos, [0, 4, 0]);
  assert.deepEqual(body.velocity, [0, 4, 0]);
  body.acceleration = 3;
  sim.running = false;
  sim.play([body]);
  sim.advance([body], 1);
  assert.deepEqual(body.pos, [0, 9, 0]);
  sim.reset([body]);
  sim.play([body]);
  sim.advance([body], 2);
  assert.deepEqual(body.pos, [0, 6, 0]);
  assert.deepEqual(body.velocity, [0, 6, 0]);
});

test("negative acceleration stops the body within the step without reversing it", () => {
  const body = {
    diameter: 2, mass: 1, pos: [0, 0, 0],
    velocity: [-6, 0, 0], acceleration: -2,
  };
  const sim = new NewtonSimulation();
  sim.play([body]);
  sim.advance([body], 2);
  assert.equal(body.pos[0], -8);
  assert.equal(body.velocity[0], -2);
  sim.advance([body], 100);
  assert.equal(body.pos[0], -9);
  assert.equal(Math.hypot(...body.velocity), 0);
});
test("mergers conserve mass and momentum, and reset restores swallowed bodies", () => {
  for (const [first, second, survivor] of [
    ["planet", "planet", "planet"],
    ["planet", "star", "star"],
    ["star", "blackhole", "blackhole"],
  ]) {
    const bodies = [first, second].map((kind, i) => ({
      id: String(i),
      kind,
      mass: (i + 1) * 1e22,
      diameter: 10,
      pos: [i * 4, 0, 0],
      velocity: [i * 3, 0, 0],
    }));
    const original = structuredClone(bodies);
    const sim = new NewtonSimulation();
    sim.play(bodies);
    sim.advance(bodies, 1);
    assert.equal(bodies.length, 1);
    assert.equal(bodies[0].kind, survivor);
    assert.equal(bodies[0].mass, 3e22);
    assert.equal(bodies[0].velocity[0], 2);
    if (survivor !== "blackhole") assert.ok(bodies[0].diameter > 10);
    sim.advance(bodies, 1);
    sim.reset(bodies);
    assert.equal(bodies.length, 2);
    for (const body of bodies) {
      const prior = original[Number(body.id)];
      for (const key of ["mass", "diameter", "pos", "velocity"])
        assert.deepEqual(body[key], prior[key]);
    }
  }
});

test("elastic contact exchanges the normal velocity and preserves tangential movement", () => {
  const a = { kind: "planet", diameter: 2, mass: 0, pos: [-1, 0, 0], velocity: [3, 2, 0], collisionMode: "bounce" };
  const b = { kind: "asteroid", diameter: 2, mass: 0, pos: [1, 0, 0], velocity: [-1, 0, 0] };
  const bodies = [a, b];
  const sim = new NewtonSimulation();
  sim.play(bodies);
  sim.advance(bodies, 1);
  assert.deepEqual(bodies, [a, b]);
  assert.deepEqual(a.velocity, [-1, 2, 0]);
  assert.deepEqual(b.velocity, [3, 0, 0]);
  assert.ok(a.pos[0] < b.pos[0]);
});

test("a swept collision cannot tunnel through another rebounding body", () => {
  const a = { diameter: 2, mass: 1, pos: [-5, 0, 0], velocity: [12, 0, 0], collisionMode: "bounce" };
  const b = { diameter: 2, mass: 1, pos: [0, 0, 0], velocity: [0, 0, 0] };
  const previous = new Map([[a, a.pos.slice()], [b, b.pos.slice()]]);
  a.pos[0] += 12;
  const sim = new NewtonSimulation();
  sim.resolveContacts([a, b], previous, 1);
  assert.equal(a.velocity[0], 0);
  assert.equal(b.velocity[0], 12);
  assert.ok(Math.abs(a.pos[0] + 2) < 1e-5);
  assert.ok(Math.abs(b.pos[0] - 9) < 1e-5);
});

test("hard contacts produce unequal Voronoi fragments and reset restores the parents", () => {
  for (const speed of [0.4, 8]) {
    const a = { kind: "planet", diameter: 12, mass: 1e18, gravityG: 1, pos: [-6, 0, 0], velocity: [speed, 0, 0], collisionMode: "hard" };
    const b = { kind: "asteroid", diameter: 12, mass: 1e18, gravityG: 1, pos: [6, 0, 0], velocity: [-speed, 0, 0] };
    const original = structuredClone([a, b]);
    const bodies = [a, b];
    const sim = new NewtonSimulation();
    sim.play(bodies);
    sim.advance(bodies, 0.001);
    const fragments = bodies.filter(body => body !== b);
    assert.ok(fragments.length >= 2 && fragments.length <= 7);
    if (speed === 8) assert.equal(fragments.length, 7);
    assert.ok(new Set(fragments.map(body => body.mass)).size > 1);
    assert.ok(Math.abs(fragments.reduce((sum, body) => sum + body.mass, 0) / a.mass - 1) < 1e-12);
    for (let axis = 0; axis < 3; axis++) {
      const momentum = bodies.reduce((sum, body) => sum + body.mass * body.velocity[axis], 0);
      assert.ok(Math.abs(momentum) / (a.mass * speed) < 1e-12);
    }
    sim.reset(bodies);
    assert.deepEqual(bodies.sort((left, right) => left.pos[0] - right.pos[0]), original);
  }
});
import { initialMotion, setInitialMotion } from "../src/simulation.js";
import { hitVelocityArrow } from "../src/instruments.js";

test("aiming a body by its handle controls direction independently of speed and position", () => {
  const body = {
    id: "p",
    kind: "planet",
    diameter: 10,
    pos: [5, 8, 1],
    mass: 1,
    showVelocity: true,
  };
  const simulation = new NewtonSimulation();
  const app = {
    bodies: [body],
    simulation,
    settings: { dimX: 1000, dimY: 1000, dimZ: 1000 },
  };
  const motion = () => initialMotion(body, simulation, app.settings);
  setInitialMotion(body, simulation, 10, [0, 60, 80]);
  assert.deepEqual(body.velocity, [0, 6, 8]);
  assert.deepEqual(
    hitVelocityArrow(app, (p) => p, 5, 50),
    { type: "body", id: "p", endpoint: "velocity" },
  );
  assert.deepEqual(motion().tip, [5, 68, 81]);
  simulation.play([body]);
  simulation.advance([body], 1);
  assert.deepEqual(body.pos, [5, 14, 9]);
  assert.deepEqual(motion().tip, [5, 74, 89]);
  setInitialMotion(body, simulation, 10, [0, -300, 0]);
  assert.deepEqual(body.velocity, [0, 6, 8]);
  simulation.reset([body]);
  assert.deepEqual(body.velocity, [0, -10, 0]);
  assert.deepEqual(body.pos, [5, 8, 1]);
});

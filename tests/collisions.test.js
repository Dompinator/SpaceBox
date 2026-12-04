import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G, AU, EARTH_MASS } from '../src/config/constants.js';
import { PHYSICS_PRESETS, GRAPHICS_PRESETS } from '../src/config/settings.js';
import { createBody, createStar } from '../src/objects/bodyFactory.js';
import { BodyStore } from '../src/objects/bodyStore.js';
import { Simulation } from '../src/physics/simulation.js';
import { CollisionSystem, setupImpact } from '../src/physics/collisions.js';
import { DebrisField } from '../src/physics/debris.js';
import { SphSystem, relax } from '../src/physics/sph/engine.js';
import { SphHost } from '../src/physics/sph/host.js';
import { buildParticles } from '../src/physics/sph/initial.js';
import { createRandom } from '../src/objects/random.js';
import { distance, length, sub, dot } from '../src/physics/vec3.js';

// The real worker code, answered synchronously on the next update.
function testPort() {
  const host = new SphHost();
  const port = {
    inbox: [],
    postMessage(m) { this.inbox.push({ ...host.handle(structuredClone(m)), generation: m.generation }); },
    deliver() { while (this.inbox.length) this.onmessage({ data: this.inbox.shift() }); },
    terminate() { this.inbox = []; },
  };
  return port;
}

function world({ templates = false } = {}) {
  const store = new BodyStore();
  const sim = new Simulation(store, PHYSICS_PRESETS.standard);
  const debris = new DebrisField();
  const ports = [];
  const collisions = new CollisionSystem(store, sim, debris, () => { ports.push(testPort()); return ports.at(-1); }, { templates });
  sim.onStep = () => collisions.detect();
  sim.onAdvance = (s) => debris.advance(s, store.bodies);
  sim.running = true;
  sim.rate = 86400;
  const frame = () => { if (!collisions.update(0.05)) sim.update(0.05); ports.forEach((p) => p.deliver()); };
  collisions.particleTarget = 500;
  return { store, sim, debris, collisions, frame };
}

const totals = (bodies, debris) => {
  const all = [...bodies, ...debris.items];
  return {
    mass: all.reduce((s, b) => s + b.mass, 0) + debris.lost,
    momentum: all.reduce((p, b) => p.map((v, k) => v + b.mass * b.velocity[k]), [0, 0, 0]),
  };
};

test('a lone planet made of particles stays in equilibrium', () => {
  const b = createBody('medium', 3);
  const particles = relax(buildParticles({ mass: b.mass, radius: b.radius, coreFraction: 0.3 }, 500, createRandom(1).next));
  const s = new SphSystem();
  s.add(particles);
  s.prepare();
  const radius = () => {
    const c = s.centreOfMass().position;
    const r = Array.from({ length: s.n }, (_, i) => Math.hypot(s.x[i] - c[0], s.y[i] - c[1], s.z[i] - c[2])).sort((p, q) => p - q);
    return r[Math.floor(s.n * 0.95)];
  };
  const r0 = radius();
  const e0 = s.energy();
  for (let t = 0; t < 2 * 3600;) t += s.step();
  assert.ok(Math.abs(radius() / r0 - 1) < 0.05, `radius changed ${radius() / r0}`);
  assert.ok(r0 > 0.6 * b.radius && r0 < 1.15 * b.radius, `radius ${r0 / b.radius}`);
  assert.ok(Math.abs((s.energy() - e0) / e0) < 0.03);
  assert.ok(length(s.centreOfMass().velocity) < 1e-3);
});

test('impact setup gives the requested speed and angle at contact', () => {
  const store = new BodyStore();
  const a = store.add(createBody('medium', 1));
  const b = store.add(createBody('small', 2));
  b.position = [1e9, 0, 0];
  setupImpact(b, a, 1.5, 45);
  const sim = new Simulation(store, PHYSICS_PRESETS.high);
  const contact = a.radius + b.radius;
  while (distance(a.position, b.position) > contact) sim.advance(1);
  const r = sub(b.position, a.position);
  const v = sub(b.velocity, a.velocity);
  const escape = Math.sqrt((2 * G * (a.mass + b.mass)) / contact);
  assert.ok(Math.abs(length(v) / escape - 1.5) < 0.01);
  const angle = (Math.acos(-dot(r, v) / (length(r) * length(v))) * 180) / Math.PI;
  assert.ok(Math.abs(angle - 45) < 1.5, `angle ${angle}`);
});

for (const [name, speed, angle] of [['slow head-on impact merges', 1, 0], ['violent impact breaks bodies apart', 3.5, 0]]) {
  test(`${name}, conserving mass and momentum`, () => {
    const { store, sim, debris, collisions, frame } = world();
    const a = store.add(createBody('medium', 3));
    const b = store.add(createBody('small', 5));
    b.position = [5e7, 0, 0];
    setupImpact(b, a, speed, angle);
    sim.refresh();
    const before = totals(store.bodies, debris);
    const scaleP = b.mass * length(sub(b.velocity, a.velocity));
    let started = false;
    for (let i = 0; i < 20000; i++) {
      frame();
      started ||= collisions.cloud !== null;
      if (started && !collisions.active) break;
    }
    assert.ok(started && !collisions.active, 'collision should start and finish');
    const after = totals(store.bodies, debris);
    assert.ok(Math.abs(after.mass / before.mass - 1) < 1e-9, `mass ${after.mass / before.mass}`);
    assert.ok(distance(after.momentum, before.momentum) / scaleP < 0.03, `momentum ${distance(after.momentum, before.momentum) / scaleP}`);
    const largest = Math.max(...store.bodies.map((x) => x.mass)) / before.mass;
    if (speed === 1) assert.ok(largest > 0.93, `largest ${largest}`);
    else assert.ok(largest < 0.85 && debris.items.length > 20, `largest ${largest}, debris ${debris.items.length}`);
    for (const body of store.bodies) {
      assert.ok(body.radius > 0 && Number.isFinite(body.temperature) && body.spinRate > 0);
      assert.ok(Math.abs(body.composition.reduce((s, [, f]) => s + f, 0) - 1) < 1e-6);
      assert.ok(body.impactHeat > 100);
    }
  });
}

test('a planet falling into the star is absorbed with momentum conserved', () => {
  const { store, sim, debris, collisions, frame } = world();
  const star = store.add(createStar());
  const planet = createBody('medium', 4);
  planet.position = [0.05 * AU, 0, 0];
  store.add(planet);
  sim.refresh();
  const mass = star.mass + planet.mass;
  for (let i = 0; i < 500 && store.bodies.length > 1; i++) frame();
  assert.equal(store.bodies.length, 1);
  assert.ok(!collisions.active);
  assert.ok(Math.abs(star.mass / mass - 1) < 1e-12);
  assert.ok(length(totals(store.bodies, debris).momentum) / (planet.mass * 1000) < 1e-3);
});

test('a tiny impactor is absorbed without particles', () => {
  const { store, collisions } = world();
  const big = store.add(createBody('gas', 2));
  const small = createBody('small', 3);
  small.mass = 0.05 * EARTH_MASS;
  big.mass = 900 * EARTH_MASS;
  small.position = [big.radius, 0, 0];
  store.add(small);
  collisions.detect();
  assert.deepEqual(store.bodies, [big]);
  assert.ok(Math.abs(big.mass / (900.05 * EARTH_MASS) - 1) < 1e-9);
});

test('debris moves under gravity and joins the body it hits', () => {
  const debris = new DebrisField();
  const planet = createBody('medium', 1);
  debris.add([{ mass: 1e20, material: 0, position: [3 * planet.radius, 0, 0], velocity: [0, 0, 0] }]);
  const mass = planet.mass;
  for (let i = 0; i < 100 && debris.items.length; i++) debris.advance(600, [planet]);
  assert.equal(debris.items.length, 0);
  assert.ok(Math.abs(planet.mass - mass - 1e20) < 1e13);
});

for (const key of ['potato', 'low', 'medium']) {
  test(`${key} graphics makes a collision of that many particles`, () => {
    const { store, sim, collisions, frame } = world();
    collisions.particleTarget = GRAPHICS_PRESETS[key].particles;
    const a = store.add(createBody('medium', 3));
    const b = store.add(createBody('medium', 6));
    b.position = [5e7, 0, 0];
    setupImpact(b, a, 1.2, 20);
    sim.refresh();
    for (let i = 0; i < 2000 && !collisions.cloud; i++) frame();
    const target = GRAPHICS_PRESETS[key].particles;
    // The heavier planet gets the full count; the lighter one proportionally fewer.
    assert.ok(collisions.snapshot.count >= target - 2 && collisions.snapshot.count <= 2 * target);
  });
}

test('planets with ready-made particles start a collision without building them', () => {
  const { store, sim, collisions, frame } = world({ templates: true });
  collisions.particleTarget = 600;
  const a = store.add(createBody('medium', 3));
  const small = createBody('small', 5);
  small.position = [5e8, 0, 0];
  const b = store.add(small);
  assert.equal(a.template, undefined);
  for (let i = 0; i < 6; i++) frame();
  assert.equal(a.template?.count, 600);
  assert.equal(b.template?.count, 600);
  b.position = [5e7, 0, 0];
  setupImpact(b, a, 1.2, 20);
  sim.refresh();
  let added;
  const original = collisions.onAppear;
  collisions.onAppear = (data, originals) => { added = data; original?.(data, originals); };
  for (let i = 0; i < 4000 && !collisions.cloud; i++) frame();
  assert.ok(collisions.cloud);
  assert.ok(added.length === 2);
  assert.equal(a.template, null);
});

test('still bodies attract each other once physics runs', () => {
  const { store, sim } = world();
  const a = createBody('medium', 3);
  const b = createBody('medium', 4);
  a.position = [0, 0, 0];
  b.position = [3e8, 0, 0];
  store.add(a);
  store.add(b);
  sim.refresh();
  assert.equal(a.fixed || b.fixed, false);
  const gap = () => distance(a.position, b.position);
  const before = gap();
  sim.running = true;
  sim.advance(5 * 86400);
  assert.ok(gap() < before && length(a.velocity) > 0 && length(b.velocity) > 0);
});

test('tree gravity agrees with direct summation', () => {
  const s = new SphSystem();
  const b = createBody('medium', 3);
  s.add(buildParticles({ mass: b.mass, radius: b.radius, coreFraction: 0.3 }, 3000, createRandom(1).next));
  s.ax.fill(0); s.ay.fill(0); s.az.fill(0);
  s.directGravity();
  const direct = [Float64Array.from(s.ax), Float64Array.from(s.ay), Float64Array.from(s.az)];
  s.ax.fill(0); s.ay.fill(0); s.az.fill(0);
  s.treeGravity();
  let worst = 0;
  let mean = 0;
  for (let i = 0; i < s.n; i++) {
    mean += Math.hypot(direct[0][i], direct[1][i], direct[2][i]) / s.n;
    worst = Math.max(worst, Math.hypot(s.ax[i] - direct[0][i], s.ay[i] - direct[1][i], s.az[i] - direct[2][i]));
  }
  assert.ok(worst / mean < 0.03, `worst error ${worst / mean}`);
});

test('a debris ring around a planet clumps into a moon and conserves mass', () => {
  const store = new BodyStore();
  const earth = createBody('medium', 3);
  earth.mass = EARTH_MASS; earth.radius = 6.4e6;
  store.add(earth);
  const sim = new Simulation(store, PHYSICS_PRESETS.standard);
  const debris = new DebrisField();
  sim.debris = debris;
  const moons = [];
  debris.onPromote = (p) => moons.push(p);
  const r = 6 * earth.radius, v = Math.sqrt((G * EARTH_MASS) / r);
  const pieces = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 2 * Math.PI + 0.05 * Math.sin(7 * i);
    const rr = r * (1 + 0.03 * Math.sin(5 * i));
    pieces.push({ mass: 1.2e21, material: 0, position: [rr * Math.cos(a), rr * Math.sin(a), 0], velocity: [-v * Math.sin(a), v * Math.cos(a), 0] });
  }
  debris.add(pieces);
  const before = 24 * 1.2e21 + EARTH_MASS;
  sim.running = true;
  for (let d = 0; d < 400; d++) sim.advance(86400);
  const after = earth.mass + debris.mass + moons.reduce((s, m) => s + m.mass, 0) + debris.lost;
  assert.ok(Math.abs(after - before) / before < 1e-9);
  assert.ok(debris.merged > 0, 'pieces never merged');
});

test('world time keeps its normal speed while a collision is computed', () => {
  const { store, sim, collisions, frame } = world();
  const a = store.add(createBody('medium', 1));
  const b = store.add(createBody('small', 2));
  a.position = [0, 0, 0]; a.velocity = [0, 0, 0];
  b.position = [1e9, 0, 0];
  setupImpact(b, a, 1.2, 20);
  sim.rate = 60;
  let cloudFrames = 0;
  for (let i = 0; i < 4000 && !(cloudFrames > 20); i++) {
    const before = sim.time;
    frame();
    if (collisions.cloud) {
      cloudFrames++;
      assert.ok(Math.abs(sim.time - before - 0.05 * sim.rate) < 1e-6 * sim.rate, 'time did not advance at the chosen rate');
    }
  }
  assert.ok(cloudFrames > 20, 'no collision started');
});

test('every named preset can be created', async () => {
  const { CREATORS } = await import('../src/objects/bodyFactory.js');
  for (const kind of Object.keys(CREATORS)) {
    const body = createBody(kind, 5);
    assert.ok(body.name && body.mass > 0 && body.radius > 0 && body.spinRate > 0, kind);
  }
  assert.equal(createBody('star-sirius', 1).name, 'Sirius');
  assert.ok(createBody('star-betelgeuse', 1).luminosity > 2e31 && createBody('star-betelgeuse', 1).luminosity < 6e31);
});

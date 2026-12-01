import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G, AU, YEAR, EARTH_MASS, EARTH_RADIUS, JUPITER_MASS } from '../src/config/constants.js';
import { PHYSICS_PRESETS } from '../src/config/settings.js';
import { createBody, createStar, CREATORS } from '../src/objects/bodyFactory.js';
import { BodyStore } from '../src/objects/bodyStore.js';
import { Simulation } from '../src/physics/simulation.js';
import { orbitalVelocity, orbitalElements, findPrimaries } from '../src/physics/orbits.js';
import { distance, length, sub } from '../src/physics/vec3.js';

function system() {
  const store = new BodyStore();
  const star = store.add(createStar());
  return { store, star };
}

function place(store, primary, body, r, options = {}) {
  body.position = [primary.position[0] + r, primary.position[1], primary.position[2]];
  body.velocity = orbitalVelocity({ primary, position: body.position, mass: body.mass, ...options });
  return store.add(body);
}

function run(sim, seconds, each) {
  sim.running = true;
  let left = seconds;
  while (left > 1e-3) {
    const done = sim.advance(Math.min(left, seconds / 2000));
    assert.ok(done > 0, 'simulation stalled');
    left -= done;
    each?.();
  }
}

test('random bodies are physically consistent', () => {
  const limits = {
    small: { mass: [0.05, 0.5], density: [3000, 7000] },
    medium: { mass: [0.7, 1.6], density: [4000, 7000] },
    gas: { mass: [55, 950], density: [350, 4500] },
  };
  for (const kind of Object.keys(CREATORS)) {
    for (let seed = 1; seed <= 500; seed++) {
      const b = createBody(kind, seed);
      const m = b.mass / EARTH_MASS;
      const density = b.mass / ((4 / 3) * Math.PI * b.radius ** 3);
      assert.ok(m >= limits[kind].mass[0] && m <= limits[kind].mass[1], `${kind} mass ${m}`);
      assert.ok(density >= limits[kind].density[0] && density <= limits[kind].density[1], `${kind} density ${density} at ${m}`);
      assert.ok(Math.abs(b.composition.reduce((s, [, f]) => s + f, 0) - 1) < 1e-9);
      assert.ok(b.composition.every(([, f]) => f > 0));
    }
  }
});

test('same seed gives the same body', () => {
  const a = createBody('gas', 42);
  const b = createBody('gas', 42);
  assert.deepEqual({ ...a, id: 0 }, { ...b, id: 0 });
});

test('circular orbit stays circular and returns after one period', () => {
  const { store, star } = system();
  const planet = place(store, star, createBody('medium', 3), AU);
  const sim = new Simulation(store, PHYSICS_PRESETS.standard);
  const start = sub(planet.position, star.position);
  const period = 2 * Math.PI * Math.sqrt(AU ** 3 / (G * (star.mass + planet.mass)));
  run(sim, period, () => assert.ok(Math.abs(distance(planet.position, star.position) / AU - 1) < 1e-3));
  assert.ok(distance(sub(planet.position, star.position), start) / AU < 5e-3);
  assert.ok(Math.abs(period / YEAR - 1) < 0.01);
});

for (const apsis of ['periapsis', 'apoapsis']) {
  test(`elliptical orbit placed at ${apsis} reaches the expected other apsis`, () => {
    const { store, star } = system();
    const e = 0.5;
    const planet = place(store, star, createBody('small', 5), AU, { eccentricity: e, apsis });
    const sim = new Simulation(store, PHYSICS_PRESETS.standard);
    const el = orbitalElements(planet, star);
    assert.ok(Math.abs(el.eccentricity - e) < 1e-9);
    let min = Infinity;
    let max = 0;
    run(sim, el.period, () => {
      const d = distance(planet.position, star.position);
      min = Math.min(min, d);
      max = Math.max(max, d);
    });
    const other = apsis === 'periapsis' ? (1 + e) / (1 - e) : (1 - e) / (1 + e);
    const reached = apsis === 'periapsis' ? max : min;
    assert.ok(Math.abs(reached / AU / other - 1) < 2e-3, `${reached / AU} vs ${other}`);
  });
}

test('orbit accounts for a moving primary: moon follows its planet around the star', () => {
  const { store, star } = system();
  const giant = createBody('gas', 9);
  giant.mass = JUPITER_MASS;
  place(store, star, giant, 5.2 * AU);
  const moon = createBody('small', 11);
  place(store, giant, moon, 1e9);
  assert.equal(findPrimaries(store.bodies).get(moon), giant);
  const sim = new Simulation(store, PHYSICS_PRESETS.standard);
  run(sim, 120 * 86400, () => {
    const d = distance(moon.position, giant.position);
    assert.ok(d > 0.95e9 && d < 1.05e9, `moon distance ${d}`);
  });
});

test('momentum and energy are conserved for free bodies', () => {
  const { store, star } = system();
  place(store, star, createBody('gas', 2), AU);
  place(store, star, createBody('medium', 4), 2.5 * AU, { eccentricity: 0.2 });
  const sim = new Simulation(store, PHYSICS_PRESETS.standard);
  const momentum = () => store.bodies.reduce((p, b) => p.map((v, k) => v + b.mass * b.velocity[k]), [0, 0, 0]);
  const energy = () => store.bodies.reduce((sum, a, i) => {
    let u = 0.5 * a.mass * length(a.velocity) ** 2;
    for (const b of store.bodies.slice(i + 1)) u -= (G * a.mass * b.mass) / distance(a.position, b.position);
    return sum + u;
  }, 0);
  const p0 = momentum();
  const e0 = energy();
  run(sim, 3 * YEAR);
  assert.ok(distance(momentum(), p0) / length(p0) < 1e-8);
  assert.ok(Math.abs(energy() / e0 - 1) < 1e-4);
});

test('held bodies stay exactly in place, then fall once released', () => {
  const { store, star } = system();
  const body = createBody('medium', 8);
  body.position = [AU, 0, 0];
  body.fixed = true;
  star.fixed = true;
  store.add(body);
  const sim = new Simulation(store, PHYSICS_PRESETS.standard);
  run(sim, 30 * 86400);
  assert.deepEqual(body.position, [AU, 0, 0]);
  assert.deepEqual(body.velocity, [0, 0, 0]);
  body.fixed = false;
  run(sim, 5 * 86400);
  assert.ok(body.position[0] < AU && body.velocity[0] < 0);
});

test('contact pauses the simulation once', () => {
  const store = new BodyStore();
  const a = createBody('medium', 1);
  const b = createBody('medium', 2);
  b.position = [5 * EARTH_RADIUS, 0, 0];
  store.add(a);
  store.add(b);
  const sim = new Simulation(store, PHYSICS_PRESETS.standard);
  let contacts = 0;
  sim.onContact = () => contacts++;
  sim.running = true;
  for (let i = 0; i < 10000 && sim.running; i++) sim.advance(60);
  assert.equal(contacts, 1);
  assert.ok(distance(a.position, b.position) < a.radius + b.radius);
});

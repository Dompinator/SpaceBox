// Decides what happens when bodies meet, and runs particle collisions.
//
// - Two planets of comparable size: both become SPH particles (computed in a Web
//   Worker). While this runs, the whole simulation advances at the pace the
//   particles can be computed. Afterwards the bound pieces become new bodies.
// - Anything hitting a star, or an impactor too small to resolve: it is absorbed,
//   conserving mass and momentum.

import { G, EARTH_MASS } from '../config/constants.js';
import { createRemnants } from '../objects/remnants.js';
import { updateTemperatures } from './thermal.js';
import { add, sub, scale, dot, cross, length, normalize, distance } from './vec3.js';

const TRIGGER = 1.25;            // particle mode starts at this many summed radii
const MIN_MASS_RATIO = 1 / 40;
const MIN_PARTICLE_MASS_BODY = 0.01 * EARTH_MASS;
const MIN_DURATION = 10 * 3600;
const CHUNK = 300;               // longest simulated time per worker request, s
const DEFAULT_PARTICLES = 1200;

const pairKey = (a, b) => (a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`);

function resolvable(a, b) {
  const [light, heavy] = a.mass < b.mass ? [a, b] : [b, a];
  return a.type !== 'star' && b.type !== 'star'
    && light.mass >= MIN_PARTICLE_MASS_BODY && light.mass / heavy.mass >= MIN_MASS_RATIO;
}

function particleSpec(b) {
  const iron = b.composition.find(([n]) => n === 'Iron-nickel core')?.[1] ?? 0;
  return {
    id: b.id,
    seed: b.seed,
    mass: b.mass,
    radius: b.radius,
    gas: b.type === 'gas',
    coreFraction: iron,
    position: [...b.position],
    velocity: b.fixed ? [0, 0, 0] : [...b.velocity],
    spin: scale(b.spinAxis ?? [-Math.sin(b.axialTilt), Math.cos(b.axialTilt), 0], b.spinRate),
  };
}

/**
 * Put `body` on a collision course with `target`. `speed` is the impact speed in
 * mutual escape velocities (at least 1) and `angle` the impact angle in degrees
 * (0 is head-on). Both refer to the moment of contact in the two-body problem.
 */
export function setupImpact(body, target, speed, angle) {
  const contact = body.radius + target.radius;
  const start = 2 * contact;
  const mu = G * (body.mass + target.mass);
  const escape = Math.sqrt((2 * mu) / contact);
  const impact = Math.max(1, speed) * escape;
  const now = Math.sqrt(impact ** 2 - escape ** 2 + (2 * mu) / start);
  const tangential = (impact * contact * Math.sin((angle * Math.PI) / 180)) / start;
  const radial = Math.sqrt(Math.max(0, now ** 2 - tangential ** 2));
  const offset = sub(body.position, target.position);
  const out = normalize([offset[0], 0, offset[2]]);
  const direction = length(out) > 0 ? out : [1, 0, 0];
  const side = normalize(cross([0, 1, 0], direction));
  body.fixed = false;
  body.position = add(target.position, scale(direction, start));
  body.velocity = add(target.velocity, add(scale(direction, -radial), scale(side, tangential)));
}

export class CollisionSystem {
  /** `createPort` returns an object with postMessage, onmessage and terminate. */
  constructor(store, simulation, debris, createPort, { templates = false } = {}) {
    Object.assign(this, { store, simulation, debris, createPort, templates });
    this.templatePort = null;
    this.templateQueue = [];
    this.templateBusy = null;
    if (templates) {
      store.subscribe((event, body) => { if (event === 'add') this.prepare(body); });
      store.bodies.forEach((b) => this.prepare(b));
    }
    this.onStart = null;      // (cloud)
    this.onAppear = null;     // (added, originals) before the bodies are removed
    this.onFinish = null;     // (remnants, cloud)
    this.onMessage = null;    // (text) for the user
    this.particleTarget = DEFAULT_PARTICLES;   // used by the next collision
    this.generation = 0;
    this.port = null;
    this.reset();
  }

  reset() {
    this.generation++;
    this.port?.terminate();
    this.port = null;
    this.templatePort?.terminate();
    this.templatePort = null;
    this.templateQueue = [];
    this.templateBusy = null;
    this.cloud = null;        // stands in for the particles in gravity and camera
    this.snapshot = null;
    this.originals = new Map();
    this.queue = new Set();   // bodies waiting to become particles
    this.cooldown = new Set();
    this.busy = false;
    this.driving = false;
    this.wanted = 0;
    this.elapsed = 0;
    this.nextCheck = MIN_DURATION;
    this.finishRequested = false;
    this.simulation.attractors = [];
  }

  // Every planet keeps a relaxed set of particles ready, built in the background,
  // so that an impact can start at once instead of after a wait.
  prepare(body) {
    if (!this.templates || body.type === 'star' || body.mass < MIN_PARTICLE_MASS_BODY) return;
    if (body.template?.count === this.particleTarget) return;
    if (this.templateQueue.includes(body) || this.templateBusy === body) return;
    this.templateQueue.push(body);
    this.nextTemplate();
  }

  nextTemplate() {
    if (this.templateBusy || this.templateQueue.length === 0) return;
    const body = this.templateQueue.shift();
    if (!this.store.bodies.includes(body)) return this.nextTemplate();
    this.templatePort ??= Object.assign(this.createPort(), { onmessage: ({ data }) => this.templateReady(data) });
    this.templateBusy = body;
    this.templateId = (this.templateId ?? 0) + 1;
    this.templatePort.postMessage({ type: 'template', id: this.templateId, spec: particleSpec(body), count: this.particleTarget, generation: this.generation });
  }

  templateReady(data) {
    const body = this.templateBusy;
    if (data.generation !== this.generation || !body) return;
    this.templateBusy = null;
    if (data.type === 'template' && data.id === this.templateId && data.count === this.particleTarget) {
      body.template = { count: data.count, mass: data.mass, radius: data.radius, particles: data.particles };
    }
    this.nextTemplate();
  }

  /** Changing the quality level changes the particle count, so templates are rebuilt. */
  setParticleTarget(count) {
    if (count === this.particleTarget) return;
    this.particleTarget = count;
    this.templateQueue.length = 0;
    this.templateId = (this.templateId ?? 0) + 1;
    for (const body of this.store.bodies) { body.template = null; this.prepare(body); }
  }

  get active() { return this.cloud !== null || this.queue.size > 0 || this.busy; }

  /** Check every pair. Returns true if time should stop so a collision can start. */
  detect() {
    const bodies = this.store.bodies;
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j];
        if ((a.fixed && b.fixed) || this.queue.has(a) || this.queue.has(b)) continue;
        const d = distance(a.position, b.position);
        const contact = a.radius + b.radius;
        const key = pairKey(a, b);
        if (d > 1.5 * contact) { this.cooldown.delete(key); continue; }
        if (resolvable(a, b)) {
          if (d > TRIGGER * contact) continue;
          const approaching = dot(sub(a.position, b.position), sub(a.velocity, b.velocity)) < 0;
          // Fresh fragments sitting close together are left alone unless they hit.
          if (d > contact && (!approaching || this.cooldown.has(key))) continue;
          this.queue.add(a).add(b);
          return !this.driving;
        }
        if (d < contact) {
          this.absorb(a.mass >= b.mass ? a : b, a.mass >= b.mass ? b : a);
          return false;
        }
      }
    }
    return this.detectCloudContact();
  }

  /** A solid body reaching the particle cloud joins it (stars absorb instead). */
  detectCloudContact() {
    const s = this.snapshot;
    if (!s) return false;
    for (const body of this.store.bodies) {
      if (body.type === 'star' || this.queue.has(body)) continue;
      const rel = sub(body.position, this.cloud.position);
      if (length(rel) > this.reach + 1.25 * body.radius) continue;
      for (let i = 0; i < s.count; i++) {
        if (Math.hypot(s.positions[3 * i] - rel[0], s.positions[3 * i + 1] - rel[1], s.positions[3 * i + 2] - rel[2]) < 1.1 * body.radius) {
          this.queue.add(body);
          return false;
        }
      }
    }
    return false;
  }

  absorb(big, small) {
    const total = big.mass + small.mass;
    const relative = sub(small.velocity, big.velocity);
    const reduced = (big.mass * small.mass) / total;
    if (big.type !== 'star') {
      // Impact energy that cannot go into motion becomes heat (rock: 1000 J/kg/K).
      const heat = (0.5 * reduced * dot(relative, relative)) / (total * 1000);
      big.impactHeat = Math.min(2000, big.impactHeat + heat);
    }
    if (!big.fixed) {
      big.position = scale(add(scale(big.position, big.mass), scale(small.position, small.mass)), 1 / total);
      big.velocity = scale(add(scale(big.velocity, big.mass), scale(small.velocity, small.mass)), 1 / total);
    }
    // A star keeps its density; a planet gains the impactor's volume.
    big.radius = big.type === 'star' ? big.radius * Math.cbrt(total / big.mass) : Math.cbrt(big.radius ** 3 + small.radius ** 3);
    big.mass = total;
    this.store.remove(small);
    this.simulation.refresh();
    this.onMessage?.(`${small.name} hit ${big.name} and was absorbed.`);
  }

  /** Call once per frame. Returns true while collisions control simulated time. */
  update(realSeconds) {
    if (!this.active) return false;
    const sim = this.simulation;
    sim.limited = false;
    if (!sim.running) { sim.achievedRate = 0; this.wanted = 0; return true; }
    this.clock = (this.clock ?? 0) + realSeconds;
    if (this.busy) { this.wanted = Math.min(CHUNK, this.wanted + realSeconds * sim.rate); return true; }
    if (this.queue.size > 0) this.sendBodies();
    else if (this.finishRequested) this.send({ type: 'finish' });
    else {
      this.wanted = Math.min(CHUNK, this.wanted + realSeconds * sim.rate);
      if (this.wanted < Math.min(5, sim.rate)) return true;
      const externals = this.store.bodies.map((b) => ({
        id: b.id, mass: b.mass, radius: b.radius, absorbs: b.type === 'star',
        position: [...b.position], velocity: b.fixed ? [0, 0, 0] : [...b.velocity],
      }));
      this.send({ type: 'step', courant: sim.preset.courant, seconds: this.wanted, budget: 60, externals, checkSettled: this.elapsed >= this.nextCheck });
      this.wanted = 0;
    }
    return true;
  }

  finishNow() {
    if (this.cloud) {
      this.finishRequested = true;
      this.simulation.running = true;
    }
  }

  send(message) {
    if (!this.port) {
      this.port = this.createPort();
      this.port.onmessage = ({ data }) => this.receive(data);
    }
    this.busy = true;
    this.port.postMessage({ ...message, generation: this.generation });
  }

  sendBodies() {
    // A queued body may have been deleted or absorbed in the meantime.
    const bodies = [...this.queue].filter((b) => this.store.bodies.includes(b));
    this.sending = bodies;
    this.queue.clear();
    if (bodies.length === 0) return;
    if (bodies.some((b) => b.template?.count !== this.particleTarget)) this.onMessage?.('Preparing collision particles…');
    const { courant } = this.simulation.preset;
    this.send({ type: 'add', bodies: bodies.map((b) => ({ ...particleSpec(b), template: b.template })), target: this.particleTarget, courant });
  }

  receive(data) {
    if (data.generation !== this.generation) return;
    this.busy = false;
    if (data.type === 'added') this.added(data);
    else if (data.type === 'stepped') this.stepped(data);
    else if (data.type === 'finished') this.finished(data);
    else if (data.type === 'error') {
      console.error(data.message);
      this.onMessage?.('The collision calculation failed and was stopped.');
      this.simulation.running = false;
      this.reset();
    }
  }

  setSnapshot(data) {
    this.snapshot = data;
    let reach = 0;
    for (let i = 0; i < data.count; i++) reach = Math.max(reach, Math.hypot(data.positions[3 * i], data.positions[3 * i + 1], data.positions[3 * i + 2]));
    this.reach = reach;
    Object.assign(this.cloud, {
      mass: data.centre.mass,
      position: [...data.centre.position],
      velocity: [...data.centre.velocity],
      radius: Math.max(data.extent, 1e5),
    });
  }

  added(data) {
    const first = this.cloud === null;
    this.cloud ??= { id: 'cloud', name: 'Collision', type: 'cloud', position: [0, 0, 0], radius: 1, mass: 0, velocity: [0, 0, 0] };
    const bodies = this.sending;
    for (const b of bodies) this.originals.set(b.id, b);
    this.setSnapshot(data);
    this.onAppear?.(data.added, this.originals);
    if (first) this.onStart?.(this.cloud, bodies);
    for (const b of bodies) this.store.remove(b);
    this.simulation.attractors = [this.cloud];
    this.simulation.refresh();
    this.nextCheck = this.elapsed + this.minimumDuration();
    this.deadline = this.elapsed + 3 * this.minimumDuration();
    for (const b of bodies) b.template = null;
    this.onMessage?.(`${bodies.map((b) => b.name).join(' and ')} became ${data.count} particles.`);
  }

  // At least 25 free-fall times of the largest body involved.
  minimumDuration() {
    const times = [...this.originals.values()].map((b) => 25 * Math.sqrt(b.radius ** 3 / (G * b.mass)));
    return Math.max(MIN_DURATION, ...times);
  }

  stepped(data) {
    this.setSnapshot(data);
    for (const hit of data.absorbed) {
      const body = this.store.bodies.find((b) => b.id === hit.target);
      if (!body) continue;
      const total = body.mass + hit.mass;
      if (!body.fixed) body.velocity = body.velocity.map((v, k) => (v * body.mass + hit.momentum[k]) / total);
      body.mass = total;
    }
    this.elapsed += data.advanced;
    // Bring the solid bodies up to the same moment.
    this.driving = true;
    this.simulation.advance(data.advanced);
    this.driving = false;
    const now = this.clock ?? 0;
    const span = now - (this.lastClock ?? 0);
    if (span > 0) this.simulation.achievedRate = data.advanced / span;
    this.simulation.limited = true;
    this.lastClock = now;
    if (data.count === 0 || data.settled === true || this.elapsed >= this.deadline) this.finishRequested = true;
    else if (data.settled === false) this.nextCheck = this.elapsed + 3600;
  }

  finished(data) {
    const remnants = data.clumps.length ? createRemnants(data.clumps, this.originals) : [];
    const cloud = this.cloud;
    this.cloud = null;
    this.snapshot = null;
    this.simulation.attractors = [];
    this.finishRequested = false;
    this.elapsed = 0;
    this.originals = new Map();
    this.debris.add(data.debris);
    // Temperatures must be known before the new surfaces are painted.
    updateTemperatures([...this.store.bodies, ...remnants]);
    for (const body of remnants) {
      for (const other of this.store.bodies) this.cooldown.add(pairKey(body, other));
      this.store.add(body);
    }
    this.simulation.refresh();
    this.onFinish?.(remnants, cloud);
    const pieces = remnants.length === 1 ? '1 body' : `${remnants.length} bodies`;
    this.onMessage?.(`Collision over: ${pieces} and ${data.debris.length} debris pieces remain.`);
  }
}

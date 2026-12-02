// Message handler around the particle system. The Web Worker is a thin shell
// over this class, so tests can run exactly the same code in Node.

import { SphSystem, relax } from './engine.js';
import { buildParticles } from './initial.js';
import { findClumps } from './clumps.js';
import { MATERIALS } from './eos.js';
import { createRandom } from '../../objects/random.js';

/** Rotate a particle's offset by a quaternion [x, y, z, w]. */
function rotate([qx, qy, qz, qw], { x, y, z }) {
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return {
    x: x + qw * tx + (qy * tz - qz * ty),
    y: y + qw * ty + (qz * tx - qx * tz),
    z: z + qw * tz + (qx * ty - qy * tx),
  };
}

export class SphHost {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.clear();
  }

  clear() {
    this.system = new SphSystem();
    this.nextId = 0;
    this.particleMass = 0;
  }

  handle(message) {
    if (message.type === 'add') return this.add(message);
    if (message.type === 'step') return this.step(message);
    if (message.type === 'template') return this.template(message);
    if (message.type === 'finish') return this.finish();
    if (message.type === 'clear') { this.clear(); return { type: 'cleared' }; }
    throw new Error(`unknown message ${message.type}`);
  }

  /** Build and relax a body's particles ahead of time (no state is kept here). */
  template({ id, spec, count }) {
    return { type: 'template', id, count, mass: spec.mass, radius: spec.radius, particles: this.build(spec, count) };
  }

  build(spec, count) {
    // Large sets settle in fewer, and each step costs far more.
    return relax(buildParticles(spec, count, createRandom(spec.seed).next), count > 2000 ? 70 : 120);
  }

  /** Insert bodies, using ready-made particles where they are still valid. */
  add({ bodies, target, courant }) {
    if (courant) this.system.courant = courant;
    // The heaviest body gets `target` particles; lighter ones get proportionally fewer.
    this.particleMass ||= Math.max(...bodies.map((b) => b.mass)) / target;
    const added = [];
    let fromTemplate = 0;
    for (const spec of bodies) {
      const count = Math.round(Math.min(target, Math.max(80, spec.mass / this.particleMass)));
      const t = spec.template;
      let particles;
      if (t && t.count === count && Math.abs(t.mass / spec.mass - 1) < 0.01 && Math.abs(t.radius / spec.radius - 1) < 0.01) {
        const k = spec.mass / t.mass;
        particles = t.particles.map((p) => ({ ...p, mass: p.mass * k }));
        fromTemplate++;
      } else particles = this.build(spec, count);
      if (spec.orientation) particles = particles.map((p) => ({ ...p, ...rotate(spec.orientation, p) }));
      this.system.add(particles, { position: spec.position, velocity: spec.velocity, spin: spec.spin, source: spec.id, ids: this.nextId });
      // Appearance data for the renderer, in particle-id order.
      added.push({ source: spec.id, first: this.nextId, directions: particles.map((p) => [p.x, p.y, p.z, p.depth, p.material]) });
      this.nextId += count;
    }
    return { type: 'added', added, fromTemplate, ...this.snapshot() };
  }

  /** Advance up to `seconds`, stopping early after `budget` ms of wall time. */
  step({ seconds, budget, externals, checkSettled, courant }) {
    const s = this.system;
    if (courant) s.courant = courant;
    s.externals = externals;
    const start = this.now();
    let done = 0;
    while (done < seconds * 0.999999 && s.n > 0) {
      done += s.step(seconds - done);
      if (this.now() - start > budget) break;
    }
    if (s.n === 0) done = seconds;
    const absorbed = s.absorbed;
    s.absorbed = [];
    return { type: 'stepped', advanced: done, absorbed, settled: checkSettled ? this.settled() : undefined, ...this.snapshot() };
  }

  snapshot() {
    const s = this.system;
    const centre = s.centreOfMass();
    const positions = new Float32Array(s.n * 3);
    const heat = new Float32Array(s.n);
    const ids = s.id.slice(0, s.n);
    const spacing = new Float32Array(s.n);
    const radii = [];
    for (let i = 0; i < s.n; i++) {
      positions[3 * i] = s.x[i] - centre.position[0];
      positions[3 * i + 1] = s.y[i] - centre.position[1];
      positions[3 * i + 2] = s.z[i] - centre.position[2];
      heat[i] = Math.max(0, s.u[i] - s.uStart[i]) / MATERIALS[s.material[i]].heatCapacity;
      // Size used for drawing: thinly spread particles are not drawn inflated.
      spacing[i] = Math.min(s.h[i], s.h0[i]) / 1.3;
      radii.push(Math.hypot(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]));
    }
    radii.sort((a, b) => a - b);
    return { count: s.n, centre, positions, heat, ids, spacing, extent: radii[Math.floor(radii.length * 0.8)] ?? 0 };
  }

  /** True when no two large pieces are still on top of each other. */
  settled() {
    const { clumps } = findClumps(this.system);
    const total = clumps.reduce((s, c) => s + c.mass, 0);
    const big = clumps.filter((c) => c.mass > 0.05 * total);
    // Radius at a typical rocky or gaseous mean density.
    const size = (c) => Math.cbrt((3 * c.mass) / (4 * Math.PI * (c.materials[2] > c.mass / 2 ? 1000 : 4500)));
    return big.every((a, i) => big.slice(i + 1).every((b) => Math.hypot(...a.position.map((v, k) => v - b.position[k])) > 2 * (size(a) + size(b))));
  }

  /** Reduce the particles to bound pieces plus loose debris, then start over. */
  finish() {
    const result = findClumps(this.system);
    this.clear();
    return { type: 'finished', ...result };
  }
}

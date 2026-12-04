// Loose fragments left by collisions. Each is a real mass that moves under the
// gravity of the bodies and of every other piece (a small N-body disk), and
// joins any body it hits. Pieces that touch outside a body's Roche limit stick
// together, so a disk of debris can build a moon. Pieces that grow beyond
// MOON_MASS are handed to `onPromote`, which turns them into ordinary bodies.
//
// Merging uses inflated radii (as in Kokubo & Ida's planet-formation models):
// real pieces are tiny compared to the spacing in the disk, and the sampled
// disk holds far fewer pieces than a real one, so each stands in for many.

import { G, AU, EARTH_MASS } from '../config/constants.js';

const MAX_DEBRIS = 20000;
const MAX_MUTUAL = 1500;        // above this, pieces feel bodies but not each other
const DENSITY = 3000;           // kg/m^3, for piece size
const INFLATION = 4;            // collision radius = INFLATION x solid radius
const MIN_STEP = 20;            // s
const MOON_MASS = 0.002 * EARTH_MASS;

const solidRadius = (m) => Math.cbrt((3 * m) / (4 * Math.PI * DENSITY));

export class DebrisField {
  constructor() {
    this.items = [];
    this.accreted = 0;
    this.merged = 0;
    this.lost = 0;       // mass that escaped or exceeded the limit, kg
    this.onPromote = null; // (piece) => void, called for pieces that became moon-sized
  }

  get mass() { return this.items.reduce((s, d) => s + d.mass, 0); }

  add(pieces) {
    for (const p of pieces) {
      this.items.push({ mass: p.mass, material: p.material, position: [...p.position], velocity: [...p.velocity] });
    }
    while (this.items.length > MAX_DEBRIS) this.lost += this.items.shift().mass;
  }

  clear() {
    this.items.length = 0;
    this.accreted = 0;
    this.merged = 0;
    this.lost = 0;
  }

  /** Longest step that keeps every piece's orbit resolved. */
  timeStep(bodies) {
    let dt = Infinity;
    for (const d of this.items) {
      for (const b of bodies) {
        const r = Math.max(Math.hypot(d.position[0] - b.position[0], d.position[1] - b.position[1], d.position[2] - b.position[2]), 1.5 * b.radius);
        dt = Math.min(dt, 0.04 * Math.sqrt((r * r * r) / (G * b.mass)));
      }
    }
    return Math.max(dt, MIN_STEP);
  }

  /** Advance every piece by `dt`. Bodies are at their positions at the end of the step. */
  step(dt, bodies) {
    const items = this.items;
    const n = items.length;
    if (n === 0 || dt <= 0) return;
    const acc = new Float64Array(3 * n);
    const reaction = bodies.map(() => [0, 0, 0]);

    for (let i = 0; i < n; i++) {
      const d = items[i];
      for (let j = 0; j < bodies.length; j++) {
        const b = bodies[j];
        const dx = b.position[0] - d.position[0], dy = b.position[1] - d.position[1], dz = b.position[2] - d.position[2];
        const r2 = dx * dx + dy * dy + dz * dz;
        const k = G / (r2 * Math.sqrt(r2));
        acc[3 * i] += k * b.mass * dx; acc[3 * i + 1] += k * b.mass * dy; acc[3 * i + 2] += k * b.mass * dz;
        const kd = k * d.mass;
        reaction[j][0] -= kd * dx; reaction[j][1] -= kd * dy; reaction[j][2] -= kd * dz;
      }
    }
    if (n <= MAX_MUTUAL) {
      for (let i = 0; i < n; i++) {
        const a = items[i];
        for (let j = i + 1; j < n; j++) {
          const b = items[j];
          const dx = b.position[0] - a.position[0], dy = b.position[1] - a.position[1], dz = b.position[2] - a.position[2];
          // Softening at the collision size keeps close passes finite.
          const soft = INFLATION * (solidRadius(a.mass) + solidRadius(b.mass));
          const r2 = dx * dx + dy * dy + dz * dz + soft * soft;
          const k = G / (r2 * Math.sqrt(r2));
          const ka = k * b.mass, kb = k * a.mass;
          acc[3 * i] += ka * dx; acc[3 * i + 1] += ka * dy; acc[3 * i + 2] += ka * dz;
          acc[3 * j] -= kb * dx; acc[3 * j + 1] -= kb * dy; acc[3 * j + 2] -= kb * dz;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const d = items[i];
      for (let k = 0; k < 3; k++) {
        d.velocity[k] += acc[3 * i + k] * dt;
        d.position[k] += d.velocity[k] * dt;
      }
    }
    // The disk pulls back on the bodies, so momentum is conserved.
    bodies.forEach((b, j) => {
      if (b.fixed) return;
      for (let k = 0; k < 3; k++) b.velocity[k] += reaction[j][k] * dt;
    });

    this.collide(bodies);
  }

  collide(bodies) {
    const items = this.items;
    // Pieces that reach a body join it.
    for (let i = items.length - 1; i >= 0; i--) {
      const d = items[i];
      let hit = null;
      for (const b of bodies) {
        if (b.type === 'cloud') continue;
        if (Math.hypot(d.position[0] - b.position[0], d.position[1] - b.position[1], d.position[2] - b.position[2]) < b.radius) { hit = b; break; }
      }
      if (hit) {
        const total = hit.mass + d.mass;
        if (!hit.fixed) for (let k = 0; k < 3; k++) hit.velocity[k] = (hit.velocity[k] * hit.mass + d.velocity[k] * d.mass) / total;
        hit.radius *= Math.cbrt(total / hit.mass);
        hit.mass = total;
        this.accreted += d.mass;
        items.splice(i, 1);
      } else if (Math.hypot(...d.position) > 500 * AU) {
        this.lost += d.mass;
        items.splice(i, 1);
      }
    }
    if (items.length > MAX_MUTUAL) return;

    // Heavy bodies whose Roche limit pieces cannot accrete inside.
    const roche = [];
    for (const b of bodies) {
      if (b.type === 'cloud' || b.mass < 100 * MOON_MASS) continue;
      const density = (3 * b.mass) / (4 * Math.PI * b.radius ** 3);
      roche.push({ b, limit: 2.44 * b.radius * Math.cbrt(density / DENSITY) });
    }
    const insideRoche = (p) => roche.some(({ b, limit }) =>
      Math.hypot(p.position[0] - b.position[0], p.position[1] - b.position[1], p.position[2] - b.position[2]) < limit);

    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      for (let j = items.length - 1; j > i; j--) {
        const c = items[j];
        const reach = INFLATION * (solidRadius(a.mass) + solidRadius(c.mass));
        const dx = c.position[0] - a.position[0];
        if (dx > reach || dx < -reach) continue;
        const dy = c.position[1] - a.position[1], dz = c.position[2] - a.position[2];
        if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
        if (insideRoche(a) || insideRoche(c)) continue;
        const m = a.mass + c.mass;
        for (let k = 0; k < 3; k++) {
          a.position[k] = (a.position[k] * a.mass + c.position[k] * c.mass) / m;
          a.velocity[k] = (a.velocity[k] * a.mass + c.velocity[k] * c.mass) / m;
        }
        if (c.mass > a.mass) a.material = c.material;
        a.mass = m;
        items.splice(j, 1);
        this.merged++;
      }
    }
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].mass >= MOON_MASS && this.onPromote) {
        const [piece] = items.splice(i, 1);
        this.onPromote(piece);
      }
    }
  }

  /** Advance by `seconds` on its own (used when no Simulation drives it). */
  advance(seconds, bodies) {
    if (seconds <= 0 || this.items.length === 0) return;
    let left = seconds;
    for (let n = 0; n < 2000 && left > 0 && this.items.length; n++) {
      const dt = Math.min(left, Math.max(this.timeStep(bodies), seconds / 2000));
      this.step(dt, bodies);
      left -= dt;
    }
  }
}

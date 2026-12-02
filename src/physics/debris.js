// Loose fragments left by collisions. Each is a real mass that moves under the
// gravity of the bodies and joins any body it hits. Debris is too light to pull
// on anything itself, and pieces do not collide with each other.

import { G, AU } from '../config/constants.js';

const MAX_DEBRIS = 20000;
const MAX_SUBSTEPS = 64;

export class DebrisField {
  constructor() {
    this.items = [];
    this.accreted = 0;
    this.lost = 0;   // mass that escaped or exceeded the limit, kg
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
    this.lost = 0;
  }

  /** Advance by `seconds`; body positions are those at the END of the interval. */
  advance(seconds, bodies) {
    if (seconds <= 0 || this.items.length === 0) return;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const d = this.items[i];
      let t = 0;
      let hit = null;
      for (let n = 0; n < MAX_SUBSTEPS && t < seconds && !hit; n++) {
        // Step size from the shortest orbital time among the nearby bodies.
        let dt = seconds - t;
        for (const b of bodies) {
          const r = Math.max(distanceAt(d, b, t - seconds), b.radius);
          dt = Math.min(dt, 0.05 * Math.sqrt((r * r * r) / (G * b.mass)));
        }
        dt = Math.max(dt, (seconds - t) / (MAX_SUBSTEPS - n));
        const ax = [0, 0, 0];
        for (const b of bodies) {
          const lag = b.fixed ? 0 : t - seconds;
          const dx = b.position[0] + b.velocity[0] * lag - d.position[0];
          const dy = b.position[1] + b.velocity[1] * lag - d.position[1];
          const dz = b.position[2] + b.velocity[2] * lag - d.position[2];
          const r = Math.hypot(dx, dy, dz);
          if (r < b.radius) { hit = b; break; }
          const k = (G * b.mass) / (r * r * r);
          ax[0] += k * dx; ax[1] += k * dy; ax[2] += k * dz;
        }
        if (hit) break;
        for (let k = 0; k < 3; k++) {
          d.velocity[k] += ax[k] * dt;
          d.position[k] += d.velocity[k] * dt;
        }
        t += dt;
      }
      if (hit) {
        const total = hit.mass + d.mass;
        if (!hit.fixed) for (let k = 0; k < 3; k++) hit.velocity[k] = (hit.velocity[k] * hit.mass + d.velocity[k] * d.mass) / total;
        hit.radius *= Math.cbrt(total / hit.mass);
        hit.mass = total;
        this.accreted += d.mass;
        this.items.splice(i, 1);
      } else if (Math.hypot(...d.position) > 500 * AU) {
        this.lost += d.mass;
        this.items.splice(i, 1);
      }
    }
  }
}

function distanceAt(d, body, lag) {
  const t = body.fixed ? 0 : lag;
  return Math.hypot(
    body.position[0] + body.velocity[0] * t - d.position[0],
    body.position[1] + body.velocity[1] * t - d.position[1],
    body.position[2] + body.velocity[2] * t - d.position[2],
  );
}

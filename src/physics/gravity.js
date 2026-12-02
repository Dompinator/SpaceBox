// Direct-sum N-body gravity with a velocity Verlet (leapfrog) integrator.
// Bodies need: mass, radius, position[3], velocity[3], acceleration[3], fixed.
//
// Held ("fixed") bodies still attract other bodies but do not move.
//
// Collisions are handled elsewhere (see collisions.js). Inside contact distance
// the force is merely kept finite.
//
// `attractors` are extra masses that pull on bodies but are not moved here, such
// as a cloud of collision particles.

import { G } from '../config/constants.js';

export function computeAccelerations(bodies, attractors = []) {
  for (const b of bodies) {
    b.acceleration.fill(0);
    for (const a of attractors) {
      const dx = a.position[0] - b.position[0];
      const dy = a.position[1] - b.position[1];
      const dz = a.position[2] - b.position[2];
      const d = Math.max(Math.hypot(dx, dy, dz), a.radius + b.radius);
      const k = (G * a.mass) / (d * d * d);
      b.acceleration[0] += k * dx;
      b.acceleration[1] += k * dy;
      b.acceleration[2] += k * dz;
    }
  }
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      const dx = b.position[0] - a.position[0];
      const dy = b.position[1] - a.position[1];
      const dz = b.position[2] - a.position[2];
      const r = Math.hypot(dx, dy, dz);
      const d = Math.max(r, a.radius + b.radius);
      const k = G / (d * d * d);
      a.acceleration[0] += k * b.mass * dx;
      a.acceleration[1] += k * b.mass * dy;
      a.acceleration[2] += k * b.mass * dz;
      b.acceleration[0] -= k * a.mass * dx;
      b.acceleration[1] -= k * a.mass * dy;
      b.acceleration[2] -= k * a.mass * dz;
    }
  }
}

// Largest step that resolves every pair involving at least one moving body.
export function stableTimeStep(bodies, eta) {
  let dt = Infinity;
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (a.fixed && b.fixed) continue;
      const contact = a.radius + b.radius;
      const r = Math.max(
        Math.hypot(
          b.position[0] - a.position[0],
          b.position[1] - a.position[1],
          b.position[2] - a.position[2],
        ),
        contact,
      );
      const freeFall = Math.sqrt((r * r * r) / (G * (a.mass + b.mass)));
      const speed = Math.hypot(
        b.velocity[0] - a.velocity[0],
        b.velocity[1] - a.velocity[1],
        b.velocity[2] - a.velocity[2],
      );
      const crossing = speed > 0 ? r / speed : Infinity;
      dt = Math.min(dt, eta * freeFall, eta * crossing);
    }
  }
  return dt;
}

// Advance by dt. Accelerations must be current on entry and are current on exit.
export function verletStep(bodies, dt, attractors) {
  const half = dt / 2;
  for (const b of bodies) {
    if (b.fixed) continue;
    for (let k = 0; k < 3; k++) {
      b.velocity[k] += b.acceleration[k] * half;
      b.position[k] += b.velocity[k] * dt;
    }
  }
  computeAccelerations(bodies, attractors);
  for (const b of bodies) {
    if (b.fixed) continue;
    for (let k = 0; k < 3; k++) b.velocity[k] += b.acceleration[k] * half;
  }
}

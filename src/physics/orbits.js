// Two-body orbital mechanics: used to set INITIAL conditions and to describe
// the current motion. Bodies are always moved by the N-body integrator.

import { G } from '../config/constants.js';
import { add, sub, scale, dot, cross, length, normalize, distance } from './vec3.js';

/**
 * Initial velocity for a body placed at `position` around `primary`.
 * The placed point is an apsis: periapsis (closest) or apoapsis (farthest).
 * The orbit is prograde (counter-clockwise seen from +Y).
 */
export function orbitalVelocity({ primary, position, mass, eccentricity = 0, apsis = 'periapsis' }) {
  if (!(eccentricity >= 0 && eccentricity < 1)) throw new RangeError('eccentricity must be in [0, 1)');
  const rel = sub(position, primary.position);
  const r = length(rel);
  if (r <= 0) throw new RangeError('position coincides with the primary');
  const mu = G * (primary.mass + mass);
  const factor = apsis === 'apoapsis' ? 1 - eccentricity : 1 + eccentricity;
  const speed = Math.sqrt((mu / r) * factor);
  let direction = normalize(cross([0, 1, 0], rel));
  if (length(direction) === 0) direction = [0, 0, -1];
  return add(primary.velocity, scale(direction, speed));
}

/** Osculating two-body elements of `body` relative to `primary`, as of now. */
export function orbitalElements(body, primary) {
  const mu = G * (primary.mass + body.mass);
  const r = sub(body.position, primary.position);
  const v = sub(body.velocity, primary.velocity);
  const rl = length(r);
  const h = cross(r, v);
  const eVec = sub(scale(cross(v, h), 1 / mu), scale(r, 1 / rl));
  const eccentricity = length(eVec);
  const energy = dot(v, v) / 2 - mu / rl;
  const bound = energy < 0;
  const semiMajorAxis = -mu / (2 * energy);
  const period = bound ? 2 * Math.PI * Math.sqrt(semiMajorAxis ** 3 / mu) : Infinity;
  return { distance: rl, relativeSpeed: length(v), eccentricity, semiMajorAxis, period, bound };
}

export function hillRadius(body, primary) {
  return distance(body.position, primary.position) * Math.cbrt(body.mass / (3 * primary.mass));
}

/** Fluid Roche limit of `secondary` around `primary`. */
export function rocheLimit(primary, secondary) {
  const density = (b) => b.mass / ((4 / 3) * Math.PI * b.radius ** 3);
  return 2.44 * primary.radius * Math.cbrt(density(primary) / density(secondary));
}

/**
 * For each body, the more massive body that currently dominates it: the one with
 * the smallest Hill sphere containing it. The most massive body maps to null.
 */
export function findPrimaries(bodies) {
  const sorted = [...bodies].sort((a, b) => b.mass - a.mass);
  const primaries = new Map();
  const hill = new Map();
  sorted.forEach((body, i) => {
    let best = null;
    for (let j = 0; j < i; j++) {
      const candidate = sorted[j];
      const inside = distance(body.position, candidate.position) < hill.get(candidate);
      if (j === 0 || (inside && hill.get(candidate) < hill.get(best))) best = candidate;
    }
    primaries.set(body, best);
    hill.set(body, best ? hillRadius(body, best) : Infinity);
  });
  return primaries;
}

/** Dominating body at a point, among bodies heavier than `mass`. */
export function dominantBodyAt(bodies, position, mass) {
  const primaries = findPrimaries(bodies);
  let best = null;
  let bestHill = Infinity;
  const heavier = bodies.filter((b) => b.mass > mass).sort((a, b) => b.mass - a.mass);
  for (const b of heavier) {
    const parent = primaries.get(b);
    const h = parent ? hillRadius(b, parent) : Infinity;
    if (!best || (distance(position, b.position) < h && h < bestHill)) {
      best = b;
      bestHill = h;
    }
  }
  return best;
}

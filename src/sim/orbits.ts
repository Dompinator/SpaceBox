import type { Body } from './body';
import { G } from './constants';

export function dist3(a: readonly number[], b: readonly number[]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function hillRadius(bodies: readonly Body[], b: Body): number {
  let parent: Body | null = null;
  let best = 0;
  for (const o of bodies) {
    if (o === b || o.mass <= b.mass) continue;
    const d = dist3(o.pos, b.pos);
    const pull = o.mass / Math.max(d * d, 1);
    if (pull > best) {
      best = pull;
      parent = o;
    }
  }
  if (!parent) return Infinity;
  return dist3(parent.pos, b.pos) * Math.cbrt(b.mass / (3 * parent.mass));
}

/**
 * Find the most local massive body whose Hill sphere encloses `pos`.
 */
export function findPrimary(bodies: readonly Body[], pos: readonly number[], mass: number): Body | null {
  let best: Body | null = null;
  let bestHill = Infinity;
  for (const b of bodies) {
    if (b.mass <= mass || b.isDebris) continue;
    const h = hillRadius(bodies, b);
    if (dist3(pos, b.pos) < h * 0.92 && h <= bestHill) {
      bestHill = h;
      best = b;
    }
  }
  // Fallback to most massive body if outside Hill spheres
  if (!best && bodies.length > 0) {
    let maxMass = -1;
    for (const b of bodies) {
      if (b.mass > mass && b.mass > maxMass) {
        maxMass = b.mass;
        best = b;
      }
    }
  }
  return best;
}

export interface OrbitSolution {
  vel: [number, number, number];
  r: number;
  a: number;
  e: number;
  periapsis: number;
  apoapsis: number;
  period: number;
  speed: number;
}

/**
 * Compute prograde velocity for an orbit with periapsis at `pos` around `primary`.
 */
export function orbitFor(
  primary: Body,
  mass: number,
  pos: readonly number[],
  e = 0,
  inclinationRad = 0
): OrbitSolution {
  const relX = pos[0] - primary.pos[0];
  const relY = pos[1] - primary.pos[1];
  const relZ = pos[2] - primary.pos[2];
  const r = Math.max(Math.hypot(relX, relY, relZ), 1);
  const mu = G * (primary.mass + mass);

  // Tangent in XZ plane (counter-clockwise prograde seen from +Y)
  let tx = relZ;
  let ty = 0;
  let tz = -relX;
  let tl = Math.hypot(tx, ty, tz);
  if (tl < 1e-9) {
    tx = 1;
    ty = 0;
    tz = 0;
    tl = 1;
  }
  tx /= tl;
  ty /= tl;
  tz /= tl;

  // Apply inclination by tilting tangent toward +Y around radial vector
  if (Math.abs(inclinationRad) > 1e-6) {
    const c = Math.cos(inclinationRad);
    const s = Math.sin(inclinationRad);
    ty = s;
    tx *= c;
    tz *= c;
    const n = Math.hypot(tx, ty, tz) || 1;
    tx /= n;
    ty /= n;
    tz /= n;
  }

  const clampedE = Math.min(0.95, Math.max(0, e));
  const vp = Math.sqrt((mu * (1 + clampedE)) / r);
  const vel: [number, number, number] = [
    primary.vel[0] + tx * vp,
    primary.vel[1] + ty * vp,
    primary.vel[2] + tz * vp,
  ];
  const a = r / Math.max(1e-4, 1 - clampedE);
  const period = 2 * Math.PI * Math.sqrt((a * a * a) / mu);
  return {
    vel,
    r,
    a,
    e: clampedE,
    periapsis: r,
    apoapsis: a * (1 + clampedE),
    period,
    speed: vp,
  };
}

export interface OrbitalElements {
  primaryName: string;
  semiMajorAxis: number;
  eccentricity: number;
  inclinationDeg: number;
  period: number;
  periapsis: number;
  apoapsis: number;
  bound: boolean;
}

export function computeOrbitalElements(body: Body, bodies: readonly Body[]): OrbitalElements | null {
  const primary = findPrimary(bodies, body.pos, body.mass);
  if (!primary) return null;

  const rx = body.pos[0] - primary.pos[0];
  const ry = body.pos[1] - primary.pos[1];
  const rz = body.pos[2] - primary.pos[2];
  const vx = body.vel[0] - primary.vel[0];
  const vy = body.vel[1] - primary.vel[1];
  const vz = body.vel[2] - primary.vel[2];

  const r = Math.hypot(rx, ry, rz);
  const v2 = vx * vx + vy * vy + vz * vz;
  if (r < 1) return null;

  const mu = G * (primary.mass + body.mass);
  // Specific angular momentum h = r x v
  const hx = ry * vz - rz * vy;
  const hy = rz * vx - rx * vz;
  const hz = rx * vy - ry * vx;
  const h = Math.hypot(hx, hy, hz);

  const energy = 0.5 * v2 - mu / r;
  const bound = energy < 0;
  const a = bound ? -mu / (2 * energy) : Infinity;

  // Eccentricity vector: e = (v x h)/mu - r/|r|
  const vxhx = vy * hz - vz * hy;
  const vxhy = vz * hx - vx * hz;
  const vxhz = vx * hy - vy * hx;
  const ex = vxhx / mu - rx / r;
  const ey = vxhy / mu - ry / r;
  const ez = vxhz / mu - rz / r;
  const e = Math.hypot(ex, ey, ez);

  const inclinationDeg =
    h > 1e-9 ? (Math.acos(Math.min(1, Math.max(-1, Math.abs(hy) / h))) * 180) / Math.PI : 0;

  const period = bound && a > 0 ? 2 * Math.PI * Math.sqrt((a * a * a) / mu) : Infinity;
  const periapsis = bound ? a * (1 - e) : (h * h) / (mu * (1 + e));
  const apoapsis = bound ? a * (1 + e) : Infinity;

  return {
    primaryName: primary.name,
    semiMajorAxis: a,
    eccentricity: e,
    inclinationDeg,
    period,
    periapsis,
    apoapsis,
    bound,
  };
}

export interface TrajectoryPrediction {
  points: [number, number, number][];
  willCollide: boolean;
  hitBodyName?: string;
}

/**
 * Lightweight symplectic trajectory predictor for live slingshot / impact aiming.
 */
export function predictTrajectory(
  bodies: readonly Body[],
  startPos: readonly number[],
  startVel: readonly number[],
  projRadius: number,
  steps = 90,
  totalTime = 86400 * 30
): TrajectoryPrediction {
  const points: [number, number, number][] = [[startPos[0], startPos[1], startPos[2]]];
  let px = startPos[0];
  let py = startPos[1];
  let pz = startPos[2];
  let vx = startVel[0];
  let vy = startVel[1];
  let vz = startVel[2];

  // Filter major gravitating bodies for fast prediction
  const attractors = bodies.filter((b) => !b.isDebris).slice(0, 24);
  if (attractors.length === 0) {
    for (let i = 1; i <= steps; i++) {
      const t = (i / steps) * totalTime;
      points.push([px + vx * t, py + vy * t, pz + vz * t]);
    }
    return { points, willCollide: false };
  }

  const dt = totalTime / steps;
  for (let s = 0; s < steps; s++) {
    let ax = 0;
    let ay = 0;
    let az = 0;
    for (const b of attractors) {
      // Advance attractor linearly for short-horizon prediction
      const tNow = s * dt;
      const bx = b.pos[0] + b.vel[0] * tNow;
      const by = b.pos[1] + b.vel[1] * tNow;
      const bz = b.pos[2] + b.vel[2] * tNow;
      const dx = bx - px;
      const dy = by - py;
      const dz = bz - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      const d = Math.sqrt(d2);
      if (d <= b.radius + projRadius) {
        return { points, willCollide: true, hitBodyName: b.name };
      }
      const inv = (G * b.mass) / (d2 * d);
      ax += dx * inv;
      ay += dy * inv;
      az += dz * inv;
    }
    vx += ax * dt;
    vy += ay * dt;
    vz += az * dt;
    px += vx * dt;
    py += vy * dt;
    pz += vz * dt;
    points.push([px, py, pz]);
  }

  return { points, willCollide: false };
}

// After an impact: find the gravitationally bound pieces. Particles are grouped
// by proximity (friends of friends), then unbound members are stripped out.

import { G } from '../../config/constants.js';
import { MATERIALS } from './eos.js';

function groupByProximity(s) {
  const parent = Int32Array.from({ length: s.n }, (_, i) => i);
  const root = (i) => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  s.findPairs();
  for (let k = 0; k < s.pairCount; k += 2) {
    const i = s.pairs[k], j = s.pairs[k + 1];
    const link = 0.75 * (s.h[i] + s.h[j]);
    if ((s.x[i] - s.x[j]) ** 2 + (s.y[i] - s.y[j]) ** 2 + (s.z[i] - s.z[j]) ** 2 < link * link) parent[root(i)] = root(j);
  }
  const groups = new Map();
  for (let i = 0; i < s.n; i++) {
    const r = root(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(i);
  }
  return [...groups.values()];
}

function moments(s, members) {
  let mass = 0;
  const position = [0, 0, 0], velocity = [0, 0, 0];
  for (const i of members) {
    const m = s.mass[i];
    mass += m;
    position[0] += m * s.x[i]; position[1] += m * s.y[i]; position[2] += m * s.z[i];
    velocity[0] += m * s.vx[i]; velocity[1] += m * s.vy[i]; velocity[2] += m * s.vz[i];
  }
  for (let k = 0; k < 3; k++) { position[k] /= mass; velocity[k] /= mass; }
  return { mass, position, velocity };
}

// Repeatedly drop particles moving faster than escape speed from the group.
function strip(s, members) {
  for (let pass = 0; pass < 4 && members.length > 1; pass++) {
    const c = moments(s, members);
    const bound = members.filter((i) => {
      const r = Math.max(Math.hypot(s.x[i] - c.position[0], s.y[i] - c.position[1], s.z[i] - c.position[2]), s.h[i]);
      let enclosed = 0;
      for (const j of members) {
        if (Math.hypot(s.x[j] - c.position[0], s.y[j] - c.position[1], s.z[j] - c.position[2]) <= r) enclosed += s.mass[j];
      }
      // Potential at r, treating mass farther out as sitting at r (conservative).
      const speed2 = (s.vx[i] - c.velocity[0]) ** 2 + (s.vy[i] - c.velocity[1]) ** 2 + (s.vz[i] - c.velocity[2]) ** 2;
      return speed2 / 2 < (G * Math.max(enclosed, c.mass / 2)) / r;
    });
    if (bound.length === members.length) break;
    members = bound;
  }
  return members;
}

function describe(s, members) {
  const c = moments(s, members);
  const materials = [0, 0, 0];
  const sources = new Map();
  const spin = [0, 0, 0];
  let heating = 0;
  let extent = 0;
  for (const i of members) {
    const m = s.mass[i];
    materials[s.material[i]] += m;
    sources.set(s.source[i], (sources.get(s.source[i]) ?? 0) + m);
    const rx = s.x[i] - c.position[0], ry = s.y[i] - c.position[1], rz = s.z[i] - c.position[2];
    const ux = s.vx[i] - c.velocity[0], uy = s.vy[i] - c.velocity[1], uz = s.vz[i] - c.velocity[2];
    spin[0] += m * (ry * uz - rz * uy);
    spin[1] += m * (rz * ux - rx * uz);
    spin[2] += m * (rx * uy - ry * ux);
    heating += (m * Math.max(0, s.u[i] - s.uStart[i])) / MATERIALS[s.material[i]].heatCapacity;
    extent = Math.max(extent, rx * rx + ry * ry + rz * rz);
  }
  return {
    ...c,
    particles: members.length,
    materials,
    sources: [...sources],
    angularMomentum: spin,
    heating: heating / c.mass,   // mean temperature rise, K
    extent: Math.sqrt(extent),
  };
}

/** Returns { clumps (largest first), debris: individual unbound particles }. */
export function findClumps(s, minParticles = 24) {
  const clumps = [];
  const loose = new Set(Array.from({ length: s.n }, (_, i) => i));
  for (const group of groupByProximity(s)) {
    if (group.length < minParticles) continue;
    const bound = strip(s, group);
    if (bound.length < minParticles) continue;
    for (const i of bound) loose.delete(i);
    clumps.push(describe(s, bound));
  }
  clumps.sort((a, b) => b.mass - a.mass);
  const debris = [...loose].map((i) => ({
    mass: s.mass[i],
    position: [s.x[i], s.y[i], s.z[i]],
    velocity: [s.vx[i], s.vy[i], s.vz[i]],
    material: s.material[i],
  }));
  return { clumps, debris };
}

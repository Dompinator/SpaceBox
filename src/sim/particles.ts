import type { Body } from './body';
import { G, SIGMA } from './constants';
import type { CollisionEvent } from './types';

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length !== 6) return [0.7, 0.55, 0.45];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

/**
 * Physical N-body Ejecta & Debris Particle Swarm.
 * Every particle exists in true SI coordinates (metres, m/s, Kelvin),
 * obeys real Newtonian N-body gravity from all bodies in the World,
 * cools via Stefan-Boltzmann radiation, and physically re-impacts/accretes
 * onto planetary surfaces when trajectories intersect.
 */
export class ParticleSwarm {
  capacity: number;
  count = 0; // active count (<= capacity)
  private cursor = 0;

  px: Float64Array;
  py: Float64Array;
  pz: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  vz: Float64Array;
  ax: Float64Array;
  ay: Float64Array;
  az: Float64Array;

  mass: Float64Array;
  temp: Float32Array; // Kelvin
  sizeScale: Float32Array; // visual boulder scale in m
  age: Float32Array; // simulated seconds alive
  graceSec: Float32Array; // brief spawn grace window before surface re-impact
  alive: Uint8Array;

  // Cooled rock/ice base albedo
  baseR: Float32Array;
  baseG: Float32Array;
  baseB: Float32Array;

  constructor(capacity = 7500) {
    this.capacity = capacity;
    this.px = new Float64Array(capacity);
    this.py = new Float64Array(capacity);
    this.pz = new Float64Array(capacity);
    this.vx = new Float64Array(capacity);
    this.vy = new Float64Array(capacity);
    this.vz = new Float64Array(capacity);
    this.ax = new Float64Array(capacity);
    this.ay = new Float64Array(capacity);
    this.az = new Float64Array(capacity);

    this.mass = new Float64Array(capacity);
    this.temp = new Float32Array(capacity);
    this.sizeScale = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.graceSec = new Float32Array(capacity);
    this.alive = new Uint8Array(capacity);

    this.baseR = new Float32Array(capacity);
    this.baseG = new Float32Array(capacity);
    this.baseB = new Float32Array(capacity);
  }

  clear(): void {
    this.alive.fill(0);
    this.count = 0;
    this.cursor = 0;
  }

  setMaxCapacity(maxActive: number): void {
    const cap = Math.min(this.capacity, Math.max(100, maxActive));
    if (this.count > cap) {
      let kept = 0;
      for (let i = 0; i < this.capacity; i++) {
        if (this.alive[i]) {
          if (kept >= cap) {
            this.alive[i] = 0;
          } else {
            kept++;
          }
        }
      }
      this.count = kept;
    }
  }

  spawnFromCollision(
    ev: CollisionEvent,
    desiredCount: number,
    activeBudget: number
  ): number {
    const maxAllowed = Math.min(this.capacity, Math.max(100, activeBudget));
    const spawnCount = Math.min(desiredCount, maxAllowed);
    if (spawnCount <= 0) return 0;

    const [cx, cy, cz] = ev.pos;
    const [nx, ny, nz] = ev.normal;
    const [vcx, vcy, vcz] = ev.velCenter;
    const [rvx, rvy, rvz] = ev.relVel;

    // Build orthonormal basis around impact normal n
    let tx = Math.abs(nx) < 0.85 ? 1 : 0;
    let ty = Math.abs(nx) < 0.85 ? 0 : 1;
    let tz = 0;
    // t = cross(up, n)
    let bx = ty * nz - tz * ny;
    let by = tz * nx - tx * nz;
    let bz = tx * ny - ty * nx;
    const bLen = Math.hypot(bx, by, bz) || 1;
    bx /= bLen;
    by /= bLen;
    bz /= bLen;
    // t2 = cross(n, b)
    tx = ny * bz - nz * by;
    ty = nz * bx - nx * bz;
    tz = nx * by - ny * bx;

    const col1 = hexToRgb01(ev.primaryColor);
    const col2 = hexToRgb01(ev.secondaryColor);
    const perMass = Math.max(1e12, ev.ejectedMass / spawnCount);

    const isTidal = ev.regime === 'tidal_shred';
    const isSuper = ev.regime === 'supercatastrophic';
    const isHitRun = ev.regime === 'hit_and_run';
    const isAbsorption = ev.regime === 'absorption';

    const rvMag = Math.max(1, Math.hypot(rvx, rvy, rvz));
    const rvxN = rvx / rvMag;
    const rvyN = rvy / rvMag;
    const rvzN = rvz / rvMag;

    let spawned = 0;
    for (let i = 0; i < spawnCount; i++) {
      // Ring-buffer allocation capped at maxAllowed
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % maxAllowed;
      if (!this.alive[idx]) {
        this.alive[idx] = 1;
        this.count++;
      }

      let dx = 0;
      let dy = 0;
      let dz = 0;
      let speed = 0;
      let startDist = ev.radiusScale * (0.25 + Math.random() * 0.45);
      let startTemp = 2600;

      if (isTidal) {
        // Elongated Keplerian tidal stream along orbital velocity
        const along = (Math.random() - 0.5) * 2.0;
        const radial = (Math.random() - 0.5) * 0.6;
        dx = rvxN * along + nx * radial + (Math.random() - 0.5) * 0.2;
        dy = rvyN * along + ny * radial + (Math.random() - 0.5) * 0.15;
        dz = rvzN * along + nz * radial + (Math.random() - 0.5) * 0.2;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;
        startDist = ev.radiusScale * (0.3 + Math.random() * 1.4);
        speed = ev.relSpeed * (0.04 + Math.random() * 0.14);
        startTemp = 600 + Math.random() * 1400;
      } else if (isSuper || isAbsorption) {
        // Spherical + equatorial disk hydrodynamic explosion
        const phi = Math.random() * Math.PI * 2;
        const diskBias = Math.random() < 0.55 ? 0.35 : 1.0;
        const u = (Math.random() * 2 - 1) * diskBias;
        const sr = Math.sqrt(Math.max(0, 1 - u * u));
        dx = sr * (Math.cos(phi) * tx + Math.sin(phi) * bx) + u * nx;
        dy = sr * (Math.cos(phi) * ty + Math.sin(phi) * by) + u * ny;
        dz = sr * (Math.cos(phi) * tz + Math.sin(phi) * bz) + u * nz;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;
        // Realistic power-law ejecta velocity spectrum around escape + impact speed
        const vMin = Math.max(ev.escapeSpeed * 0.35, ev.relSpeed * 0.12);
        const vMax = Math.max(ev.escapeSpeed * 1.8, ev.relSpeed * 1.25);
        speed = vMin + Math.pow(Math.random(), 1.6) * (vMax - vMin);
        startTemp = 3200 + Math.random() * 3400;
      } else if (isHitRun) {
        // Sheared mantle bridge & ejecta spray along relative velocity + outward splash
        const phi = Math.random() * Math.PI * 2;
        const cone = 0.45 + Math.random() * 0.55;
        dx = rvxN * 0.65 + (Math.cos(phi) * tx + Math.sin(phi) * bx) * cone + nx * 0.35;
        dy = rvyN * 0.65 + (Math.cos(phi) * ty + Math.sin(phi) * by) * cone + ny * 0.35;
        dz = rvzN * 0.65 + (Math.cos(phi) * tz + Math.sin(phi) * bz) * cone + nz * 0.35;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;
        speed = ev.relSpeed * (0.25 + Math.pow(Math.random(), 1.5) * 0.85);
        startTemp = 2400 + Math.random() * 2600;
      } else {
        // Cratering / Merger: Authentic 45-degree ejecta curtain cone + fast vapor jetting
        const phi = Math.random() * Math.PI * 2;
        const isJet = Math.random() < 0.22;
        const coneAngle = isJet ? 0.95 + Math.random() * 0.45 : 0.45 + Math.random() * 0.55;
        const tangentWeight = Math.sin(coneAngle);
        const normalWeight = Math.cos(coneAngle);
        dx = nx * normalWeight + (Math.cos(phi) * tx + Math.sin(phi) * bx) * tangentWeight;
        dy = ny * normalWeight + (Math.cos(phi) * ty + Math.sin(phi) * by) * tangentWeight;
        dz = nz * normalWeight + (Math.cos(phi) * tz + Math.sin(phi) * bz) * tangentWeight;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;

        // Mix bound ballistic arcs (< v_esc) and escaping ejecta (> v_esc)
        const vEsc = Math.max(1000, ev.escapeSpeed);
        const frac = isJet
          ? 0.95 + Math.random() * 0.95
          : 0.25 + Math.pow(Math.random(), 1.8) * 1.15;
        speed = vEsc * frac;
        startTemp = isJet ? 4200 + Math.random() * 2500 : 1800 + Math.random() * 2400;
      }

      this.px[idx] = cx + dx * startDist;
      this.py[idx] = cy + dy * startDist;
      this.pz[idx] = cz + dz * startDist;

      this.vx[idx] = vcx + dx * speed;
      this.vy[idx] = vcy + dy * speed;
      this.vz[idx] = vcz + dz * speed;
      this.ax[idx] = 0;
      this.ay[idx] = 0;
      this.az[idx] = 0;

      this.mass[idx] = perMass;
      this.temp[idx] = startTemp;
      this.sizeScale[idx] = ev.radiusScale * (0.015 + Math.random() * 0.045);
      this.age[idx] = 0;
      this.graceSec[idx] = isTidal ? 120 : Math.max(4, (ev.radiusScale * 0.6) / Math.max(speed, 100));

      const usePrimary = Math.random() < 0.5;
      const c = usePrimary ? col1 : col2;
      this.baseR[idx] = c[0];
      this.baseG[idx] = c[1];
      this.baseB[idx] = c[2];
      spawned++;
    }

    return spawned;
  }

  /**
   * Symplectic Velocity-Verlet integration of all physical particles
   * in the true SI N-body gravitational field of `bodies`.
   * Also resolves surface re-impact/accretion and Stefan-Boltzmann cooling.
   */
  step(bodies: readonly Body[], dt: number, enableCooling: boolean): void {
    if (this.count === 0 || dt <= 0 || bodies.length === 0) return;

    // Limit attractors to top 28 significant bodies for O(N_p * 28) cache-friendly speed
    const attractors: Body[] = [];
    for (let i = 0; i < bodies.length; i++) {
      if (!bodies[i].isDebris || bodies.length <= 28) {
        attractors.push(bodies[i]);
      }
      if (attractors.length >= 28) break;
    }
    const na = attractors.length;
    if (na === 0) return;

    const halfDt = dt * 0.5;
    const cap = this.capacity;

    // 1. Half-kick + Drift
    for (let i = 0; i < cap; i++) {
      if (!this.alive[i]) continue;
      this.vx[i] += this.ax[i] * halfDt;
      this.vy[i] += this.ay[i] * halfDt;
      this.vz[i] += this.az[i] * halfDt;

      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      this.age[i] += dt;
    }

    // 2. Exact N-Body Gravity + Surface Re-Impact Check
    for (let i = 0; i < cap; i++) {
      if (!this.alive[i]) continue;

      const x = this.px[i];
      const y = this.py[i];
      const z = this.pz[i];
      let ax = 0;
      let ay = 0;
      let az = 0;
      let impacted = false;

      const canCollide = this.age[i] > this.graceSec[i];

      for (let j = 0; j < na; j++) {
        const b = attractors[j];
        const dx = b.pos[0] - x;
        const dy = b.pos[1] - y;
        const dz = b.pos[2] - z;
        const r2 = dx * dx + dy * dy + dz * dz;
        const br = b.radius;

        if (canCollide && r2 <= br * br) {
          // Physical surface re-impact & accretion!
          const rvx = this.vx[i] - b.vel[0];
          const rvy = this.vy[i] - b.vel[1];
          const rvz = this.vz[i] - b.vel[2];
          // Only accrete if moving inward relative to body center
          if (rvx * dx + rvy * dy + rvz * dz > 0) {
            const pm = this.mass[i];
            const mRatio = pm / Math.max(b.mass, pm);
            b.vel[0] += rvx * Math.min(0.05, mRatio);
            b.vel[1] += rvy * Math.min(0.05, mRatio);
            b.vel[2] += rvz * Math.min(0.05, mRatio);
            const v2 = rvx * rvx + rvy * rvy + rvz * rvz;
            // Subtle impact heating on re-impact
            b.impactHeat = Math.min(6000, b.impactHeat + (0.25 * pm * v2) / Math.max(1e12, b.mass * 1050));
            this.alive[i] = 0;
            this.count--;
            impacted = true;
            break;
          }
        }

        const safeR2 = Math.max(r2, br * br * 0.25);
        const inv = (G * b.mass) / (safeR2 * Math.sqrt(safeR2));
        ax += dx * inv;
        ay += dy * inv;
        az += dz * inv;
      }

      if (impacted) continue;

      this.ax[i] = ax;
      this.ay[i] = ay;
      this.az[i] = az;

      // Second half-kick
      this.vx[i] += ax * halfDt;
      this.vy[i] += ay * halfDt;
      this.vz[i] += az * halfDt;

      // Stefan-Boltzmann radiative cooling of particle
      if (enableCooling && this.temp[i] > 180) {
        const T = this.temp[i];
        // Effective radiative cooling for km-scale molten droplets/boulders
        const kRad = (3 * SIGMA) / (2800 * 1000 * 8000); // rho*cp*r_eff
        const tCool = T / Math.pow(1 + 3 * kRad * T * T * T * dt, 1 / 3);
        this.temp[i] = Math.max(120, tCool);
      }
    }
  }
}

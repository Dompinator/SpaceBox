import type { Body } from './body';
import { resolveCollisionsAndTides } from './collisions';
import { G } from './constants';
import { ParticleSwarm } from './particles';
import { stepThermalCooling } from './thermal';
import type { CollisionEvent, PhysicsPreset, SimConfig } from './types';

// 4th-order Yoshida symplectic coefficients
const Y_CBRT2 = Math.cbrt(2);
const Y_W0 = -Y_CBRT2 / (2 - Y_CBRT2);
const Y_W1 = 1 / (2 - Y_CBRT2);
const Y_C1 = Y_W1 / 2;
const Y_C2 = (Y_W0 + Y_W1) / 2;
const Y_C3 = Y_C2;
const Y_C4 = Y_C1;
const Y_D1 = Y_W1;
const Y_D2 = Y_W0;
const Y_D3 = Y_W1;

export class World {
  bodies: Body[] = [];
  particles = new ParticleSwarm(7500);
  time = 0;
  initialEnergy: number | null = null;
  collisionLog: CollisionEvent[] = [];

  clear(): void {
    this.bodies = [];
    this.particles.clear();
    this.time = 0;
    this.initialEnergy = null;
    this.collisionLog = [];
  }

  add(body: Body): void {
    this.bodies.push(body);
    this.computeAcc();
  }

  removeById(id: number): boolean {
    const idx = this.bodies.findIndex((b) => b.id === id);
    if (idx === -1) return false;
    this.bodies.splice(idx, 1);
    this.computeAcc();
    return true;
  }

  stars(): Body[] {
    return this.bodies.filter((b) => b.kind === 'star');
  }

  computeAcc(): void {
    const b = this.bodies;
    const n = b.length;
    for (let i = 0; i < n; i++) {
      const o = b[i];
      o.acc[0] = 0;
      o.acc[1] = 0;
      o.acc[2] = 0;
    }
    for (let i = 0; i < n; i++) {
      const a = b[i];
      const ax = a.pos[0];
      const ay = a.pos[1];
      const az = a.pos[2];
      const am = a.mass;
      for (let j = i + 1; j < n; j++) {
        const c = b[j];
        const dx = c.pos[0] - ax;
        const dy = c.pos[1] - ay;
        const dz = c.pos[2] - az;
        const r2 = Math.max(dx * dx + dy * dy + dz * dz, 1);
        const inv = 1 / (r2 * Math.sqrt(r2));
        const fa = G * c.mass * inv;
        const fc = G * am * inv;
        a.acc[0] += dx * fa;
        a.acc[1] += dy * fa;
        a.acc[2] += dz * fa;
        c.acc[0] -= dx * fc;
        c.acc[1] -= dy * fc;
        c.acc[2] -= dz * fc;
      }
    }
  }

  minTimescale(): number {
    const b = this.bodies;
    const n = b.length;
    let minT = Infinity;
    for (let i = 0; i < n; i++) {
      const a = b[i];
      for (let j = i + 1; j < n; j++) {
        const c = b[j];
        const dx = c.pos[0] - a.pos[0];
        const dy = c.pos[1] - a.pos[1];
        const dz = c.pos[2] - a.pos[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        const d = Math.sqrt(d2);

        const tff = Math.sqrt((d2 * d) / (G * (a.mass + c.mass)));
        if (tff < minT) minT = tff;

        const rvx = c.vel[0] - a.vel[0];
        const rvy = c.vel[1] - a.vel[1];
        const rvz = c.vel[2] - a.vel[2];
        const vRel = Math.hypot(rvx, rvy, rvz);
        if (vRel > 1) {
          const sumR = a.radius + c.radius;
          const gap = Math.max(d - sumR, sumR * 0.25);
          const tCross = (gap / vRel) * 0.35;
          if (tCross < minT) minT = tCross;
        }
      }
    }
    return minT;
  }

  private drift(dt: number): void {
    const b = this.bodies;
    for (let i = 0; i < b.length; i++) {
      const o = b[i];
      o.pos[0] += o.vel[0] * dt;
      o.pos[1] += o.vel[1] * dt;
      o.pos[2] += o.vel[2] * dt;
      o.spinAngle += ((2 * Math.PI) / o.spinPeriod) * dt;
      o.age += dt;
    }
  }

  private kick(dt: number): void {
    const b = this.bodies;
    for (let i = 0; i < b.length; i++) {
      const o = b[i];
      o.vel[0] += o.acc[0] * dt;
      o.vel[1] += o.acc[1] * dt;
      o.vel[2] += o.acc[2] * dt;
    }
  }

  leapfrogStep(h: number): void {
    this.kick(h * 0.5);
    this.drift(h);
    this.computeAcc();
    this.kick(h * 0.5);
  }

  yoshida4Step(h: number): void {
    this.drift(Y_C1 * h);
    this.computeAcc();
    this.kick(Y_D1 * h);

    this.drift(Y_C2 * h);
    this.computeAcc();
    this.kick(Y_D2 * h);

    this.drift(Y_C3 * h);
    this.computeAcc();
    this.kick(Y_D3 * h);

    this.drift(Y_C4 * h);
  }

  step(
    simDt: number,
    physCfg: PhysicsPreset,
    simCfg: SimConfig,
    budgetMs = 12
  ): {
    advanced: number;
    events: CollisionEvent[];
    added: Body[];
    removedIds: number[];
  } {
    const allEvents: CollisionEvent[] = [];
    const allAdded: Body[] = [];
    const allRemoved: number[] = [];

    if (simDt <= 0 || this.bodies.length === 0) {
      return { advanced: 0, events: allEvents, added: allAdded, removedIds: allRemoved };
    }

    this.particles.setMaxCapacity(simCfg.maxParticles);

    let h = physCfg.maxStep;
    if (this.bodies.length > 1) {
      const minT = this.minTimescale();
      h = Math.max(0.05, Math.min(h, physCfg.stepFraction * minT));
    }

    const n = Math.max(1, Math.min(400, Math.ceil(simDt / h)));
    h = simDt / n;

    const t0 = performance.now();
    let done = 0;

    // Step particles in synchronized symplectic substeps (capped at 6 per frame for 60fps with 7500 particles)
    const particleChunkSize = Math.max(1, Math.ceil(n / 6));
    let particleAccum = 0;

    for (let s = 0; s < n; s++) {
      if (simCfg.integrator === 'yoshida4') {
        this.yoshida4Step(h);
      } else {
        this.leapfrogStep(h);
      }
      particleAccum += h;

      const subTime = this.time + (done + 1) * h;
      const col = resolveCollisionsAndTides(this.bodies, subTime, simCfg);
      if (col.removedIds.size > 0 || col.added.length > 0) {
        if (col.removedIds.size > 0) {
          this.bodies = this.bodies.filter((b) => !col.removedIds.has(b.id));
          for (const id of col.removedIds) allRemoved.push(id);
        }
        if (col.added.length > 0) {
          for (const nb of col.added) {
            this.bodies.push(nb);
            allAdded.push(nb);
          }
        }
        this.computeAcc();
      }

      if (col.events.length > 0) {
        for (const ev of col.events) {
          const spawned = this.particles.spawnFromCollision(
            ev,
            ev.particlesSpawned,
            simCfg.maxParticles
          );
          ev.particlesSpawned = spawned;
          allEvents.push(ev);
          this.collisionLog.unshift(ev);
        }
        if (this.collisionLog.length > 30) {
          this.collisionLog.length = 30;
        }
      }

      if ((s + 1) % particleChunkSize === 0 || s === n - 1) {
        this.particles.step(this.bodies, particleAccum, simCfg.enableCooling);
        particleAccum = 0;
      }

      done++;
      if ((s & 7) === 7 && performance.now() - t0 > budgetMs) {
        if (particleAccum > 0) {
          this.particles.step(this.bodies, particleAccum, simCfg.enableCooling);
        }
        break;
      }
    }

    const adv = done * h;
    this.time += adv;

    const starList = this.stars();
    for (let i = 0; i < this.bodies.length; i++) {
      stepThermalCooling(this.bodies[i], starList, adv, simCfg.enableCooling);
    }

    if (this.initialEnergy === null && this.bodies.length > 1) {
      this.initialEnergy = this.totalEnergy();
    }

    return {
      advanced: adv,
      events: allEvents,
      added: allAdded,
      removedIds: allRemoved,
    };
  }

  barycenter(): { pos: [number, number, number]; vel: [number, number, number]; mass: number } {
    let m = 0;
    const p: [number, number, number] = [0, 0, 0];
    const v: [number, number, number] = [0, 0, 0];
    for (const o of this.bodies) {
      m += o.mass;
      p[0] += o.pos[0] * o.mass;
      p[1] += o.pos[1] * o.mass;
      p[2] += o.pos[2] * o.mass;
      v[0] += o.vel[0] * o.mass;
      v[1] += o.vel[1] * o.mass;
      v[2] += o.vel[2] * o.mass;
    }
    if (m > 0) {
      p[0] /= m;
      p[1] /= m;
      p[2] /= m;
      v[0] /= m;
      v[1] /= m;
      v[2] /= m;
    }
    return { pos: p, vel: v, mass: m };
  }

  totalEnergy(): number {
    let ke = 0;
    let pe = 0;
    const b = this.bodies;
    for (let i = 0; i < b.length; i++) {
      const a = b[i];
      const v2 = a.vel[0] ** 2 + a.vel[1] ** 2 + a.vel[2] ** 2;
      ke += 0.5 * a.mass * v2;
      for (let j = i + 1; j < b.length; j++) {
        const c = b[j];
        const d = Math.hypot(c.pos[0] - a.pos[0], c.pos[1] - a.pos[1], c.pos[2] - a.pos[2]);
        pe -= (G * a.mass * c.mass) / Math.max(d, 1);
      }
    }
    return ke + pe;
  }
}

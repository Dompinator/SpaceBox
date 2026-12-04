// Owns simulated time and drives the integrator. No rendering or DOM code here,
// so another solver (for example SPH on the GPU) can be added alongside it.

import { computeAccelerations, stableTimeStep, verletStep } from './gravity.js';
import { updateTemperatures } from './thermal.js';

export class Simulation {
  constructor(store, preset) {
    this.store = store;
    this.preset = preset;
    this.time = 0;
    this.running = false;
    this.rate = 86400;
    this.achievedRate = 0;
    this.limited = false;
    this.attractors = [];    // extra masses, see gravity.js
    this.extra = [];         // bodies that move under gravity but are not in the store (the collision cloud)
    this.onStep = null;      // called after every substep; return true to stop
    this.onAdvance = null;   // called with the time covered by each advance
    this.debris = null;      // DebrisField stepped together with the bodies
    this.budgetMs = Infinity; // wall-clock limit for one advance while debris is active
    this.refresh();
  }

  /** Recompute derived state after bodies are added, removed or edited. */
  refresh() {
    computeAccelerations(this.bodies(), this.attractors);
    updateTemperatures(this.store.bodies);
  }

  /** Everything that moves under gravity. */
  bodies() { return this.extra.length ? [...this.store.bodies, ...this.extra] : this.store.bodies; }

  reset() {
    this.time = 0;
    this.running = false;
    this.attractors = [];
    this.extra = [];
    this.refresh();
  }

  /** Advance by `realSeconds` of wall-clock time at the current rate. */
  update(realSeconds) {
    this.limited = false;
    if (!this.running) { this.achievedRate = 0; return; }
    const target = realSeconds * this.rate;
    const done = this.advance(target);
    this.limited = this.running && done < target * 0.999;
    this.achievedRate = realSeconds > 0 ? done / realSeconds : 0;
  }

  /** Advance up to `seconds` of simulated time. Returns the time advanced. */
  advance(seconds) {
    const bodies = this.bodies();
    let remaining = seconds;
    const start = this.debris?.items.length ? performance.now() : null;
    for (let n = 0; n < this.preset.maxSubstepsPerFrame && remaining > 0; n++) {
      // With nothing able to move there is no step limit; time simply passes.
      let dt = Math.min(remaining, stableTimeStep(bodies, this.preset.eta));
      if (this.debris?.items.length) dt = Math.min(dt, this.debris.timeStep(bodies));
      verletStep(bodies, dt, this.attractors);
      this.debris?.step(dt, bodies);
      remaining -= dt;
      this.time += dt;
      if (this.onStep?.(dt) === true) break;
      if (start !== null && performance.now() - start > this.budgetMs) break;
    }
    for (const b of this.store.bodies) b.rotationAngle = (b.rotationAngle + b.spinRate * (seconds - remaining)) % (2 * Math.PI);
    updateTemperatures(this.store.bodies);
    this.onAdvance?.(seconds - remaining);
    return seconds - remaining;
  }
}

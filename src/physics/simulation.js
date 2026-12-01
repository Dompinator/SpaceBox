// Owns simulated time and drives the integrator. No rendering or DOM code here,
// so another solver (for example SPH on the GPU) can be added alongside it.

import { computeAccelerations, stableTimeStep, verletStep } from './gravity.js';
import { updateTemperatures } from './thermal.js';
import { distance } from './vec3.js';

export class Simulation {
  constructor(store, preset) {
    this.store = store;
    this.preset = preset;
    this.time = 0;
    this.running = false;
    this.rate = 86400;
    this.achievedRate = 0;
    this.limited = false;
    this.touching = new Set();
    this.onStep = null;      // called after every substep
    this.onContact = null;   // called once when two bodies start overlapping
    this.refresh();
  }

  /** Recompute derived state after bodies are added, removed or edited. */
  refresh() {
    computeAccelerations(this.store.bodies);
    updateTemperatures(this.store.bodies);
  }

  reset() {
    this.time = 0;
    this.running = false;
    this.touching.clear();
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
    const bodies = this.store.bodies;
    let remaining = seconds;
    for (let n = 0; n < this.preset.maxSubstepsPerFrame && remaining > 0; n++) {
      // With nothing able to move there is no step limit; time simply passes.
      const dt = Math.min(remaining, stableTimeStep(bodies, this.preset.eta));
      verletStep(bodies, dt);
      remaining -= dt;
      this.time += dt;
      this.onStep?.(dt);
      if (this.checkContacts()) break;
    }
    for (const b of bodies) b.rotationAngle = (b.rotationAngle + b.spinRate * (seconds - remaining)) % (2 * Math.PI);
    updateTemperatures(bodies);
    return seconds - remaining;
  }

  /** Detect new overlaps and pause, since collisions are not simulated yet. */
  checkContacts() {
    const bodies = this.store.bodies;
    let found = false;
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i];
        const b = bodies[j];
        const key = `${a.id}:${b.id}`;
        const overlap = distance(a.position, b.position) < a.radius + b.radius;
        if (!overlap) this.touching.delete(key);
        else if (!this.touching.has(key)) {
          this.touching.add(key);
          this.running = false;
          this.onContact?.(a, b);
          found = true;
        }
      }
    }
    return found;
  }
}

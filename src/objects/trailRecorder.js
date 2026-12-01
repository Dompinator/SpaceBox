// Records where bodies have actually been, relative to their current primary.
import { findPrimaries } from '../physics/orbits.js';
import { sub, distance, length } from '../physics/vec3.js';

export const TRAIL_LENGTH = 720;

export class TrailRecorder {
  constructor(store) {
    this.store = store;
    this.trails = new Map(); // body -> { reference, points, version }
    store.subscribe((event, body) => {
      if (event === 'remove') this.trails.delete(body);
      this.assignReferences();
    });
  }

  /** Cheap enough to call once per frame; resets a trail if its primary changes. */
  assignReferences() {
    const primaries = findPrimaries(this.store.bodies);
    for (const body of this.store.bodies) {
      const reference = primaries.get(body);
      const trail = this.trails.get(body);
      if (!trail) this.trails.set(body, { reference, points: [], version: 0 });
      else if (trail.reference !== reference) {
        trail.reference = reference;
        trail.points.length = 0;
        trail.version++;
      }
    }
  }

  clear(body) {
    const trail = this.trails.get(body);
    if (trail) { trail.points.length = 0; trail.version++; }
  }

  record() {
    for (const [body, trail] of this.trails) {
      if (!trail.reference || body.fixed) continue;
      const point = sub(body.position, trail.reference.position);
      const last = trail.points[trail.points.length - 1];
      // Add a point after roughly 1.5 degrees of arc.
      if (last && distance(point, last) < 0.026 * length(point)) continue;
      trail.points.push(point);
      if (trail.points.length > TRAIL_LENGTH) trail.points.shift();
      trail.version++;
    }
  }
}

// Owns the Three.js scene and keeps it in step with the object store.
import * as THREE from 'three';
import { BodyView } from './bodyView.js';
import { PolyLine } from './lines.js';
import { createStarfield } from './starfield.js';
import { TRAIL_LENGTH } from '../objects/trailRecorder.js';
import { sub } from '../physics/vec3.js';

const TRAIL_COLORS = { star: 0xffc36b, small: 0xc99a7a, medium: 0x6fb6ff, gas: 0xd9c08a };

export class SceneView {
  constructor(store, trails, rig) {
    this.rig = rig;
    this.store = store;
    this.trails = trails;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x010207);
    this.scene.add(new THREE.AmbientLight(0x8899bb, 0.07));
    this.starfield = createStarfield();
    this.scene.add(this.starfield);
    this.views = new Map();
    store.subscribe((event, body) => (event === 'add' ? this.add(body) : this.remove(body)));
    store.bodies.forEach((b) => this.add(b));
  }

  add(body) {
    const view = new BodyView(body);
    const line = new PolyLine(TRAIL_LENGTH + 1, TRAIL_COLORS[body.type], 0.8, { fade: true });
    this.scene.add(view.group, line.object);
    this.views.set(body, { view, line, version: -1 });
  }

  remove(body) {
    const entry = this.views.get(body);
    if (!entry) return;
    entry.view.group.removeFromParent();
    entry.view.dispose();
    entry.line.dispose();
    this.views.delete(body);
  }

  update() {
    const { origin, camera } = this.rig;
    this.starfield.position.copy(camera.position);
    const star = this.store.bodies.find((b) => b.type === 'star');
    for (const [body, entry] of this.views) {
      entry.view.update(origin, camera, star);
      const trail = this.trails.trails.get(body);
      if (!trail?.reference || trail.points.length === 0) {
        entry.line.object.visible = false;
        continue;
      }
      // The last vertex tracks the body, so the trail never lags behind it.
      entry.line.setPoints([...trail.points, sub(body.position, trail.reference.position)]);
      entry.line.place(trail.reference.position, origin);
    }
  }
}

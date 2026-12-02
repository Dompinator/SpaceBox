// Owns the Three.js scene and keeps it in step with the object store.
import * as THREE from 'three';
import { BodyView } from './bodyView.js';
import { PolyLine } from './lines.js';
import { createStarfield } from './starfield.js';
import { ParticleView } from './particles.js';
import { TRAIL_LENGTH } from '../objects/trailRecorder.js';
import { sub } from '../physics/vec3.js';

const TRAIL_COLORS = { star: 0xffc36b, small: 0xc99a7a, medium: 0x6fb6ff, gas: 0xd9c08a, fragment: 0x9a8f88, moon: 0xb8b2aa };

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
    // A viewing light, only used while there is no star to light the scene.
    this.fill = new THREE.DirectionalLight(0xfff4e8, 2.2);
    this.fill.position.set(1, 0.6, 0.5);
    this.scene.add(this.fill);
    this.particles = new ParticleView(this.scene);
    this.views = new Map();
    store.subscribe((event, body) => (event === 'add' ? this.add(body) : this.remove(body)));
    store.bodies.forEach((b) => this.add(b));
  }

  /** Rebuild everything that depends on the graphics profile. */
  applyGraphics() {
    this.starfield.removeFromParent();
    this.starfield.geometry.dispose();
    this.starfield.material.dispose();
    this.starfield.dispose();
    this.starfield = createStarfield();
    this.scene.add(this.starfield);
    const { colors } = this.particles;
    this.particles.dispose();
    this.particles = new ParticleView(this.scene);
    this.particles.colors = colors;
    for (const [body, entry] of this.views) {
      entry.view.group.removeFromParent();
      entry.view.dispose();
      entry.view = new BodyView(body);
      this.scene.add(entry.view.group);
    }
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

  /** Surface colour of a body in a given world direction, or null. */
  sample(body, direction) {
    const view = this.views.get(body)?.view;
    const image = view?.mesh.material.map?.image;
    if (!image) return null;
    view.pixels ??= image.getContext('2d').getImageData(0, 0, image.width, image.height).data;
    view.group.updateMatrixWorld(true);
    const local = new THREE.Vector3(...direction).normalize()
      .applyQuaternion(view.mesh.getWorldQuaternion(new THREE.Quaternion()).invert());
    // Inverse of the SphereGeometry UV mapping.
    const u = (Math.atan2(local.z, -local.x) / (2 * Math.PI) + 1) % 1;
    const v = Math.acos(Math.max(-1, Math.min(1, local.y))) / Math.PI;
    const i = 4 * (Math.min(image.height - 1, Math.floor(v * image.height)) * image.width + Math.min(image.width - 1, Math.floor(u * image.width)));
    return new THREE.Color().setRGB(view.pixels[i] / 255, view.pixels[i + 1] / 255, view.pixels[i + 2] / 255, THREE.SRGBColorSpace);
  }

  update(collisions, debris) {
    const { origin, camera } = this.rig;
    this.starfield.position.copy(camera.position);
    const star = this.store.bodies.find((b) => b.type === 'star');
    this.fill.visible = !star;
    let light = null;
    if (star) {
      const at = collisions.cloud?.position ?? collisions.snapshot?.centre ?? [0, 0, 0];
      const d = sub(star.position, at), len = Math.hypot(...d) || 1;
      light = [d[0] / len, d[1] / len, d[2] / len];
    }
    this.particles.update(collisions, debris, origin, light);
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

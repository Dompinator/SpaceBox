// Draws collision particles and debris. Every dot drawn here is one simulated
// piece of mass at its simulated position.
import * as THREE from 'three';
import { vec3, normalView } from 'three/tsl';
import { METERS_PER_UNIT } from '../config/constants.js';
import { IRON, GAS } from '../physics/sph/eos.js';
import { GRAPHICS } from '../config/settings.js';

const CAPACITY = 24000;
const BASE = [new THREE.Color(0x8a5c46), new THREE.Color(0x9a938c), new THREE.Color(0xc9ab84)];
const GLOW_FROM = 2000;   // kelvin of heating at which material is drawn glowing

function glow(color, kelvin) {
  // Dull red through orange to pale yellow.
  const t = Math.min(1, (kelvin - GLOW_FROM) / 14000);
  return color.setRGB(0.22 + 0.78 * Math.min(1, 2.5 * t), 0.025 + 0.6 * t, 0.005 + 0.28 * t * t);
}

export class ParticleView {
  constructor(scene) {
    this.geometry = new THREE.IcosahedronGeometry(1, GRAPHICS.particleDetail);
    const make = (material) => {
      const mesh = new THREE.InstancedMesh(this.geometry, material, CAPACITY);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    };
    this.cool = make(new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }));
    // Glowing particles light themselves; darker edges keep them readable.
    const glowing = new THREE.MeshBasicNodeMaterial();
    glowing.colorNode = vec3(normalView.z.abs().mul(0.6).add(0.4));
    this.hot = make(glowing);
    this.debris = make(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }));
    this.colors = [];   // by particle id
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
    this.shown = null;
  }

  dispose() {
    for (const mesh of [this.cool, this.hot, this.debris]) {
      mesh.removeFromParent();
      mesh.material.dispose();
      mesh.dispose();
    }
    this.geometry.dispose();
  }

  /** Outer particles take the colour of the surface where they started. */
  paint(added, originals, sample) {
    for (const group of added) {
      const body = originals.get(group.source);
      group.directions.forEach(([x, y, z, depth, material], k) => {
        const surface = depth > 0.78 && body ? sample(body, [x, y, z]) : null;
        this.colors[group.first + k] = surface ?? BASE[material === GAS ? GAS : material === IRON ? IRON : 0];
      });
    }
    this.shown = null;
  }

  put(mesh, index, x, y, z, radius, color) {
    this.dummy.position.set(x, y, z);
    this.dummy.scale.setScalar(radius);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
    mesh.setColorAt(index, color);
  }

  finish(mesh, count) {
    mesh.count = count;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }

  update(collisions, debris, origin) {
    const s = collisions.snapshot;
    // Particle positions only change when the worker replies.
    if (s !== this.shown) {
      this.shown = s;
      let cool = 0, hot = 0;
      for (let i = 0; i < (s?.count ?? 0) && i < CAPACITY; i++) {
        const base = this.colors[s.ids[i]] ?? BASE[0];
        const isHot = s.heat[i] > GLOW_FROM;
        this.put(isHot ? this.hot : this.cool, isHot ? hot++ : cool++,
          s.positions[3 * i] / METERS_PER_UNIT, s.positions[3 * i + 1] / METERS_PER_UNIT, s.positions[3 * i + 2] / METERS_PER_UNIT,
          (0.78 * s.spacing[i]) / METERS_PER_UNIT, isHot ? glow(this.color, s.heat[i]) : base);
      }
      this.finish(this.cool, cool);
      this.finish(this.hot, hot);
    }
    if (s) {
      const c = collisions.cloud.position;
      for (const mesh of [this.cool, this.hot]) {
        mesh.position.set((c[0] - origin[0]) / METERS_PER_UNIT, (c[1] - origin[1]) / METERS_PER_UNIT, (c[2] - origin[2]) / METERS_PER_UNIT);
      }
    }
    const n = Math.min(debris.items.length, CAPACITY);
    for (let i = 0; i < n; i++) {
      const d = debris.items[i];
      // Size of a solid piece with this mass at rock density.
      const radius = Math.cbrt(d.mass / (4.19 * 3000)) / METERS_PER_UNIT;
      this.put(this.debris, i,
        (d.position[0] - origin[0]) / METERS_PER_UNIT, (d.position[1] - origin[1]) / METERS_PER_UNIT, (d.position[2] - origin[2]) / METERS_PER_UNIT,
        radius, BASE[d.material]);
    }
    this.finish(this.debris, n);
  }
}

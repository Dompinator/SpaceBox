// Draws collision particles and debris. Every dot drawn here is one simulated
// piece of mass at its simulated position.
import * as THREE from 'three';
import { vec3, normalView, instancedBufferAttribute, uniform } from 'three/tsl';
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

// Average the surface colour around a direction, so neighbouring particles
// blend into each other instead of showing one flat patch each.
const OFFSETS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const sum = new THREE.Color();
function smoothSample(sample, body, [x, y, z]) {
  const centre = sample(body, [x, y, z]);
  if (!centre) return null;
  sum.copy(centre);
  let n = 1;
  for (const [a, b, c] of OFFSETS) {
    const colour = sample(body, [x + 0.12 * a, y + 0.12 * b, z + 0.12 * c]);
    if (colour) { sum.add(colour); n++; }
  }
  return sum.multiplyScalar(1 / n).clone();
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
    // Every particle is lit as a point on a smooth ball around the centre of the
    // body it came from, so overlapping particles read as one continuous surface.
    this.normals = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
    this.sun = uniform(new THREE.Vector3(1, 0, 0));
    this.ambient = uniform(0.05);
    const smooth = new THREE.MeshBasicNodeMaterial();
    const normal = instancedBufferAttribute(this.normals);
    const lambert = normal.dot(this.sun).max(0).mul(0.85).add(this.ambient);
    smooth.colorNode = vec3(lambert);   // instance colour is multiplied in by the material
    this.cool = make(smooth);
    this.groupOf = [];   // particle id -> index of the body group it came from
    this.centres = [];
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
    added.forEach((group, g) => {
      const body = originals.get(group.source);
      group.directions.forEach(([x, y, z, depth, material], k) => {
        const surface = depth > 0.78 && body ? smoothSample(sample, body, [x, y, z]) : null;
        this.colors[group.first + k] = surface ?? BASE[material === GAS ? GAS : material === IRON ? IRON : 0];
        this.groupOf[group.first + k] = g;
      });
    });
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

  /** `light` is the world direction towards the star, or null. */
  update(collisions, debris, origin, light = null) {
    if (light) { this.sun.value.set(light[0], light[1], light[2]); this.ambient.value = 0.05; } else { this.sun.value.set(0.7, 0.4, 0.6).normalize(); this.ambient.value = 0.1; }
    const s = collisions.snapshot;
    // Particle positions only change when the worker replies.
    if (s !== this.shown) {
      this.shown = s;
      let cool = 0, hot = 0;
      // Centre of each source body's particles; they are lit as one ball.
      const sums = [];
      const count = Math.min(s?.count ?? 0, CAPACITY);
      for (let i = 0; i < count; i++) {
        const g = this.groupOf[s.ids[i]] ?? 0;
        const c = (sums[g] ??= [0, 0, 0, 0]);
        c[0] += s.positions[3 * i]; c[1] += s.positions[3 * i + 1]; c[2] += s.positions[3 * i + 2]; c[3]++;
      }
      for (let i = 0; i < count; i++) {
        const base = this.colors[s.ids[i]] ?? BASE[0];
        const isHot = s.heat[i] > GLOW_FROM;
        if (!isHot) {
          const c = sums[this.groupOf[s.ids[i]] ?? 0];
          const nx = s.positions[3 * i] - c[0] / c[3], ny = s.positions[3 * i + 1] - c[1] / c[3], nz = s.positions[3 * i + 2] - c[2] / c[3];
          const len = Math.hypot(nx, ny, nz) || 1;
          this.normals.setXYZ(cool, nx / len, ny / len, nz / len);
        }
        this.put(isHot ? this.hot : this.cool, isHot ? hot++ : cool++,
          s.positions[3 * i] / METERS_PER_UNIT, s.positions[3 * i + 1] / METERS_PER_UNIT, s.positions[3 * i + 2] / METERS_PER_UNIT,
          (1.0 * s.spacing[i]) / METERS_PER_UNIT, isHot ? glow(this.color, s.heat[i]) : base);
      }
      this.normals.needsUpdate = true;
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

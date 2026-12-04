// Draws collision particles and debris. Every dot drawn here is one simulated
// piece of mass at its simulated position.
import * as THREE from 'three';
import { vec3, vec2, float, normalView, instancedBufferAttribute, uniform, positionLocal, texture, atan, acos, fract } from 'three/tsl';
import { setLight } from './particleMaterial.js';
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
    // Solid particles are drawn one mesh per source body. Each pixel looks up the
    // body's own surface texture at the place that pixel started from, and is lit
    // as a point on a smooth ball, so the particles read as the planet itself.
    this.sun = uniform(new THREE.Vector3(1, 0, 0));
    this.ambient = uniform(0.05);
    this.groups = [];     // per source body: { mesh, centre, centroid, count }
    this.p0 = [];         // particle id -> [x, y, z] start position in the texture frame, in body radii
    this.groupOf = [];    // particle id -> group index
    this.scene = scene;
    // Glowing particles light themselves; darker edges keep them readable.
    const glowing = new THREE.MeshBasicNodeMaterial();
    glowing.colorNode = vec3(normalView.z.abs().mul(0.6).add(0.4));
    this.hot = make(glowing);
    this.debris = make(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }));
    this.colors = [];   // by particle id
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
    this.shown = null;
    this.warmUp();
  }

  dispose() {
    this.clearGroups();
    for (const mesh of [this.hot, this.debris]) {
      mesh.removeFromParent();
      mesh.material.dispose();
      mesh.dispose();
    }
    this.geometry.dispose();
  }

  groupMaterial(map, centre, start, centroid, radius) {
    const material = new THREE.MeshBasicNodeMaterial();
    const normal = positionLocal.sub(centroid).normalize();
    const light = normal.dot(this.sun).max(0).mul(0.85).add(this.ambient);
    if (map) {
      // positionLocal is this pixel's place in the mesh; subtracting the particle's
      // centre leaves the offset inside the particle, which carries over to the texture.
      const direction = instancedBufferAttribute(start).add(positionLocal.sub(instancedBufferAttribute(centre)).div(radius)).normalize();
      const u = fract(atan(direction.z, direction.x.negate()).div(2 * Math.PI).add(1));
      const v = acos(direction.y.clamp(-1, 1)).div(Math.PI);
      material.colorNode = texture(map, vec2(u, float(1).sub(v))).level(0).rgb.mul(light);
    } else material.colorNode = vec3(0.55).mul(light);
    return material;
  }

  /**
   * Shaders compile the first time something is drawn, which would stall the
   * frame a collision starts. Draw one invisible instance of each kind up front.
   */
  warmUp() {
    const flat = new THREE.Matrix4().makeScale(0, 0, 0);
    const map = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    map.needsUpdate = true;
    const one = (a) => new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
    const material = this.groupMaterial(map, one(), one(), uniform(new THREE.Vector3()), float(1));
    const mesh = new THREE.InstancedMesh(this.geometry, material, 1);
    mesh.setMatrixAt(0, flat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.warm = [mesh];
    for (const m of [this.hot, this.debris]) { m.setMatrixAt(0, flat); m.setColorAt(0, this.color); m.count = 1; m.visible = true; this.warm.push(m); }
    this.warmFrames = 3;
  }

  clearGroups() {
    for (const g of this.groups) { g.mesh.removeFromParent(); g.mesh.material.dispose(); g.mesh.dispose(); }
    this.groups = [];
  }

  /** Make a mesh for each body that has just turned into particles. */
  paint(added, originals, view) {
    for (const group of added) {
      const body = originals.get(group.source);
      const map = body ? view.textureOf(body) : null;
      const n = group.directions.length;
      const g = this.groups.length;
      const centre = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      const start = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      const centroid = uniform(new THREE.Vector3());
      const radius = float(body ? body.radius / METERS_PER_UNIT : 1);
      const toLocal = body ? view.localizer(body) : (d) => d;
      group.directions.forEach(([x, y, z, depth, material], k) => {
        const local = toLocal([x, y, z]);
        const r = Math.hypot(...local) || 1;
        // Position in body radii, in the frame the texture is laid out in.
        const scale = (body ? depth : 1) / r;
        this.p0[group.first + k] = [local[0] * scale, local[1] * scale, local[2] * scale];
        this.groupOf[group.first + k] = g;
        this.colors[group.first + k] = BASE[material === GAS ? GAS : material === IRON ? IRON : 0];
      });
      const material = this.groupMaterial(map, centre, start, centroid, radius);
      const mesh = new THREE.InstancedMesh(this.geometry, material, n);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      this.scene.add(mesh);
      this.groups.push({ mesh, centre, start, centroid, n });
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

  /** `light` is the world direction towards the star, or null. */
  update(collisions, debris, origin, light = null) {
    setLight(this.sun, this.ambient, light);
    if (this.warmFrames > 0) {
      if (--this.warmFrames > 0) return;
      this.warm[0].removeFromParent(); this.warm[0].material.dispose(); this.warm[0].dispose();
      for (const m of this.warm.slice(1)) { m.count = 0; m.visible = false; }
    }
    const s = collisions.snapshot;
    if (!s && this.groups.length) this.clearGroups();
    // Particle positions only change when the worker replies.
    if (s !== this.shown) {
      this.shown = s;
      let hot = 0;
      const count = Math.min(s?.count ?? 0, CAPACITY);
      const used = this.groups.map(() => 0);
      const sums = this.groups.map(() => [0, 0, 0, 0]);
      for (let i = 0; i < count; i++) {
        const c = sums[this.groupOf[s.ids[i]] ?? 0];
        if (!c) continue;
        c[0] += s.positions[3 * i]; c[1] += s.positions[3 * i + 1]; c[2] += s.positions[3 * i + 2]; c[3]++;
      }
      this.groups.forEach((g, k) => {
        const c = sums[k];
        if (c[3]) g.centroid.value.set(c[0] / c[3] / METERS_PER_UNIT, c[1] / c[3] / METERS_PER_UNIT, c[2] / c[3] / METERS_PER_UNIT);
      });
      for (let i = 0; i < count; i++) {
        const isHot = s.heat[i] > GLOW_FROM;
        const x = s.positions[3 * i] / METERS_PER_UNIT, y = s.positions[3 * i + 1] / METERS_PER_UNIT, z = s.positions[3 * i + 2] / METERS_PER_UNIT;
        const radius = s.spacing[i] / METERS_PER_UNIT;
        const g = this.groups[this.groupOf[s.ids[i]] ?? 0];
        if (isHot || !g) { this.put(this.hot, hot++, x, y, z, radius, glow(this.color, s.heat[i])); continue; }
        const k = used[this.groups.indexOf(g)]++;
        this.dummy.position.set(x, y, z);
        this.dummy.scale.setScalar(radius);
        this.dummy.updateMatrix();
        g.mesh.setMatrixAt(k, this.dummy.matrix);
        g.centre.setXYZ(k, x, y, z);
        const p = this.p0[s.ids[i]] ?? [0, 0, 0];
        g.start.setXYZ(k, p[0], p[1], p[2]);
      }
      this.groups.forEach((g, k) => {
        g.mesh.count = used[k];
        g.mesh.visible = used[k] > 0;
        g.mesh.instanceMatrix.needsUpdate = true;
        g.centre.needsUpdate = true;
        g.start.needsUpdate = true;
      });
      this.finish(this.hot, hot);
    }
    if (s) {
      const c = collisions.cloud.position;
      for (const mesh of [this.hot, ...this.groups.map((g) => g.mesh)]) {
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

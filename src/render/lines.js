// Polylines in simulation coordinates, stored relative to an anchor so that
// 32-bit vertex precision is never spent on large offsets.
import * as THREE from 'three';
import { METERS_PER_UNIT } from '../config/constants.js';

export class PolyLine {
  constructor(capacity, color, opacity, { fade = false } = {}) {
    this.capacity = capacity;
    this.fade = fade;
    this.base = new THREE.Color(color);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(capacity * 3), 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(capacity * 3), 3));
    const material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
    this.object = new THREE.Line(this.geometry, material);
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  setPoints(points) {
    const n = Math.min(points.length, this.capacity);
    const position = this.geometry.attributes.position;
    const colors = this.geometry.attributes.color;
    for (let i = 0; i < n; i++) {
      const p = points[i];
      position.setXYZ(i, p[0] / METERS_PER_UNIT, p[1] / METERS_PER_UNIT, p[2] / METERS_PER_UNIT);
      const k = this.fade ? (i / Math.max(1, n - 1)) ** 1.5 : 1;
      colors.setXYZ(i, this.base.r * k, this.base.g * k, this.base.b * k);
    }
    position.needsUpdate = true;
    colors.needsUpdate = true;
    this.geometry.setDrawRange(0, n);
    this.count = n;
  }

  /** Place the line's local origin at `anchor` (simulation metres). */
  place(anchor, origin) {
    this.object.position.set(
      (anchor[0] - origin[0]) / METERS_PER_UNIT,
      (anchor[1] - origin[1]) / METERS_PER_UNIT,
      (anchor[2] - origin[2]) / METERS_PER_UNIT,
    );
    this.object.visible = this.count > 1;
  }

  dispose() {
    this.object.removeFromParent();
    this.geometry.dispose();
    this.object.material.dispose();
  }
}

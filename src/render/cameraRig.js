// Orbit camera with a floating origin: the focused body is always at (0,0,0) in
// the scene, which keeps precision good at astronomical distances.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { METERS_PER_UNIT } from '../config/constants.js';

export class CameraRig {
  constructor(domElement, aspect) {
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 1e9);
    this.camera.position.set(0, 270000, 210000);
    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.zoomSpeed = 3;
    this.controls.maxDistance = 6e6;
    this.target = null;
    this.origin = [0, 0, 0];      // simulation position drawn at the scene origin
    this.goalDistance = null;
    domElement.addEventListener('wheel', () => { this.goalDistance = null; }, { passive: true });
    domElement.addEventListener('pointerdown', () => { this.goalDistance = null; });
  }

  /** Follow `body`, keeping the view where it is at the moment of switching. */
  focus(body, { zoom = true } = {}) {
    // Re-express the camera relative to the new origin, then look at the body.
    const offset = this.camera.position.clone().sub(this.controls.target);
    this.controls.target.set(0, 0, 0);
    this.camera.position.copy(offset);
    this.target = body;
    this.origin = [...body.position];
    const radius = body.radius / METERS_PER_UNIT;
    this.goalDistance = zoom ? radius * ({ star: 8, cloud: 9 }[body.type] ?? 5) : null;
  }

  /** Look at empty space around the origin from the given distance (units). */
  home(distance) {
    this.target = null;
    this.origin = [0, 0, 0];
    this.goalDistance = null;
    this.controls.target.set(0, 0, 0);
    this.camera.position.set(0, 0.79, 0.61).multiplyScalar(distance);
  }

  /** Stop following, for example when the focused body is deleted. */
  release() {
    this.target = null;
  }

  update(dt) {
    if (this.target) this.origin = [...this.target.position];
    const offset = this.camera.position.clone().sub(this.controls.target);
    if (this.goalDistance !== null) {
      // Ease in logarithmic space: zooms span many orders of magnitude.
      const current = offset.length();
      const next = current * (this.goalDistance / current) ** Math.min(1, dt * 5);
      this.camera.position.copy(this.controls.target).add(offset.setLength(next));
      if (Math.abs(next / this.goalDistance - 1) < 0.01) this.goalDistance = null;
    }
    // A particle cloud has no surface, and its size keeps changing.
    this.controls.minDistance = this.target && this.target.type !== 'cloud' ? (this.target.radius / METERS_PER_UNIT) * 1.4 : 1;
    this.controls.update();
    const distance = this.camera.position.distanceTo(this.controls.target);
    this.camera.near = Math.max(0.05, distance * 1e-3);
    this.camera.far = 2e8;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Screen position and apparent radius (CSS px) of a body. */
  project(body, width, height) {
    const v = new THREE.Vector3(
      (body.position[0] - this.origin[0]) / METERS_PER_UNIT,
      (body.position[1] - this.origin[1]) / METERS_PER_UNIT,
      (body.position[2] - this.origin[2]) / METERS_PER_UNIT,
    );
    const distance = v.distanceTo(this.camera.position);
    v.project(this.camera);
    const focal = height / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    return {
      x: ((v.x + 1) / 2) * width,
      y: ((1 - v.y) / 2) * height,
      visible: v.z > -1 && v.z < 1,
      radius: (body.radius / METERS_PER_UNIT / distance) * focal,
      distance,
    };
  }

  /** Where the pointer ray meets the horizontal plane at height `planeY` (m). */
  pointOnPlane(x, y, width, height, planeY) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(planeY - this.origin[1]) / METERS_PER_UNIT);
    // Nearly edge-on views give wildly inaccurate positions, so reject them.
    if (Math.abs(ray.ray.direction.y) < 0.03) return null;
    const hit = ray.ray.intersectPlane(plane, new THREE.Vector3());
    if (!hit) return null;
    return [hit.x * METERS_PER_UNIT + this.origin[0], planeY, hit.z * METERS_PER_UNIT + this.origin[2]];
  }
}

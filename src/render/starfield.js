// Background sky: stars and a faint galactic band. It follows the camera, so it
// is effectively infinitely far away. These are decoration, not simulated.
import * as THREE from 'three';
import { GRAPHICS } from '../config/settings.js';
import { createRandom } from '../objects/random.js';

const RADIUS = 5e7;

export function createStarfield() {
  const rng = createRandom(2024);
  const galacticTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.05, 0, 0.45));
  const count = GRAPHICS.starCount;
  // Small triangles facing the centre. (WebGPU point primitives are fixed at 1px.)
  const geometry = new THREE.CircleGeometry(1, 6);
  const material = new THREE.MeshBasicMaterial({ depthWrite: false, depthTest: false, toneMapped: false });
  const stars = new THREE.InstancedMesh(geometry, material, count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const tints = [0xaac4ff, 0xdde6ff, 0xffffff, 0xffffff, 0xfff0d8, 0xffd9ad];
  for (let i = 0; i < count; i++) {
    const inBand = i < count * 0.45;
    const height = inBand ? (rng.next() - rng.next()) * (rng.next() * 0.35) : rng.range(-1, 1);
    const angle = rng.range(0, Math.PI * 2);
    const ring = Math.sqrt(1 - height * height);
    dummy.position.set(ring * Math.cos(angle), height, ring * Math.sin(angle));
    if (inBand) dummy.position.applyQuaternion(galacticTilt);
    dummy.position.multiplyScalar(RADIUS);
    dummy.lookAt(0, 0, 0);
    const brightness = rng.next() ** 5;
    dummy.scale.setScalar(RADIUS * (0.00045 + 0.0011 * brightness));
    dummy.updateMatrix();
    stars.setMatrixAt(i, dummy.matrix);
    color.setHex(rng.pick(tints)).multiplyScalar(0.16 + 0.84 * brightness);
    stars.setColorAt(i, color);
  }
  stars.frustumCulled = false;
  stars.renderOrder = -10;
  return stars;
}

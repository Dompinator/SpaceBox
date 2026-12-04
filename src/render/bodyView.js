// Visual representation of one body. Reads simulation state, never changes it.
import * as THREE from 'three';
import { color, normalView, positionViewDirection, positionLocal, uniform, float } from 'three/tsl';
import { METERS_PER_UNIT } from '../config/constants.js';
import { GRAPHICS } from '../config/settings.js';
import { createSurfaceTexture, createGlowTexture, blackbody } from './textures.js';
import { setLight } from './particleMaterial.js';

const spheres = new Map();
function sphere() {
  const n = GRAPHICS.sphereSegments;
  if (!spheres.has(n)) spheres.set(n, new THREE.SphereGeometry(1, n, n / 2));
  return spheres.get(n);
}
let glowTexture;

function atmosphere(body, sunDirection) {
  const tint = body.type === 'gas' ? 0xd8c6a8 : 0x5b9dff;
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending });
  // The back faces of a slightly larger shell: brightest next to the planet's
  // edge, fading outwards, and only on the sunlit side.
  const rim = normalView.dot(positionViewDirection).abs().div(0.36).clamp(0, 1).pow(float(2));
  // The shell is never rotated, so local direction equals the outward normal.
  // (normalWorld would be flipped on back faces.)
  const day = positionLocal.normalize().dot(sunDirection).add(0.25).clamp(0, 1);
  material.colorNode = color(tint);
  material.opacityNode = rim.mul(day).mul(0.8);
  const mesh = new THREE.Mesh(sphere(), material);
  mesh.scale.setScalar(body.type === 'gas' ? 1.04 : 1.07);
  return mesh;
}

export class BodyView {
  constructor(body) {
    this.body = body;
    this.group = new THREE.Group();   // position and radius
    this.tilt = new THREE.Group();    // axial tilt
    if (body.spinAxis) this.tilt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...body.spinAxis));
    else this.tilt.rotation.z = body.axialTilt;
    const map = createSurfaceTexture(body);
    const material = body.type === 'star'
      ? new THREE.MeshBasicMaterial({ map })
      : new THREE.MeshStandardMaterial({ map, roughness: body.type === 'gas' ? 1 : 0.9, metalness: 0 });
    // Molten rock glows.
    if (body.type !== 'star' && body.type !== 'gas' && body.temperature > 900) {
      material.emissive = new THREE.Color(0x884422);
      material.emissiveMap = map;
    }
    this.mesh = new THREE.Mesh(sphere(), material);
    this.tilt.add(this.mesh);
    this.group.add(this.tilt);

    this.sun = uniform(new THREE.Vector3(1, 0, 0));
    this.ambient = uniform(0.1);
    this.q = new THREE.Quaternion();

    if (body.type === 'star') {
      // decay 0: no inverse-square dimming, so distant worlds remain visible.
      const tint = new THREE.Color(...blackbody(body.temperature));
      tint.lerp(new THREE.Color(1, 1, 1), 0.35);
      this.light = new THREE.PointLight(tint, 2.6, 0, 0);
      glowTexture ??= createGlowTexture();
      this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: tint, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.group.add(this.light, this.glow);
    } else if (body.hasAtmosphere && GRAPHICS.atmospheres) {
      this.sunDirection = this.sun;
      this.group.add(atmosphere(body, this.sunDirection));
    }
  }

  update(origin, camera, star) {
    const p = this.body.position;
    this.group.position.set(
      (p[0] - origin[0]) / METERS_PER_UNIT,
      (p[1] - origin[1]) / METERS_PER_UNIT,
      (p[2] - origin[2]) / METERS_PER_UNIT,
    );
    const radius = this.body.radius / METERS_PER_UNIT;
    this.group.scale.setScalar(radius);
    this.mesh.rotation.y = this.body.rotationAngle;
    // Handed to the collision code so particles start in the orientation shown.
    this.tilt.updateMatrixWorld(true);
    this.mesh.updateMatrixWorld(true);
    this.mesh.getWorldQuaternion(this.q);
    this.body.orientation = [this.q.x, this.q.y, this.q.z, this.q.w];
    if (this.glow) {
      // Keep the glare visible when the disc itself is tiny.
      const distance = camera.position.distanceTo(this.group.position);
      this.glow.scale.setScalar(Math.max(7, (distance * 0.06) / radius));
    }
    if (star && star !== this.body) {
      this.sun.value.set(star.position[0] - p[0], star.position[1] - p[1], star.position[2] - p[2]).normalize();
      this.ambient.value = 0.05;
    } else if (this.body.type !== 'star') setLight(this.sun, this.ambient, null);
  }

  /** Surface colour at a direction in the body's own frame, averaged with its surroundings. */
  colourAt(direction, blend = 0.12) {
    const image = this.mesh.material.map?.image;
    if (!image?.getContext) return null;
    this.pixels ??= image.getContext('2d').getImageData(0, 0, image.width, image.height).data;
    const pick = (x, y, z) => {
      const len = Math.hypot(x, y, z) || 1;
      const u = (Math.atan2(z / len, -x / len) / (2 * Math.PI) + 1) % 1;
      const v = Math.acos(Math.max(-1, Math.min(1, y / len))) / Math.PI;
      const i = 4 * (Math.min(image.height - 1, Math.floor(v * image.height)) * image.width + Math.min(image.width - 1, Math.floor(u * image.width)));
      return [this.pixels[i], this.pixels[i + 1], this.pixels[i + 2]];
    };
    const length = Math.hypot(...direction) || 1;
    const [x, y, z] = direction.map((v) => v / length);
    const taps = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const sum = [0, 0, 0];
    for (const [a, b, c] of taps) {
      const px = pick(x + blend * a, y + blend * b, z + blend * c);
      for (let k = 0; k < 3; k++) sum[k] += px[k];
    }
    return new THREE.Color().setRGB(sum[0] / 1785, sum[1] / 1785, sum[2] / 1785, THREE.SRGBColorSpace);
  }

  dispose() {
    this.group.traverse((o) => {
      if (!o.material) return;
      if (o.material.map && o.material.map !== glowTexture) o.material.map.dispose();
      o.material.dispose();
    });
  }
}

// Visual representation of one body. Reads simulation state, never changes it.
import * as THREE from 'three';
import { color, normalView, positionViewDirection, positionLocal, uniform, float } from 'three/tsl';
import { METERS_PER_UNIT } from '../config/constants.js';
import { GRAPHICS } from '../config/settings.js';
import { createSurfaceTexture, createGlowTexture } from './textures.js';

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

    if (body.type === 'star') {
      // decay 0: no inverse-square dimming, so distant worlds remain visible.
      this.light = new THREE.PointLight(0xfff2e0, 2.6, 0, 0);
      glowTexture ??= createGlowTexture();
      this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.group.add(this.light, this.glow);
    } else if (body.hasAtmosphere && GRAPHICS.atmospheres) {
      this.sunDirection = uniform(new THREE.Vector3(1, 0, 0));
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
    if (this.glow) {
      // Keep the glare visible when the disc itself is tiny.
      const distance = camera.position.distanceTo(this.group.position);
      this.glow.scale.setScalar(Math.max(7, (distance * 0.06) / radius));
    }
    if (this.sunDirection && star) {
      this.sunDirection.value.set(star.position[0] - p[0], star.position[1] - p[1], star.position[2] - p[2]).normalize();
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (!o.material) return;
      if (o.material.map && o.material.map !== glowTexture) o.material.map.dispose();
      o.material.dispose();
    });
  }
}

import * as THREE from 'three';
import { RENDER_SCALE as S } from '../sim/constants';
import type { ParticleSwarm } from '../sim/particles';
import type { CollisionEvent } from '../sim/types';
import { createParticleTexture } from './textures';

interface Shockwave {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  flashMesh: THREE.Mesh;
  flashMat: THREE.MeshBasicMaterial;
  worldPos: [number, number, number];
  worldVel: [number, number, number];
  baseScale: number;
  age: number;
  life: number;
}

const MAX_SWARM_RENDER = 7500;

/**
 * Renders both transient impact shockwave rings/flashes AND the entire
 * real SI N-body gravitating ParticleSwarm with blackbody thermal emission.
 */
export class CollisionEffectsManager {
  private scene: THREE.Scene;
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;
  private pointsGeo: THREE.BufferGeometry;
  private points: THREE.Points;
  private particleTex: THREE.CanvasTexture;
  private shockwaves: Shockwave[] = [];
  private ringGeo: THREE.RingGeometry;
  private sphereGeo: THREE.SphereGeometry;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.positions = new Float32Array(MAX_SWARM_RENDER * 3);
    this.colors = new Float32Array(MAX_SWARM_RENDER * 3);
    this.sizes = new Float32Array(MAX_SWARM_RENDER);

    this.pointsGeo = new THREE.BufferGeometry();
    this.pointsGeo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.pointsGeo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.pointsGeo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.pointsGeo.setDrawRange(0, 0);

    this.particleTex = createParticleTexture();

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.particleTex },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      },
      vertexShader: `
        attribute float aSize;
        varying vec3 vColor;
        uniform float uPixelRatio;
        void main() {
          vColor = color;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * uPixelRatio * (420.0 / max(-mvPosition.z, 1.0)), 1.6, 22.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          if (tex.a < 0.06) discard;
          gl_FragColor = vec4(vColor * tex.rgb, tex.a * 0.92);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexColors: true,
    });

    this.points = new THREE.Points(this.pointsGeo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
    scene.add(this.points);

    this.ringGeo = new THREE.RingGeometry(0.68, 1.0, 48);
    this.sphereGeo = new THREE.SphereGeometry(1, 24, 16);
  }

  spawnShockwave(ev: CollisionEvent): void {
    const [px, py, pz] = ev.pos;
    const [nx, ny, nz] = ev.normal;
    const [vx, vy, vz] = ev.velCenter;

    const isBig =
      ev.regime === 'supercatastrophic' ||
      ev.regime === 'disruption' ||
      ev.regime === 'absorption';
    const shockColor =
      ev.regime === 'tidal_shred'
        ? 0x7dd3fc
        : ev.regime === 'absorption'
        ? 0xfef08a
        : 0xff8c38;

    const ringMat = new THREE.MeshBasicMaterial({
      color: shockColor,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(this.ringGeo, ringMat);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(nx, ny, nz).normalize()
    );
    ringMesh.quaternion.copy(quat);
    ringMesh.renderOrder = 9;

    const flashMat = new THREE.MeshBasicMaterial({
      color: ev.regime === 'tidal_shred' ? 0xbae6fd : 0xfff5d6,
      transparent: true,
      opacity: isBig ? 0.95 : 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flashMesh = new THREE.Mesh(this.sphereGeo, flashMat);
    flashMesh.renderOrder = 9;

    this.scene.add(ringMesh, flashMesh);

    this.shockwaves.push({
      mesh: ringMesh,
      mat: ringMat,
      flashMesh,
      flashMat,
      worldPos: [px, py, pz],
      worldVel: [vx, vy, vz],
      baseScale: ev.radiusScale * S,
      age: 0,
      life: isBig ? 2.4 : 1.6,
    });
  }

  update(
    realDt: number,
    simDt: number,
    origin: readonly number[],
    swarm: ParticleSwarm
  ): void {
    // 1. Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += realDt;
      const t = sw.age / sw.life;
      if (t >= 1) {
        this.scene.remove(sw.mesh, sw.flashMesh);
        sw.mat.dispose();
        sw.flashMat.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }

      sw.worldPos[0] += sw.worldVel[0] * simDt;
      sw.worldPos[1] += sw.worldVel[1] * simDt;
      sw.worldPos[2] += sw.worldVel[2] * simDt;

      const rx = (sw.worldPos[0] - origin[0]) * S;
      const ry = (sw.worldPos[1] - origin[1]) * S;
      const rz = (sw.worldPos[2] - origin[2]) * S;

      const easeOut = 1 - Math.pow(1 - t, 3);
      sw.mesh.position.set(rx, ry, rz);
      sw.mesh.scale.setScalar(sw.baseScale * (0.4 + easeOut * 4.4));
      sw.mat.opacity = Math.max(0, (1 - t) * 0.85);

      sw.flashMesh.position.set(rx, ry, rz);
      sw.flashMesh.scale.setScalar(sw.baseScale * (0.55 + easeOut * 1.45));
      sw.flashMat.opacity = Math.max(0, Math.pow(1 - t, 2.2) * 0.9);
    }

    // 2. Sync physical N-body ParticleSwarm to GPU buffers with blackbody emission
    let drawCount = 0;
    const cap = Math.min(swarm.capacity, MAX_SWARM_RENDER);

    for (let i = 0; i < cap; i++) {
      if (!swarm.alive[i]) continue;

      const i3 = drawCount * 3;
      this.positions[i3] = (swarm.px[i] - origin[0]) * S;
      this.positions[i3 + 1] = (swarm.py[i] - origin[1]) * S;
      this.positions[i3 + 2] = (swarm.pz[i] - origin[2]) * S;

      const T = swarm.temp[i];
      const br = swarm.baseR[i];
      const bg = swarm.baseG[i];
      const bb = swarm.baseB[i];

      if (T > 700) {
        // HDR Blackbody radiation curve blended over rock albedo so hot ejecta glow with Bloom
        const h = Math.min(1.8, (T - 700) / 2600);
        const rEmit = 0.8 + h * 1.1;
        const gEmit = Math.max(0.06, Math.pow(Math.min(1.4, h), 1.4) * 1.15);
        const bEmit = Math.max(0.01, Math.pow(Math.max(0, h - 0.35), 1.8) * 1.4);
        const mix = Math.min(1, (T - 700) / 900);
        this.colors[i3] = br * (1 - mix) + rEmit * mix;
        this.colors[i3 + 1] = bg * (1 - mix) + gEmit * mix;
        this.colors[i3 + 2] = bb * (1 - mix) + bEmit * mix;
      } else {
        // Cooled rock/ice orbital debris remains visibly lit
        this.colors[i3] = Math.max(0.28, br * 0.85);
        this.colors[i3 + 1] = Math.max(0.26, bg * 0.85);
        this.colors[i3 + 2] = Math.max(0.25, bb * 0.85);
      }

      this.sizes[drawCount] = Math.max(2.0, swarm.sizeScale[i] * S * 1.8);
      drawCount++;
    }

    this.pointsGeo.setDrawRange(0, drawCount);
    this.pointsGeo.attributes.position.needsUpdate = true;
    this.pointsGeo.attributes.color.needsUpdate = true;
    this.pointsGeo.attributes.aSize.needsUpdate = true;
  }

  clear(): void {
    this.pointsGeo.setDrawRange(0, 0);
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh, sw.flashMesh);
      sw.mat.dispose();
      sw.flashMat.dispose();
    }
    this.shockwaves = [];
  }

  dispose(): void {
    this.clear();
    this.scene.remove(this.points);
    this.pointsGeo.dispose();
    (this.points.material as THREE.Material).dispose();
    this.particleTex.dispose();
    this.ringGeo.dispose();
    this.sphereGeo.dispose();
  }
}

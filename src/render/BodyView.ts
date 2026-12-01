import * as THREE from 'three';
import type { Body } from '../sim/body';
import { RENDER_SCALE as S } from '../sim/constants';
import type { GraphicsPreset } from '../sim/types';
import {
  applyThermalMagmaShader,
  createAccretionDiskMaterial,
  createAtmosphereMaterial,
  createPlanetaryRingMaterial,
  createStarMaterial,
} from './shaders';
import {
  type BodyTextureSet,
  createMarkerTexture,
  createSoftGlowTexture,
  generateBodyTextures,
} from './textures';

const MAX_TRAIL = 480;

let sharedMarkerTex: THREE.CanvasTexture | null = null;
let sharedCoronaTex: THREE.CanvasTexture | null = null;

// Pre-allocated scratch helpers (zero GC in render loop)
const _vSun = new THREE.Vector3();
const _vLocalSun = new THREE.Vector3();
const _invMat = new THREE.Matrix4();

function displaceAsteroidGeometry(geo: THREE.BufferGeometry, seed: number): void {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = Math.sin(x * 3.1 + seed * 0.13) * Math.cos(y * 2.7 - seed * 0.07) * Math.sin(z * 3.4 + seed * 0.19);
    const n2 = Math.sin(x * 7.2 - y * 5.8 + z * 6.1 + seed) * 0.09;
    const scale = 1 + n1 * 0.24 + n2;
    pos.setXYZ(i, x * scale, y * scale * 0.84, z * scale);
  }
  geo.computeVertexNormals();
}

export class BodyView {
  readonly body: Body;
  private scene: THREE.Scene;
  readonly group = new THREE.Group();
  private spinGroup = new THREE.Group();
  private mesh: THREE.Mesh | null = null;
  private atmosphereMesh: THREE.Mesh | null = null;
  private ringMesh: THREE.Mesh | null = null;
  private coronaSprite: THREE.Sprite | null = null;
  private starLight: THREE.PointLight | null = null;
  private textures: BodyTextureSet | null = null;

  private thermalUniforms: ReturnType<typeof applyThermalMagmaShader> | null = null;
  private starMat: THREE.ShaderMaterial | null = null;
  private atmoMat: THREE.ShaderMaterial | null = null;
  private ringMat: THREE.ShaderMaterial | null = null;
  private diskMat: THREE.ShaderMaterial | null = null;

  private marker: THREE.Points;
  private trailLine: THREE.Line;
  private velLine: THREE.Line;
  private lastRingKey = '';
  private maxAnisotropy: number;

  constructor(body: Body, scene: THREE.Scene, gfx: GraphicsPreset, maxAnisotropy: number) {
    this.body = body;
    this.scene = scene;
    this.maxAnisotropy = maxAnisotropy;

    this.group.add(this.spinGroup);
    scene.add(this.group);

    sharedMarkerTex = sharedMarkerTex || createMarkerTexture();
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    const markerColor =
      body.kind === 'star'
        ? 0xfcd34d
        : body.kind === 'blackhole'
        ? 0xc084fc
        : body.isDebris
        ? 0xfb923c
        : 0x7dd3fc;
    this.marker = new THREE.Points(
      mg,
      new THREE.PointsMaterial({
        size: body.isDebris ? 8 : 13,
        sizeAttenuation: false,
        map: sharedMarkerTex,
        transparent: true,
        alphaTest: 0.05,
        depthTest: false,
        color: markerColor,
      })
    );
    this.marker.frustumCulled = false;
    this.marker.renderOrder = 5;
    scene.add(this.marker);

    // Orbital trail
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array((MAX_TRAIL + 1) * 3), 3));
    tg.setDrawRange(0, 0);
    const trailColor =
      body.kind === 'star'
        ? 0xfbbf24
        : body.kind === 'blackhole'
        ? 0xa855f7
        : body.isDebris
        ? 0xf97316
        : 0x38bdf8;
    this.trailLine = new THREE.Line(
      tg,
      new THREE.LineBasicMaterial({
        color: trailColor,
        transparent: true,
        opacity: body.isDebris ? 0.35 : 0.45,
      })
    );
    this.trailLine.frustumCulled = false;
    scene.add(this.trailLine);

    // Velocity vector line
    const vg = new THREE.BufferGeometry();
    vg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    this.velLine = new THREE.Line(
      vg,
      new THREE.LineBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.75,
      })
    );
    this.velLine.frustumCulled = false;
    this.velLine.visible = false;
    scene.add(this.velLine);

    this.build(gfx);
  }

  build(gfx: GraphicsPreset): void {
    this.disposeVisualMeshes();

    const b = this.body;
    const isSmall = b.isDebris || b.kind === 'asteroid';
    const segs = isSmall ? 18 : gfx.segments;
    const texW = isSmall ? Math.min(128, gfx.texture) : gfx.texture;

    const rScaled = b.radius * S;
    this.group.rotation.z = b.axialTilt;

    if (b.kind === 'star') {
      const geo = new THREE.SphereGeometry(1, segs, Math.max(16, segs >> 1));
      this.starMat = createStarMaterial(b.palette.colors);
      this.mesh = new THREE.Mesh(geo, this.starMat);
      this.mesh.scale.setScalar(rScaled);
      this.spinGroup.add(this.mesh);

      sharedCoronaTex = sharedCoronaTex || createSoftGlowTexture('#ffffff', 'rgba(255,195,110,0.48)');
      const spriteMat = new THREE.SpriteMaterial({
        map: sharedCoronaTex,
        color: new THREE.Color(b.palette.colors[1] ?? '#ffd166'),
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.coronaSprite = new THREE.Sprite(spriteMat);
      this.coronaSprite.scale.setScalar(rScaled * 5.2);
      this.group.add(this.coronaSprite);

      // Physical star point light with zero distance decay so planetary systems stay realistically illuminated
      const lightCol = new THREE.Color(b.palette.colors[2] ?? '#fff5d6');
      this.starLight = new THREE.PointLight(lightCol, 2.8, 0, 0);
      this.group.add(this.starLight);
      return;
    }

    if (b.kind === 'blackhole') {
      const geo = new THREE.SphereGeometry(1, segs, Math.max(16, segs >> 1));
      const bhMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
      this.mesh = new THREE.Mesh(geo, bhMat);
      this.mesh.scale.setScalar(rScaled);
      this.spinGroup.add(this.mesh);

      const diskGeo = new THREE.PlaneGeometry(8.5, 8.5, 1, 1);
      this.diskMat = createAccretionDiskMaterial();
      this.ringMesh = new THREE.Mesh(diskGeo, this.diskMat);
      this.ringMesh.rotation.x = -Math.PI / 2 + 0.14;
      this.ringMesh.scale.setScalar(rScaled);
      this.group.add(this.ringMesh);

      sharedCoronaTex = sharedCoronaTex || createSoftGlowTexture('#ffffff', 'rgba(255,195,110,0.48)');
      const spriteMat = new THREE.SpriteMaterial({
        map: sharedCoronaTex,
        color: new THREE.Color('#f97316'),
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.coronaSprite = new THREE.Sprite(spriteMat);
      this.coronaSprite.scale.setScalar(rScaled * 4.5);
      this.group.add(this.coronaSprite);
      return;
    }

    // Standard planet / moon / asteroid / debris
    const geo = isSmall
      ? new THREE.IcosahedronGeometry(1, 2)
      : new THREE.SphereGeometry(1, segs, Math.max(16, segs >> 1));

    if (isSmall) {
      displaceAsteroidGeometry(geo, b.seed);
    }

    this.textures = generateBodyTextures(b, texW, this.maxAnisotropy);
    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.albedoMap,
      bumpMap: this.textures.bumpMap,
      bumpScale: b.kind === 'gas' ? 0.008 : 0.045,
      roughnessMap: this.textures.roughnessMap,
      roughness: 1.0,
      metalness: b.kind === 'asteroid' ? 0.25 : 0.04,
      envMapIntensity: 0.22,
    });
    this.thermalUniforms = applyThermalMagmaShader(mat);

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.scale.setScalar(rScaled);
    this.spinGroup.add(this.mesh);

    if (b.atmosphere && !isSmall) {
      const atmoGeo = new THREE.SphereGeometry(1, Math.min(48, segs), Math.min(32, segs >> 1));
      this.atmoMat = createAtmosphereMaterial(b.atmosphere.color, b.atmosphere.density);
      this.atmosphereMesh = new THREE.Mesh(atmoGeo, this.atmoMat);
      this.atmosphereMesh.scale.setScalar(rScaled * 1.045);
      this.atmosphereMesh.renderOrder = 2;
      this.group.add(this.atmosphereMesh);
    }

    this.rebuildRingIfNeeded();
  }

  private rebuildRingIfNeeded(): void {
    const b = this.body;
    const key = b.ring
      ? `${b.ring.innerRadiusRatio.toFixed(2)}:${b.ring.outerRadiusRatio.toFixed(2)}:${b.ring.color}`
      : '';
    if (key === this.lastRingKey) return;
    this.lastRingKey = key;

    if (this.ringMesh && b.kind !== 'blackhole') {
      this.group.remove(this.ringMesh);
      this.ringMesh.geometry.dispose();
      this.ringMat?.dispose();
      this.ringMesh = null;
      this.ringMat = null;
    }

    if (b.ring) {
      const ringGeo = new THREE.RingGeometry(
        b.ring.innerRadiusRatio,
        b.ring.outerRadiusRatio,
        96,
        1
      );
      this.ringMat = createPlanetaryRingMaterial(
        b.ring.color,
        b.ring.opacity,
        b.ring.innerRadiusRatio,
        b.ring.outerRadiusRatio
      );
      this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
      this.ringMesh.rotation.x = -Math.PI / 2;
      this.ringMesh.scale.setScalar(b.radius * S);
      this.ringMesh.renderOrder = 3;
      this.group.add(this.ringMesh);
    }
  }

  update(
    origin: readonly number[],
    camera: THREE.PerspectiveCamera,
    viewH: number,
    selected: boolean,
    elapsedSec: number,
    primaryStarPos: readonly number[] | null,
    showTrails: boolean,
    showVectors: boolean
  ): void {
    const b = this.body;
    const rx = (b.pos[0] - origin[0]) * S;
    const ry = (b.pos[1] - origin[1]) * S;
    const rz = (b.pos[2] - origin[2]) * S;

    this.group.position.set(rx, ry, rz);
    this.group.rotation.z = b.axialTilt;
    this.spinGroup.rotation.y = b.spinAngle;

    const rScaled = b.radius * S;
    if (this.mesh) {
      this.mesh.scale.setScalar(rScaled);
    }
    if (this.atmosphereMesh) {
      this.atmosphereMesh.scale.setScalar(rScaled * 1.045);
    }
    if (this.coronaSprite) {
      this.coronaSprite.scale.setScalar(rScaled * (b.kind === 'blackhole' ? 4.5 : 5.2));
    }

    this.rebuildRingIfNeeded();
    if (this.ringMesh) {
      this.ringMesh.scale.setScalar(rScaled);
    }

    // Update shader uniforms
    if (this.starMat) {
      this.starMat.uniforms.uTime.value = elapsedSec;
    }
    if (this.diskMat) {
      this.diskMat.uniforms.uTime.value = elapsedSec;
    }

    if (primaryStarPos) {
      _vSun
        .set(
          (primaryStarPos[0] - b.pos[0]) * S,
          (primaryStarPos[1] - b.pos[1]) * S,
          (primaryStarPos[2] - b.pos[2]) * S
        )
        .normalize();
    } else {
      _vSun.set(1, 0.35, 0.4).normalize();
    }

    if (this.atmoMat) {
      this.atmoMat.uniforms.uSunDir.value.copy(_vSun);
    }
    if (this.ringMat) {
      // Transform sun direction into ring's local XY coordinate space
      this.ringMesh?.updateMatrixWorld(true);
      if (this.ringMesh) {
        _invMat.copy(this.ringMesh.matrixWorld).invert();
        _vLocalSun.copy(_vSun).transformDirection(_invMat).normalize();
        this.ringMat.uniforms.uSunDirLocal.value.copy(_vLocalSun);
      }
    }

    if (this.thermalUniforms) {
      this.thermalUniforms.uTime.value = elapsedSec;
      // Map total temperature above 750 K to 0..1.5 molten glow
      const glowTemp = Math.max(0, b.totalTemp - 720);
      this.thermalUniforms.uGlobalHeat.value = Math.min(1.6, glowTemp / 2400);

      for (let i = 0; i < 4; i++) {
        const scar = b.impactScars[i];
        if (scar) {
          this.thermalUniforms.uScars.value[i].set(scar.nx, scar.ny, scar.nz, scar.radiusRad);
          this.thermalUniforms.uScarHeats.value[i] = scar.heat;
        } else {
          this.thermalUniforms.uScars.value[i].set(0, 1, 0, 0);
          this.thermalUniforms.uScarHeats.value[i] = 0;
        }
      }
    }

    // Distance marker visibility
    this.marker.position.set(rx, ry, rz);
    const dist = Math.max(camera.position.distanceTo(this.group.position), 1e-6);
    const px =
      (rScaled / dist) * (viewH / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    this.marker.visible = px < 5 || selected;
    const mMat = this.marker.material as THREE.PointsMaterial;
    mMat.color.setHex(
      selected ? 0xffffff : b.kind === 'star' ? 0xfcd34d : b.isDebris ? 0xfb923c : 0x7dd3fc
    );

    // Orbital trail
    this.trailLine.visible = showTrails;
    if (showTrails) {
      const t = b.trail;
      const n = Math.min(t.length / 3, MAX_TRAIL);
      const arr = this.trailLine.geometry.attributes.position.array as Float32Array;
      const start = t.length - n * 3;
      for (let i = 0; i < n; i++) {
        arr[i * 3] = (t[start + i * 3] - origin[0]) * S;
        arr[i * 3 + 1] = (t[start + i * 3 + 1] - origin[1]) * S;
        arr[i * 3 + 2] = (t[start + i * 3 + 2] - origin[2]) * S;
      }
      if (n > 0) {
        arr[n * 3] = rx;
        arr[n * 3 + 1] = ry;
        arr[n * 3 + 2] = rz;
      }
      this.trailLine.geometry.setDrawRange(0, n > 0 ? n + 1 : 0);
      this.trailLine.geometry.attributes.position.needsUpdate = true;
    }

    // Velocity vector visualization
    this.velLine.visible = showVectors && !b.isDebris;
    if (this.velLine.visible) {
      const vMag = Math.hypot(b.vel[0], b.vel[1], b.vel[2]);
      if (vMag > 1) {
        const len = Math.max(rScaled * 2.5, Math.min(dist * 0.14, vMag * 0.002));
        const arr = this.velLine.geometry.attributes.position.array as Float32Array;
        arr[0] = rx;
        arr[1] = ry;
        arr[2] = rz;
        arr[3] = rx + (b.vel[0] / vMag) * len;
        arr[4] = ry + (b.vel[1] / vMag) * len;
        arr[5] = rz + (b.vel[2] / vMag) * len;
        this.velLine.geometry.attributes.position.needsUpdate = true;
      } else {
        this.velLine.visible = false;
      }
    }
  }

  recordTrail(): void {
    const t = this.body.trail;
    const p = this.body.pos;
    if (t.length >= 3) {
      const lx = t[t.length - 3];
      const ly = t[t.length - 2];
      const lz = t[t.length - 1];
      const moved = Math.hypot(p[0] - lx, p[1] - ly, p[2] - lz);
      if (moved < this.body.radius * 0.4) return;
    }
    t.push(p[0], p[1], p[2]);
    if (t.length > MAX_TRAIL * 3) {
      t.splice(0, t.length - MAX_TRAIL * 3);
    }
  }

  private disposeVisualMeshes(): void {
    if (this.mesh) {
      this.spinGroup.remove(this.mesh);
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
      this.mesh = null;
    }
    if (this.atmosphereMesh) {
      this.group.remove(this.atmosphereMesh);
      this.atmosphereMesh.geometry.dispose();
      this.atmoMat?.dispose();
      this.atmosphereMesh = null;
      this.atmoMat = null;
    }
    if (this.ringMesh) {
      this.group.remove(this.ringMesh);
      this.ringMesh.geometry.dispose();
      this.ringMat?.dispose();
      this.diskMat?.dispose();
      this.ringMesh = null;
      this.ringMat = null;
      this.diskMat = null;
      this.lastRingKey = '';
    }
    if (this.coronaSprite) {
      this.group.remove(this.coronaSprite);
      (this.coronaSprite.material as THREE.Material).dispose();
      this.coronaSprite = null;
    }
    if (this.starLight) {
      this.group.remove(this.starLight);
      this.starLight.dispose();
      this.starLight = null;
    }
    if (this.textures) {
      this.textures.albedoMap.dispose();
      this.textures.bumpMap.dispose();
      this.textures.roughnessMap.dispose();
      this.textures = null;
    }
    this.starMat = null;
    this.thermalUniforms = null;
  }

  dispose(): void {
    this.disposeVisualMeshes();
    this.scene.remove(this.group, this.marker, this.trailLine, this.velLine);
    this.marker.geometry.dispose();
    (this.marker.material as THREE.Material).dispose();
    this.trailLine.geometry.dispose();
    (this.trailLine.material as THREE.Material).dispose();
    this.velLine.geometry.dispose();
    (this.velLine.material as THREE.Material).dispose();
  }
}

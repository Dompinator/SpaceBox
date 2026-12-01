import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AU, RENDER_SCALE as S } from '../sim/constants';
import type { GraphicsPreset } from '../sim/types';

export const GRAPHICS_PRESETS: Record<'ULTRA' | 'HIGH' | 'MEDIUM' | 'LOW', GraphicsPreset> = {
  ULTRA: {
    texture: 1024,
    segments: 96,
    stars: 16000,
    pixelRatio: 2,
    bloom: true,
    maxParticles: 7500,
    particlesPerCrash: 2600,
    macroFragmentsPerCrash: 36,
    maxBodies: 220,
  },
  HIGH: {
    texture: 512,
    segments: 72,
    stars: 10000,
    pixelRatio: 1.75,
    bloom: true,
    maxParticles: 4000,
    particlesPerCrash: 1400,
    macroFragmentsPerCrash: 24,
    maxBodies: 160,
  },
  MEDIUM: {
    texture: 256,
    segments: 48,
    stars: 6000,
    pixelRatio: 1.25,
    bloom: true,
    maxParticles: 1800,
    particlesPerCrash: 650,
    macroFragmentsPerCrash: 14,
    maxBodies: 110,
  },
  LOW: {
    texture: 128,
    segments: 32,
    stars: 3000,
    pixelRatio: 1,
    bloom: false,
    maxParticles: 600,
    particlesPerCrash: 220,
    macroFragmentsPerCrash: 6,
    maxBodies: 60,
  },
};

const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3();
const _proj = new THREE.Vector3();

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class SpaceViewport {
  readonly container: HTMLElement;
  readonly isSoftwareGl: boolean;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private stars: THREE.Points | null = null;
  private gridHelper: THREE.PolarGridHelper;
  private habitableRing: THREE.Mesh;
  private previewLine: THREE.Line;
  private previewDot: THREE.Mesh;
  private envRT: THREE.WebGLRenderTarget;
  private voidKeyLight: THREE.DirectionalLight;

  private useBloom = true;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, initialGfx: GraphicsPreset) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      logarithmicDepthBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, initialGfx.pixelRatio)
    );
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03050a);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    const aspect =
      (container.clientWidth || window.innerWidth) /
      Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.05, 1e10);
    this.camera.position.set(0, 1200, 3200);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxDistance = 5e8;
    this.controls.minDistance = 2;

    const hemi = new THREE.HemisphereLight(0x4a6fa5, 0x0b1020, 0.28);
    this.scene.add(hemi);

    // Subtle distant fill light used automatically when Empty Sandbox has 0 stars
    this.voidKeyLight = new THREE.DirectionalLight(0xdbeafe, 0.9);
    this.voidKeyLight.position.set(1.5, 0.8, 1.0);
    this.scene.add(this.voidKeyLight);

    this.gridHelper = new THREE.PolarGridHelper(AU * S * 4, 16, 12, 96, 0x1e293b, 0x0f172a);
    this.gridHelper.visible = false;
    (this.gridHelper.material as THREE.Material).transparent = true;
    (this.gridHelper.material as THREE.Material).opacity = 0.45;
    this.scene.add(this.gridHelper);

    const hzGeo = new THREE.RingGeometry(0.95 * AU * S, 1.45 * AU * S, 96);
    const hzMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.habitableRing = new THREE.Mesh(hzGeo, hzMat);
    this.habitableRing.rotation.x = -Math.PI / 2;
    this.habitableRing.visible = false;
    this.scene.add(this.habitableRing);

    const maxPreview = 128;
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxPreview * 3), 3));
    pGeo.setDrawRange(0, 0);
    this.previewLine = new THREE.Line(
      pGeo,
      new THREE.LineBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.previewLine.frustumCulled = false;
    this.previewLine.visible = false;
    this.scene.add(this.previewLine);

    this.previewDot = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.65,
        wireframe: true,
      })
    );
    this.previewDot.visible = false;
    this.scene.add(this.previewDot);

    if (!this.isSoftwareGl) {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.55, 0.45, 0.85);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.setGraphics(initialGfx);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
  }

  get maxAnisotropy(): number {
    return this.renderer.capabilities.getMaxAnisotropy();
  }

  setGraphics(gfx: GraphicsPreset): void {
    this.useBloom = gfx.bloom && !this.isSoftwareGl;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, gfx.pixelRatio)
    );
    this.buildStarfield(gfx.stars);
    this.resize();
  }

  private buildStarfield(count: number): void {
    if (this.stars) {
      this.scene.remove(this.stars);
      this.stars.geometry.dispose();
      (this.stars.material as THREE.Material).dispose();
    }

    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const r = 2e7;

    const palette = [
      [0.68, 0.82, 1.0],
      [0.92, 0.95, 1.0],
      [1.0, 0.96, 0.84],
      [1.0, 0.82, 0.58],
      [1.0, 0.68, 0.52],
    ];

    for (let i = 0; i < count; i++) {
      const galactic = i < count * 0.35;
      const u = galactic ? (Math.random() - 0.5) * 0.28 : Math.random() * 2 - 1;
      const phi = Math.random() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const i3 = i * 3;
      pos[i3] = s * Math.cos(phi) * r;
      pos[i3 + 1] = u * r;
      pos[i3 + 2] = s * Math.sin(phi) * r;

      const tint = palette[Math.floor(Math.random() * palette.length)];
      const bright = (galactic ? 0.35 : 0.45) + Math.random() * 0.55;
      col[i3] = tint[0] * bright;
      col[i3 + 1] = tint[1] * bright;
      col[i3 + 2] = tint[2] * bright;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

    const mat = new THREE.PointsMaterial({
      size: 1.45,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      fog: false,
    });

    this.stars = new THREE.Points(geo, mat);
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  updateOverlays(
    origin: readonly number[],
    starPos: readonly number[] | null,
    showGrid: boolean,
    showHabitableZone: boolean
  ): void {
    // Dim void fallback light whenever a real star illuminates the scene
    this.voidKeyLight.intensity = starPos ? 0.04 : 1.05;

    this.gridHelper.visible = showGrid;
    if (showGrid) {
      this.gridHelper.position.set(-origin[0] * S, -origin[1] * S, -origin[2] * S);
    }

    this.habitableRing.visible = showHabitableZone && starPos !== null;
    if (this.habitableRing.visible && starPos) {
      this.habitableRing.position.set(
        (starPos[0] - origin[0]) * S,
        (starPos[1] - origin[1]) * S,
        (starPos[2] - origin[2]) * S
      );
    }
  }

  updateTrajectoryPreview(
    points: [number, number, number][] | null,
    origin: readonly number[],
    willCollide: boolean,
    markerPos?: [number, number, number] | null,
    markerRadiusMeters?: number
  ): void {
    if (!points || points.length < 2) {
      this.previewLine.visible = false;
      this.previewDot.visible = false;
      return;
    }

    const arr = this.previewLine.geometry.attributes.position.array as Float32Array;
    const count = Math.min(points.length, 128);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (points[i][0] - origin[0]) * S;
      arr[i * 3 + 1] = (points[i][1] - origin[1]) * S;
      arr[i * 3 + 2] = (points[i][2] - origin[2]) * S;
    }
    this.previewLine.geometry.setDrawRange(0, count);
    this.previewLine.geometry.attributes.position.needsUpdate = true;
    (this.previewLine.material as THREE.LineBasicMaterial).color.setHex(
      willCollide ? 0xf43f5e : 0x22d3ee
    );
    this.previewLine.visible = true;

    if (markerPos && markerRadiusMeters) {
      this.previewDot.position.set(
        (markerPos[0] - origin[0]) * S,
        (markerPos[1] - origin[1]) * S,
        (markerPos[2] - origin[2]) * S
      );
      this.previewDot.scale.setScalar(Math.max(1.5, markerRadiusMeters * S));
      (this.previewDot.material as THREE.MeshBasicMaterial).color.setHex(
        willCollide ? 0xf43f5e : 0x22d3ee
      );
      this.previewDot.visible = true;
    } else {
      this.previewDot.visible = false;
    }
  }

  planeHit(clientX: number, clientY: number, planeY = 0): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _ray.setFromCamera(_ndc, this.camera);
    _plane.constant = -planeY;
    return _ray.ray.intersectPlane(_plane, _hit) ? _hit.clone() : null;
  }

  project(worldVec: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _proj.copy(worldVec).project(this.camera);
    return {
      x: ((_proj.x + 1) * 0.5) * rect.width + rect.left,
      y: ((-_proj.y + 1) * 0.5) * rect.height + rect.top,
      visible: _proj.z >= -1 && _proj.z <= 1,
    };
  }

  resize(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  }

  render(): void {
    this.controls.update();
    if (this.stars) {
      this.stars.position.copy(this.camera.position);
    }
    if (this.composer && this.useBloom) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.controls.dispose();
    if (this.stars) {
      this.stars.geometry.dispose();
      (this.stars.material as THREE.Material).dispose();
    }
    this.gridHelper.geometry.dispose();
    (this.gridHelper.material as THREE.Material).dispose();
    this.habitableRing.geometry.dispose();
    (this.habitableRing.material as THREE.Material).dispose();
    this.previewLine.geometry.dispose();
    (this.previewLine.material as THREE.Material).dispose();
    this.previewDot.geometry.dispose();
    (this.previewDot.material as THREE.Material).dispose();
    this.envRT.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ControlDock } from './components/ControlDock';
import { InspectorDrawer, type InspectorSnapshot } from './components/InspectorDrawer';
import { TopBar } from './components/TopBar';
import { spaceAudio } from './render/audio';
import { BodyView } from './render/BodyView';
import { CollisionEffectsManager } from './render/effects';
import { GRAPHICS_PRESETS, SpaceViewport } from './render/SpaceViewport';
import { Body } from './sim/body';
import { AU, DEG, RENDER_SCALE as S, formatDuration, formatNum } from './sim/constants';
import { computeOrbitalElements, findPrimary, orbitFor, predictTrajectory } from './sim/orbits';
import {
  type BodyTemplateId,
  SCENARIOS,
  type ScenarioId,
  createBodyFromTemplate,
} from './sim/presets';
import type {
  CollisionEvent,
  GraphicsQuality,
  PhysicsPreset,
  PhysicsQuality,
  PlacementMode,
  SimConfig,
} from './sim/types';
import { World } from './sim/world';

const PHYSICS_PRESETS: Record<PhysicsQuality, PhysicsPreset> = {
  HIGH: { maxStep: 120, stepFraction: 0.01 },
  MEDIUM: { maxStep: 600, stepFraction: 0.02 },
  LOW: { maxStep: 2400, stepFraction: 0.04 },
};

const REGIME_LABELS: Record<CollisionEvent['regime'], string> = {
  merger: 'Accretion Merger',
  disruption: 'Catastrophic Disruption',
  supercatastrophic: 'Super-Catastrophic Obliteration',
  hit_and_run: 'Hit-and-Run Mantle Stripping',
  tidal_shred: 'Roche Limit Tidal Shredding',
  absorption: 'Stellar / Black Hole Accretion',
  bounce: 'Elastic Rebound',
};

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // React UI state
  const [scenarioId, setScenarioId] = useState<ScenarioId>('solar-system');
  const [running, setRunning] = useState(true);
  const [simSpeed, setSimSpeed] = useState(86400 * 3);
  const [simTime, setSimTime] = useState(0);
  const [cpuLimited, setCpuLimited] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [armedTemplate, setArmedTemplate] = useState<BodyTemplateId | null>(null);
  const [placementMode, setPlacementMode] = useState<PlacementMode>('orbit');
  const [eccentricity, setEccentricity] = useState(0.05);
  const [inclinationDeg, setInclinationDeg] = useState(0);
  const [cannonSpeedKms, setCannonSpeedKms] = useState(45);

  const [physicsQuality, setPhysicsQuality] = useState<PhysicsQuality>('MEDIUM');
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>('HIGH');
  const [simConfig, setSimConfig] = useState<SimConfig>({
    collisionModel: 'realistic',
    integrator: 'yoshida4',
    enableRoche: true,
    enableFragmentation: true,
    debrisDetail: 1.0,
    enableCooling: true,
    maxBodies: GRAPHICS_PRESETS.HIGH.maxBodies,
    maxParticles: GRAPHICS_PRESETS.HIGH.maxParticles,
    particlesPerCrash: GRAPHICS_PRESETS.HIGH.particlesPerCrash,
    macroFragmentsPerCrash: GRAPHICS_PRESETS.HIGH.macroFragmentsPerCrash,
  });

  const [showTrails, setShowTrails] = useState(true);
  const [showVectors, setShowVectors] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [showHabitableZone, setShowHabitableZone] = useState(false);

  const [bodiesQuickList, setBodiesQuickList] = useState<{ id: number; name: string; kind: string }[]>([]);
  const [totalBodyCount, setTotalBodyCount] = useState(0);
  const [particleCount, setParticleCount] = useState(0);
  const [focusId, setFocusId] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [inspectorSnap, setInspectorSnap] = useState<InspectorSnapshot | null>(null);
  const [collisionLog, setCollisionLog] = useState<CollisionEvent[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Mutable simulation refs accessed cleanly by animation loop without re-mounting WebGL
  const stateRef = useRef<{
    world: World;
    vp: SpaceViewport | null;
    views: Map<number, BodyView>;
    effects: CollisionEffectsManager | null;
    focusBody: Body | null;
    selectedBody: Body | null;
    running: boolean;
    simSpeed: number;
    physicsQuality: PhysicsQuality;
    graphicsQuality: GraphicsQuality;
    simConfig: SimConfig;
    armedTemplate: BodyTemplateId | null;
    placementMode: PlacementMode;
    eccentricity: number;
    inclinationDeg: number;
    cannonSpeedKms: number;
    showTrails: boolean;
    showVectors: boolean;
    showGrid: boolean;
    showHabitableZone: boolean;
    pendingPreviewBody: Body | null;
    slingshotStartWorld: [number, number, number] | null;
  }>({
    world: new World(),
    vp: null,
    views: new Map(),
    effects: null,
    focusBody: null,
    selectedBody: null,
    running: true,
    simSpeed: 86400 * 3,
    physicsQuality: 'MEDIUM',
    graphicsQuality: 'HIGH',
    simConfig: {
      collisionModel: 'realistic',
      integrator: 'yoshida4',
      enableRoche: true,
      enableFragmentation: true,
      debrisDetail: 1.0,
      enableCooling: true,
      maxBodies: GRAPHICS_PRESETS.HIGH.maxBodies,
      maxParticles: GRAPHICS_PRESETS.HIGH.maxParticles,
      particlesPerCrash: GRAPHICS_PRESETS.HIGH.particlesPerCrash,
      macroFragmentsPerCrash: GRAPHICS_PRESETS.HIGH.macroFragmentsPerCrash,
    },
    armedTemplate: null,
    placementMode: 'orbit',
    eccentricity: 0.05,
    inclinationDeg: 0,
    cannonSpeedKms: 45,
    showTrails: true,
    showVectors: false,
    showGrid: false,
    showHabitableZone: false,
    pendingPreviewBody: null,
    slingshotStartWorld: null,
  });

  const toastTimerRef = useRef<number | null>(null);
  const notify = useCallback((msg: string, ms = 4200) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, ms);
  }, []);

  // Sync React state into ref
  useEffect(() => {
    const s = stateRef.current;
    s.running = running;
    s.simSpeed = simSpeed;
    s.physicsQuality = physicsQuality;
    s.graphicsQuality = graphicsQuality;
    s.simConfig = simConfig;
    s.armedTemplate = armedTemplate;
    s.placementMode = placementMode;
    s.eccentricity = eccentricity;
    s.inclinationDeg = inclinationDeg;
    s.cannonSpeedKms = cannonSpeedKms;
    s.showTrails = showTrails;
    s.showVectors = showVectors;
    s.showGrid = showGrid;
    s.showHabitableZone = showHabitableZone;
    s.pendingPreviewBody = armedTemplate ? createBodyFromTemplate(armedTemplate) : null;
    if (!armedTemplate && s.vp) {
      s.vp.updateTrajectoryPreview(null, [0, 0, 0], false);
    }
  }, [
    running,
    simSpeed,
    physicsQuality,
    graphicsQuality,
    simConfig,
    armedTemplate,
    placementMode,
    eccentricity,
    inclinationDeg,
    cannonSpeedKms,
    showTrails,
    showVectors,
    showGrid,
    showHabitableZone,
  ]);

  const syncQuickList = useCallback(() => {
    const { world, focusBody, selectedBody } = stateRef.current;
    setTotalBodyCount(world.bodies.length);
    setBodiesQuickList(
      world.bodies
        .filter((b) => !b.isDebris)
        .slice(0, 24)
        .map((b) => ({ id: b.id, name: b.name, kind: b.kind }))
    );
    setFocusId(focusBody?.id ?? null);
    setSelectedId(selectedBody?.id ?? null);
  }, []);

  const focusBodyById = useCallback((id: number, keepDistance = false) => {
    const s = stateRef.current;
    const body = s.world.bodies.find((b) => b.id === id);
    if (!body || !s.vp) return;
    s.focusBody = body;
    setFocusId(body.id);

    const dir = s.vp.camera.position.clone();
    const len = dir.length() || 1;
    dir.normalize();
    const minDist = Math.max(0.5, body.radius * S * 1.35);
    s.vp.controls.minDistance = minDist;
    const targetDist = keepDistance
      ? Math.max(len, minDist)
      : Math.max(body.radius * S * 6.5, minDist * 3.5);
    s.vp.camera.position.copy(dir.multiplyScalar(targetDist));
    s.vp.controls.target.set(0, 0, 0);
  }, []);

  const selectBodyById = useCallback((id: number | null) => {
    const s = stateRef.current;
    if (id === null) {
      s.selectedBody = null;
      setSelectedId(null);
      setInspectorSnap(null);
      return;
    }
    const body = s.world.bodies.find((b) => b.id === id) ?? null;
    s.selectedBody = body;
    setSelectedId(body?.id ?? null);
    if (body) {
      const speedMs = Math.hypot(body.vel[0], body.vel[1], body.vel[2]);
      setInspectorSnap({
        body,
        orbital: computeOrbitalElements(body, s.world.bodies),
        speedMs,
        distanceAu: Math.hypot(body.pos[0], body.pos[1], body.pos[2]) / AU,
      });
    } else {
      setInspectorSnap(null);
    }
  }, []);

  const addBodyToScene = useCallback((body: Body) => {
    const s = stateRef.current;
    if (!s.vp) return;
    const wasEmpty = s.world.bodies.length === 0;
    s.world.add(body);
    const view = new BodyView(
      body,
      s.vp.scene,
      GRAPHICS_PRESETS[s.graphicsQuality],
      s.vp.maxAnisotropy
    );
    s.views.set(body.id, view);
    if (wasEmpty && !s.focusBody) {
      s.focusBody = body;
      setFocusId(body.id);
      const dir = s.vp.camera.position.clone().normalize();
      if (dir.lengthSq() < 0.01) dir.set(0, 0.4, 0.9).normalize();
      const minDist = Math.max(0.5, body.radius * S * 1.35);
      s.vp.controls.minDistance = minDist;
      s.vp.camera.position.copy(dir.multiplyScalar(Math.max(body.radius * S * 9, 45)));
      s.vp.controls.target.set(0, 0, 0);
    }
  }, []);

  const loadScenario = useCallback(
    (id: ScenarioId) => {
      const s = stateRef.current;
      const spec = SCENARIOS.find((x) => x.id === id) ?? SCENARIOS[0];
      if (!s.vp) return;

      for (const view of s.views.values()) view.dispose();
      s.views.clear();
      s.effects?.clear();
      s.world.clear();

      const bodies = spec.build();
      for (const b of bodies) {
        addBodyToScene(b);
      }

      const initialFocus = bodies[spec.initialFocusIndex] ?? bodies[0] ?? null;
      s.focusBody = initialFocus;
      s.selectedBody = null;
      s.slingshotStartWorld = null;
      setSelectedId(null);
      setInspectorSnap(null);
      setCollisionLog([]);
      setSimTime(0);
      setParticleCount(0);

      if (initialFocus) {
        s.vp.controls.minDistance = Math.max(0.5, initialFocus.radius * S * 1.35);
      } else {
        s.vp.controls.minDistance = 2;
      }
      s.vp.camera.position.set(
        spec.cameraOffset[0],
        spec.cameraOffset[1],
        spec.cameraOffset[2]
      );
      s.vp.controls.target.set(0, 0, 0);
      s.vp.updateTrajectoryPreview(null, [0, 0, 0], false);

      setSimSpeed(spec.recommendedSpeed);
      s.simSpeed = spec.recommendedSpeed;
      setRunning(true);
      s.running = true;

      syncQuickList();
      notify(`${spec.name} — ${spec.subtitle}`, 5200);
    },
    [addBodyToScene, notify, syncQuickList]
  );

  // Initialize Three.js scene and continuous loop once
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const s = stateRef.current;
    const vp = new SpaceViewport(host, GRAPHICS_PRESETS[s.graphicsQuality]);
    const effects = new CollisionEffectsManager(vp.scene);
    s.vp = vp;
    s.effects = effects;

    loadScenario('solar-system');

    // WebGL context loss guard
    const canvas = vp.renderer.domElement;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      notify('WebGL context lost — restoring...', 5000);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    // Interaction helpers
    const pickBodyAt = (clientX: number, clientY: number): Body | null => {
      const origin = s.focusBody?.pos ?? [0, 0, 0];
      const viewH = host.clientHeight || window.innerHeight;
      const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(vp.camera.fov / 2));
      let best: Body | null = null;
      let bestDist = Infinity;

      for (const b of s.world.bodies) {
        const view = s.views.get(b.id);
        if (!view) continue;
        const proj = vp.project(view.group.position);
        if (!proj.visible) continue;
        const camDist = Math.max(vp.camera.position.distanceTo(view.group.position), 1e-6);
        const rPx = ((b.radius * S) / camDist) * (viewH / 2) / tanHalfFov;
        const d = Math.hypot(proj.x - clientX, proj.y - clientY);
        const hitRadius = Math.max(15, rPx + 6);
        if (d < hitRadius && d < bestDist) {
          bestDist = d;
          best = b;
        }
        void origin;
      }
      return best;
    };

    const getOrbitPlanePos = (clientX: number, clientY: number): [number, number, number] | null => {
      const origin = s.focusBody?.pos ?? [0, 0, 0];
      const planeY = -origin[1] * S;
      const hit = vp.planeHit(clientX, clientY, planeY);
      if (!hit || hit.length() > 1e8) return null;
      return [origin[0] + hit.x / S, origin[1] + hit.y / S, origin[2] + hit.z / S];
    };

    let pointerDown: { x: number; y: number } | null = null;
    let rightDown: { x: number; y: number } | null = null;
    let draggingSlingshot = false;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 0) {
        pointerDown = { x: e.clientX, y: e.clientY };
        if (s.armedTemplate && s.placementMode === 'slingshot') {
          const worldPos = getOrbitPlanePos(e.clientX, e.clientY);
          if (worldPos) {
            s.slingshotStartWorld = worldPos;
            draggingSlingshot = true;
            vp.controls.enabled = false;
          }
        }
      }
      if (e.button === 2) {
        rightDown = { x: e.clientX, y: e.clientY };
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!s.armedTemplate) return;
      const origin = s.focusBody?.pos ?? [0, 0, 0];
      const previewBody = s.pendingPreviewBody;
      if (!previewBody) return;

      if (draggingSlingshot && s.slingshotStartWorld) {
        const dragWorld = getOrbitPlanePos(e.clientX, e.clientY);
        if (!dragWorld) return;
        // Pull-back slingshot vector scaled nicely to orbital velocities
        const dx = s.slingshotStartWorld[0] - dragWorld[0];
        const dy = s.slingshotStartWorld[1] - dragWorld[1];
        const dz = s.slingshotStartWorld[2] - dragWorld[2];
        const primary = findPrimary(s.world.bodies, s.slingshotStartWorld, previewBody.mass);
        const refVel = primary ? primary.vel : [0, 0, 0];
        const speedScale = 2.4e-6;
        const vel: [number, number, number] = [
          refVel[0] + dx * speedScale,
          refVel[1] + dy * speedScale,
          refVel[2] + dz * speedScale,
        ];
        const pred = predictTrajectory(
          s.world.bodies,
          s.slingshotStartWorld,
          vel,
          previewBody.radius,
          96,
          Math.max(86400 * 4, s.simSpeed * 8)
        );
        vp.updateTrajectoryPreview(
          pred.points,
          origin,
          pred.willCollide,
          s.slingshotStartWorld,
          previewBody.radius
        );
        return;
      }

      if (s.placementMode === 'orbit') {
        const pos = getOrbitPlanePos(e.clientX, e.clientY);
        if (!pos) {
          vp.updateTrajectoryPreview(null, origin, false);
          return;
        }
        const primary = findPrimary(s.world.bodies, pos, previewBody.mass);
        if (!primary) {
          vp.updateTrajectoryPreview(null, origin, false);
          return;
        }
        const sol = orbitFor(
          primary,
          previewBody.mass,
          pos,
          s.eccentricity,
          s.inclinationDeg * DEG
        );
        const pred = predictTrajectory(
          s.world.bodies,
          pos,
          sol.vel,
          previewBody.radius,
          96,
          Math.min(sol.period * 0.95, 86400 * 365 * 2)
        );
        vp.updateTrajectoryPreview(pred.points, origin, pred.willCollide, pos, previewBody.radius);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0 || !pointerDown) return;
      const moved = Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y);
      pointerDown = null;

      if (draggingSlingshot && s.slingshotStartWorld && s.armedTemplate) {
        draggingSlingshot = false;
        vp.controls.enabled = true;
        const dragWorld = getOrbitPlanePos(e.clientX, e.clientY) ?? s.slingshotStartWorld;
        const startPos = s.slingshotStartWorld;
        s.slingshotStartWorld = null;
        vp.updateTrajectoryPreview(null, s.focusBody?.pos ?? [0, 0, 0], false);

        const body = createBodyFromTemplate(s.armedTemplate);
        const primary = findPrimary(s.world.bodies, startPos, body.mass);
        const refVel = primary ? primary.vel : [0, 0, 0];
        const speedScale = 2.4e-6;
        body.pos = startPos;
        body.vel = [
          refVel[0] + (startPos[0] - dragWorld[0]) * speedScale,
          refVel[1] + (startPos[1] - dragWorld[1]) * speedScale,
          refVel[2] + (startPos[2] - dragWorld[2]) * speedScale,
        ];
        addBodyToScene(body);
        syncQuickList();
        const spd = Math.hypot(body.vel[0], body.vel[1], body.vel[2]) / 1000;
        notify(`Launched ${body.name} at ${formatNum(spd, 1)} km/s`);
        return;
      }

      if (moved >= 5) return;

      // Impact Cannon mode works even if user didn't pick a template (defaults to asteroid)
      if (s.placementMode === 'cannon') {
        const tpl = s.armedTemplate ?? 'asteroid';
        const body = createBodyFromTemplate(tpl);
        const origin = s.focusBody?.pos ?? [0, 0, 0];
        const rect = canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        const ray = new THREE.Raycaster();
        ray.setFromCamera(ndc, vp.camera);

        // Spawn slightly in front of camera and fire along ray direction!
        const camDist = vp.camera.position.length();
        const spawnDistUnits = Math.max(body.radius * S * 4, Math.min(camDist * 0.25, 2500));
        const spawnRender = vp.camera.position
          .clone()
          .add(ray.ray.direction.clone().multiplyScalar(spawnDistUnits));

        body.pos = [
          origin[0] + spawnRender.x / S,
          origin[1] + spawnRender.y / S,
          origin[2] + spawnRender.z / S,
        ];
        const refVel = s.focusBody ? s.focusBody.vel : [0, 0, 0];
        const spdMs = s.cannonSpeedKms * 1000;
        body.vel = [
          refVel[0] + ray.ray.direction.x * spdMs,
          refVel[1] + ray.ray.direction.y * spdMs,
          refVel[2] + ray.ray.direction.z * spdMs,
        ];
        addBodyToScene(body);
        syncQuickList();
        notify(`Fired ${body.name} at ${s.cannonSpeedKms} km/s`);
        return;
      }

      if (!s.armedTemplate) {
        const picked = pickBodyAt(e.clientX, e.clientY);
        if (picked) selectBodyById(picked.id);
        return;
      }

      const pos = getOrbitPlanePos(e.clientX, e.clientY);
      if (!pos) {
        notify('Aim closer to the orbital plane (tilt camera downward).');
        return;
      }

      const body = createBodyFromTemplate(s.armedTemplate);
      for (const o of s.world.bodies) {
        const d = Math.hypot(pos[0] - o.pos[0], pos[1] - o.pos[1], pos[2] - o.pos[2]);
        if (d < o.radius + body.radius) {
          notify(`Too close to ${o.name} — bodies would overlap.`);
          return;
        }
      }

      body.pos = pos;
      if (s.placementMode === 'orbit') {
        const primary = findPrimary(s.world.bodies, pos, body.mass);
        if (!primary) {
          body.vel = [0, 0, 0];
          addBodyToScene(body);
          syncQuickList();
          notify(`Placed ${body.name} (stationary — no massive primary found).`);
          return;
        }
        const sol = orbitFor(primary, body.mass, pos, s.eccentricity, s.inclinationDeg * DEG);
        body.vel = sol.vel;
        addBodyToScene(body);
        syncQuickList();
        notify(
          `${body.name} orbiting ${primary.name} · T = ${formatDuration(sol.period)} · ${formatNum(sol.speed / 1000, 1)} km/s`
        );
      } else {
        body.vel = [0, 0, 0];
        addBodyToScene(body);
        syncQuickList();
        notify(`Placed ${body.name} (stationary).`);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      if (rightDown && Math.hypot(e.clientX - rightDown.x, e.clientY - rightDown.y) > 5) return;
      const b = pickBodyAt(e.clientX, e.clientY);
      selectBodyById(b ? b.id : null);
    };

    const onDblClick = (e: MouseEvent) => {
      const b = pickBodyAt(e.clientX, e.clientY);
      if (b) {
        focusBodyById(b.id);
        notify(`Camera focused on ${b.name}`, 2400);
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('dblclick', onDblClick);

    // Main simulation & rendering loop
    let frameId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let lastUiSync = 0;
    const simClockStart = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl = vp.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const realDt = Math.min((now - lastNow) / 1000, 0.08);
      lastNow = now;
      const elapsedSec = (now - simClockStart) / 1000;

      let simAdv = 0;
      let wasLimited = false;

      if (s.running && s.world.bodies.length > 0) {
        const want = realDt * s.simSpeed;
        const res = s.world.step(want, PHYSICS_PRESETS[s.physicsQuality], s.simConfig, 12);
        simAdv = res.advanced;
        wasLimited = simAdv < want * 0.96;

        // Reconcile added & removed bodies with 3D views
        if (res.removedIds.length > 0) {
          for (const rid of res.removedIds) {
            const view = s.views.get(rid);
            if (view) {
              view.dispose();
              s.views.delete(rid);
            }
            if (s.focusBody?.id === rid) {
              // Switch focus to largest surviving body or remaining collision survivor
              const nextFocus =
                s.world.bodies.find((b) => b.kind === 'terran' || b.kind === 'rocky' || b.kind === 'gas') ??
                s.world.bodies[0] ??
                null;
              s.focusBody = nextFocus;
              setFocusId(nextFocus?.id ?? null);
            }
            if (s.selectedBody?.id === rid) {
              s.selectedBody = null;
              setSelectedId(null);
              setInspectorSnap(null);
            }
          }
        }

        if (res.added.length > 0) {
          const gfx = GRAPHICS_PRESETS[s.graphicsQuality];
          for (const nb of res.added) {
            s.views.set(nb.id, new BodyView(nb, vp.scene, gfx, vp.maxAnisotropy));
          }
        }

        if (res.events.length > 0) {
          for (const ev of res.events) {
            effects.spawnShockwave(ev);
            spaceAudio.playImpact(ev);
          }
          const latest = res.events[0];
          const fragText =
            latest.debrisSpawned > 0 ? ` · ${latest.debrisSpawned} frags` : '';
          const partText =
            latest.particlesSpawned > 0 ? ` + ${latest.particlesSpawned} particles` : '';
          notify(
            `${REGIME_LABELS[latest.regime]}: ${latest.primaryName} × ${latest.secondaryName} (${formatNum(
              latest.relSpeed / 1000,
              1
            )} km/s${fragText}${partText})`,
            4800
          );
          setCollisionLog([...s.world.collisionLog]);
        }

        if (res.removedIds.length > 0 || res.added.length > 0) {
          syncQuickList();
        }

        if (simAdv > 0) {
          for (const view of s.views.values()) {
            view.recordTrail();
          }
        }
      }

      const origin = s.focusBody?.pos ?? [0, 0, 0];
      const stars = s.world.stars();
      const primaryStarPos = stars.length > 0 ? stars[0].pos : null;
      const viewH = host.clientHeight || window.innerHeight;

      for (const view of s.views.values()) {
        view.update(
          origin,
          vp.camera,
          viewH,
          view.body === s.selectedBody,
          elapsedSec,
          primaryStarPos,
          s.showTrails,
          s.showVectors
        );
      }

      effects.update(realDt, simAdv, origin, s.world.particles);
      vp.updateOverlays(origin, primaryStarPos, s.showGrid, s.showHabitableZone);
      vp.render();

      // Throttled React HUD telemetry sync (~10 Hz)
      if (now - lastUiSync > 100) {
        lastUiSync = now;
        setSimTime(s.world.time);
        setParticleCount(s.world.particles.count);
        setCpuLimited(wasLimited);
        if (s.selectedBody) {
          const b = s.selectedBody;
          setInspectorSnap({
            body: b,
            orbital: computeOrbitalElements(b, s.world.bodies),
            speedMs: Math.hypot(b.vel[0], b.vel[1], b.vel[2]),
            distanceAu: Math.hypot(b.pos[0], b.pos[1], b.pos[2]) / AU,
          });
        }
      }

      if (vp.isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (vp.isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('dblclick', onDblClick);
      for (const view of s.views.values()) view.dispose();
      s.views.clear();
      effects.dispose();
      vp.dispose();
    };
  }, [addBodyToScene, focusBodyById, loadScenario, notify, selectBodyById, syncQuickList]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setRunning((r) => !r);
      } else if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((c) => !c);
      } else if (e.key === 'Escape') {
        if (armedTemplate) {
          setArmedTemplate(null);
        } else if (selectedId !== null) {
          selectBodyById(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [armedTemplate, selectedId, selectBodyById]);

  const handleChangeGraphics = (q: GraphicsQuality) => {
    setGraphicsQuality(q);
    const preset = GRAPHICS_PRESETS[q];
    setSimConfig((prev) => ({
      ...prev,
      maxBodies: preset.maxBodies,
      maxParticles: preset.maxParticles,
      particlesPerCrash: preset.particlesPerCrash,
      macroFragmentsPerCrash: preset.macroFragmentsPerCrash,
    }));
    const s = stateRef.current;
    if (!s.vp) return;
    s.vp.setGraphics(preset);
    for (const view of s.views.values()) {
      view.build(preset);
    }
    notify(`Quality set to ${q}: up to ${preset.maxParticles.toLocaleString()} physical particles (${preset.particlesPerCrash}/crash)`);
  };

  const handleLaunchImpactor = (targetId: number, size: 'asteroid' | 'moon' | 'planet') => {
    const s = stateRef.current;
    const target = s.world.bodies.find((b) => b.id === targetId);
    if (!target) return;

    const tpl: BodyTemplateId =
      size === 'asteroid' ? 'asteroid' : size === 'moon' ? 'moon' : 'rocky';
    const impactor = createBodyFromTemplate(tpl);
    if (size === 'planet') {
      impactor.radius = Math.max(impactor.radius, target.radius * 0.45);
      impactor.mass = Math.max(impactor.mass, target.mass * 0.12);
    }

    // Spawn 5.5 target radii away on a slight oblique intercept course (~10-15s at current speed or 120s/s)
    const dir = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.25, Math.random() - 0.5);
    if (dir.lengthSq() < 0.01) dir.set(1, 0.1, 0.4);
    dir.normalize();

    const offsetDist = target.radius * 5.8 + impactor.radius * 2;
    impactor.pos = [
      target.pos[0] + dir.x * offsetDist,
      target.pos[1] + dir.y * offsetDist,
      target.pos[2] + dir.z * offsetDist,
    ];

    // Slight tangential offset creates dramatic oblique cratering / spin-up / hit-and-run
    const tangent = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    const interceptSpeed = Math.max(target.escapeVelocity * 1.4, 14000);
    const oblique = size === 'planet' ? 0.24 : 0.14;

    impactor.vel = [
      target.vel[0] - dir.x * interceptSpeed + tangent.x * interceptSpeed * oblique,
      target.vel[1] - dir.y * interceptSpeed + tangent.y * interceptSpeed * oblique,
      target.vel[2] - dir.z * interceptSpeed + tangent.z * interceptSpeed * oblique,
    ];

    addBodyToScene(impactor);
    syncQuickList();
    focusBodyById(target.id);
    // Automatically set a cinematic close-up time scale if currently running at multi-day/s
    if (s.simSpeed > 1800) {
      setSimSpeed(60);
    }
    setRunning(true);
    notify(
      `Impactor ${impactor.name} incoming toward ${target.name} (${formatNum(interceptSpeed / 1000, 1)} km/s)!`
    );
  };

  const handleAddMoon = (targetId: number) => {
    const s = stateRef.current;
    const host = s.world.bodies.find((b) => b.id === targetId);
    if (!host) return;
    const moon = createBodyFromTemplate('moon');
    if (moon.mass > host.mass * 0.2) {
      moon.mass = host.mass * 0.02;
      moon.radius = host.radius * 0.28;
    }
    const orbitR = host.radius * (3.6 + Math.random() * 2.5);
    const phi = Math.random() * Math.PI * 2;
    moon.pos = [
      host.pos[0] + Math.cos(phi) * orbitR,
      host.pos[1],
      host.pos[2] + Math.sin(phi) * orbitR,
    ];
    const sol = orbitFor(host, moon.mass, moon.pos, 0.03, (Math.random() - 0.5) * 6 * DEG);
    moon.vel = sol.vel;
    addBodyToScene(moon);
    syncQuickList();
    notify(`Added moon ${moon.name} orbiting ${host.name}`);
  };

  const handleScaleMass = (targetId: number, factor: number) => {
    const s = stateRef.current;
    const body = s.world.bodies.find((b) => b.id === targetId);
    if (!body) return;
    body.mass *= factor;
    body.radius *= Math.cbrt(factor);
    s.world.computeAcc();
    notify(`${body.name} mass scaled ×${factor}`);
  };

  const handleHeatBody = (targetId: number) => {
    const s = stateRef.current;
    const body = s.world.bodies.find((b) => b.id === targetId);
    if (!body) return;
    body.impactHeat += 2600;
    notify(`Superheated ${body.name} to ${formatNum(body.totalTemp, 0)} K`);
  };

  const handleDeleteBody = (targetId: number) => {
    const s = stateRef.current;
    const body = s.world.bodies.find((b) => b.id === targetId);
    if (!body) return;
    const name = body.name;
    s.world.removeById(targetId);
    const view = s.views.get(targetId);
    if (view) {
      view.dispose();
      s.views.delete(targetId);
    }
    if (s.selectedBody?.id === targetId) {
      selectBodyById(null);
    }
    if (s.focusBody?.id === targetId) {
      const next = s.world.bodies[0] ?? null;
      s.focusBody = next;
      if (next) focusBodyById(next.id);
    }
    syncQuickList();
    notify(`Removed ${name}`);
  };

  const handleSpawnBelt = () => {
    const s = stateRef.current;
    const host = s.focusBody ?? s.world.bodies[0];
    if (!host) return;
    const count = 18;
    const baseR = host.kind === 'star' ? 2.4 * AU : host.radius * 4.5;
    for (let i = 0; i < count; i++) {
      if (s.world.bodies.length >= s.simConfig.maxBodies) break;
      const ast = createBodyFromTemplate('asteroid');
      const r = baseR * (0.85 + Math.random() * 0.45);
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.25;
      ast.pos = [
        host.pos[0] + Math.cos(ang) * r,
        host.pos[1] + (Math.random() - 0.5) * r * 0.04,
        host.pos[2] + Math.sin(ang) * r,
      ];
      const sol = orbitFor(host, ast.mass, ast.pos, Math.random() * 0.08, (Math.random() - 0.5) * 4 * DEG);
      ast.vel = sol.vel;
      addBodyToScene(ast);
    }
    syncQuickList();
    notify(`Spawned asteroid belt around ${host.name}`);
  };

  const handleExportJson = () => {
    const s = stateRef.current;
    const payload = {
      version: 1,
      time: s.world.time,
      bodies: s.world.bodies.map((b) => ({
        name: b.name,
        kind: b.kind,
        typeLabel: b.typeLabel,
        radius: b.radius,
        mass: b.mass,
        albedo: b.albedo,
        luminosity: b.luminosity,
        surfaceTemp: b.surfaceTemp,
        impactHeat: b.impactHeat,
        composition: b.composition,
        spinPeriod: b.spinPeriod,
        axialTilt: b.axialTilt,
        inertiaFactor: b.inertiaFactor,
        palette: b.palette,
        seed: b.seed,
        pos: b.pos,
        vel: b.vel,
        atmosphere: b.atmosphere,
        ring: b.ring,
        isDebris: b.isDebris,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spacebox-system-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported solar system JSON');
  };

  const handleImportJsonClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed.bodies) || parsed.bodies.length === 0) {
          notify('Invalid system JSON file');
          return;
        }
        const s = stateRef.current;
        for (const view of s.views.values()) view.dispose();
        s.views.clear();
        s.effects?.clear();
        s.world.clear();
        s.world.time = Number(parsed.time) || 0;
        for (const item of parsed.bodies) {
          addBodyToScene(new Body(item));
        }
        const first = s.world.bodies[0];
        if (first) focusBodyById(first.id);
        syncQuickList();
        notify(`Loaded ${s.world.bodies.length} bodies from JSON`);
      } catch {
        notify('Failed to parse JSON system file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#06080f]">
      {/* Dedicated WebGL Mount Container */}
      <div
        ref={canvasHostRef}
        className={`h-full w-full ${armedTemplate ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
      />

      {/* Top Telemetry Bar & Body Quick-Jump Strip */}
      <TopBar
        scenarioId={scenarioId}
        onSelectScenario={(id) => {
          setScenarioId(id);
          loadScenario(id);
        }}
        onResetScenario={() => loadScenario(scenarioId)}
        simTime={simTime}
        bodyCount={totalBodyCount}
        particleCount={particleCount}
        cpuLimited={cpuLimited}
        soundEnabled={soundEnabled}
        onToggleSound={() => {
          const next = !soundEnabled;
          spaceAudio.enabled = next;
          setSoundEnabled(next);
        }}
        bodiesQuickList={bodiesQuickList}
        focusId={focusId}
        selectedId={selectedId}
        onFocusBody={(id) => focusBodyById(id)}
        onSelectAndFocusBody={(id) => {
          focusBodyById(id);
          selectBodyById(id);
        }}
      />

      {/* Body Inspector Drawer (Right-click any planet or body button) */}
      <InspectorDrawer
        snapshot={inspectorSnap}
        onClose={() => selectBodyById(null)}
        onFocus={(id) => focusBodyById(id)}
        onLaunchImpactor={handleLaunchImpactor}
        onAddMoon={handleAddMoon}
        onScaleMass={handleScaleMass}
        onHeatBody={handleHeatBody}
        onDelete={handleDeleteBody}
      />

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className="pointer-events-none fixed left-1/2 top-16 z-30 -translate-x-1/2 rounded-lg border border-cyan-500/35 bg-[#090d16]/95 px-4 py-2 text-xs font-medium text-slate-100 shadow-xl"
        >
          {toastMsg}
        </div>
      )}

      {/* Armed Placement Helper Hint */}
      {armedTemplate && (
        <div className="pointer-events-none fixed left-1/2 top-26 z-20 -translate-x-1/2 rounded-lg border border-amber-500/40 bg-[#090d16]/92 px-3 py-1 text-[11px] text-amber-200">
          Armed: {armedTemplate} ·{' '}
          {placementMode === 'slingshot'
            ? 'Click & drag to aim velocity'
            : placementMode === 'cannon'
            ? `Click anywhere to fire at ${cannonSpeedKms} km/s`
            : 'Click orbital plane to place'}
          {' · '}Esc to cancel
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <ControlDock
        collapsed={dockCollapsed}
        onToggleCollapsed={() => setDockCollapsed((c) => !c)}
        running={running}
        onToggleRunning={() => setRunning((r) => !r)}
        simSpeed={simSpeed}
        onChangeSimSpeed={setSimSpeed}
        armedTemplate={armedTemplate}
        onArmTemplate={setArmedTemplate}
        placementMode={placementMode}
        onChangePlacementMode={(mode) => {
          setPlacementMode(mode);
          if (mode === 'cannon' && !armedTemplate) {
            setArmedTemplate('asteroid');
          }
        }}
        eccentricity={eccentricity}
        onChangeEccentricity={setEccentricity}
        inclinationDeg={inclinationDeg}
        onChangeInclinationDeg={setInclinationDeg}
        cannonSpeedKms={cannonSpeedKms}
        onChangeCannonSpeedKms={setCannonSpeedKms}
        onSpawnBelt={handleSpawnBelt}
        simConfig={simConfig}
        onChangeSimConfig={(patch) => setSimConfig((prev) => ({ ...prev, ...patch }))}
        physicsQuality={physicsQuality}
        onChangePhysicsQuality={setPhysicsQuality}
        graphicsQuality={graphicsQuality}
        onChangeGraphicsQuality={handleChangeGraphics}
        showTrails={showTrails}
        onToggleTrails={() => setShowTrails((v) => !v)}
        showVectors={showVectors}
        onToggleVectors={() => setShowVectors((v) => !v)}
        showGrid={showGrid}
        onToggleGrid={() => setShowGrid((v) => !v)}
        showHabitableZone={showHabitableZone}
        onToggleHabitableZone={() => setShowHabitableZone((v) => !v)}
        collisionLog={collisionLog}
        onExportJson={handleExportJson}
        onImportJson={handleImportJsonClick}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}

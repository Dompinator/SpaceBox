// Wires physics, objects, rendering and interface together.
import { PHYSICS_PRESETS, GRAPHICS, GRAPHICS_PRESETS, DEFAULT_GRAPHICS, setGraphics } from './config/settings.js';
import { BodyStore } from './objects/bodyStore.js';
import { createStar } from './objects/bodyFactory.js';
import { TrailRecorder } from './objects/trailRecorder.js';
import { Simulation } from './physics/simulation.js';
import { CollisionSystem, setupImpact } from './physics/collisions.js';
import { DebrisField } from './physics/debris.js';
import { updateTemperatures } from './physics/thermal.js';
import { createMoon } from './objects/remnants.js';
import { createRenderer } from './render/renderer.js';
import { CameraRig } from './render/cameraRig.js';
import { SceneView } from './render/sceneView.js';
import { Placement } from './interaction/placement.js';
import { bindPointer } from './interaction/pointer.js';
import { Toolbar } from './ui/toolbar.js';
import { AddPanel } from './ui/addPanel.js';
import { Inspector } from './ui/inspector.js';
import { Labels } from './ui/labels.js';
import { Notices } from './ui/notices.js';
import { duration } from './ui/format.js';

const $ = (id) => document.getElementById(id);

const GRAPHICS_KEY = 'planetary.graphics';
// Storage can be unavailable (private windows), so failures are ignored.
function savedGraphics() {
  try {
    const key = localStorage.getItem(GRAPHICS_KEY);
    if (key && Object.hasOwn(GRAPHICS_PRESETS, key)) return key;
  } catch { /* use the default */ }
  return DEFAULT_GRAPHICS;
}

async function main() {
  const viewport = $('viewport');
  const graphics = savedGraphics();
  setGraphics(graphics);
  const { renderer, backend } = await createRenderer(viewport);
  $('backend').textContent = backend;

  const store = new BodyStore();
  const simulation = new Simulation(store, PHYSICS_PRESETS.standard);
  const trails = new TrailRecorder(store);
  const debris = new DebrisField();
  const collisions = new CollisionSystem(store, simulation, debris,
    () => new Worker(new URL('./physics/sph/worker.js', import.meta.url), { type: 'module' }), { templates: true });
  collisions.setParticleTarget(GRAPHICS.particles);
  simulation.onStep = () => {
    trails.record();
    return collisions.detect();
  };
  simulation.debris = debris;
  simulation.budgetMs = 14;
  let moons = 0;
  debris.onPromote = (piece) => {
    const parent = store.bodies.reduce((a, b) => (b.type === 'star' || b.mass < a.mass ? a : b), store.bodies[0]);
    const moon = createMoon(piece, parent, moons++);
    updateTemperatures([moon]);
    store.add(moon);
    notices.show(`${moon.name} accreted from the debris disk.`);
  };

  const canvas = renderer.domElement;
  const rig = new CameraRig(canvas, canvas.clientWidth / canvas.clientHeight);
  const view = new SceneView(store, trails, rig);
  const notices = new Notices($('notice'));
  let selected = null;

  const focus = (body) => { selected = body; rig.focus(body); };
  const inspect = (body) => { selected = body; inspector.open(body); };
  // Keep the view on the same thing while it changes between solid and particles.
  collisions.onAppear = (added, originals) => view.particles.paint(added, originals, (b, d) => view.sample(b, d));
  collisions.onStart = (cloud) => rig.focus(cloud);
  collisions.onFinish = (remnants, cloud) => {
    if (rig.target !== cloud) return;
    if (remnants.length) { selected = remnants[0]; rig.focus(remnants[0], { zoom: false }); }
    else rig.release();
  };
  collisions.onMessage = (text) => notices.show(text);

  const inspector = new Inspector($('inspector'), store, {
    onFocus: focus,
    onDelete: (body) => {
      store.remove(body);
      simulation.refresh();
    },
    onImpact: (body, target, speed, angle) => {
      setupImpact(body, target, speed, angle);
      trails.clear(body);
      simulation.refresh();
      // Slow enough to watch the approach.
      toolbar.setRate(60 * 60);
      selected = target;
      rig.focus(target);
      rig.goalDistance *= 2;
      inspector.close();
      if (!simulation.running) toolbar.toggle();
    },
    onToggleHold: (body) => {
      body.fixed = !body.fixed;
      if (body.fixed) body.velocity = [0, 0, 0];
      trails.clear(body);
      simulation.refresh();
    },
  });

  const panel = new AddPanel($('add-panel'), store, {
    onCreate: (kind) => {
      placement.start(kind);
      // On narrow screens the panel would cover the space being clicked.
      if (window.innerWidth < 720) showPanel(false);
    },
  });
  const showPanel = (visible) => {
    panel.show(visible);
    $('add-button').setAttribute('aria-expanded', String(visible));
  };

  const placement = new Placement({
    store, simulation, rig, panel, notices,
    scene: view.scene,
    hud: $('placement-hud'),
    onPlaced: (body) => { selected = body; },
  });

  const labels = new Labels($('labels'), store, {
    onSelect: (body) => { selected = body; if (inspector.body) inspector.open(body); },
    onFocus: focus,
    onInspect: inspect,
  });

  const populate = () => {
    const star = store.add(createStar());
    simulation.refresh();
    return star;
  };

  const applyGraphics = (key) => {
    setGraphics(key);
    try { localStorage.setItem(GRAPHICS_KEY, key); } catch { /* not remembered */ }
    collisions.setParticleTarget(GRAPHICS.particles);
    notices.show('Applying graphics quality…', 0);
    // Let the message appear before the surfaces are repainted.
    setTimeout(() => {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, GRAPHICS.maxPixelRatio));
      resize();
      view.applyGraphics();
      const slow = GRAPHICS.particles > 2000 ? ' Collisions will take several times longer to compute.' : '';
      const later = collisions.cloud ? ' The new particle count applies from the next collision.' : '';
      notices.show(`Graphics: ${GRAPHICS.label}, ${GRAPHICS.particles} collision particles.${slow}${later}`);
    }, 50);
  };

  const toolbar = new Toolbar($('toolbar'), simulation, {
    graphics,
    onGraphics: applyGraphics,
    onToggleAdd: () => {
      const opening = $('add-panel').hidden;
      if (!opening) placement.cancel();
      showPanel(opening);
    },
    onNewUniverse: () => {
      if (store.bodies.length > 0 && !window.confirm('Remove everything and start an empty universe?')) return;
      placement.cancel();
      inspector.close();
      notices.hide();
      collisions.reset();
      debris.clear();
      store.clear();
      simulation.reset();
      rig.home(250);
    },
  });
  $('collision-finish').addEventListener('click', () => collisions.finishNow());

  store.subscribe((event, body) => {
    if (event !== 'remove') return;
    if (selected === body) selected = null;
    // Keep the view where it is rather than jumping elsewhere.
    if (rig.target === body) rig.release();
  });

  bindPointer(canvas, rig, store, {
    isPlacing: () => placement.active,
    move: (x, y) => placement.move(x, y),
    place: (x, y, keep) => placement.commit(x, y, canvas.clientWidth, canvas.clientHeight, keep),
    cancel: () => placement.cancel(),
    select: (body) => { if (body) { selected = body; if (inspector.body) inspector.open(body); } },
    inspect,
    focus,
    focusSelected: () => { if (selected) focus(selected); },
    togglePlay: () => toolbar.toggle(),
    escape: () => {
      if (placement.active) placement.cancel();
      else if (!$('add-panel').hidden) showPanel(false);
      else inspector.close();
    },
  });

  const resize = () => {
    renderer.setSize(viewport.clientWidth, viewport.clientHeight);
    rig.resize(viewport.clientWidth / viewport.clientHeight);
  };
  window.addEventListener('resize', resize);

  rig.target = populate();

  let last = performance.now();
  let uiTimer = 0;
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (!collisions.update(dt)) simulation.update(dt);
    trails.assignReferences();
    rig.update(dt);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    placement.update(width, height);
    view.update(collisions, debris);
    labels.update(rig, width, height, selected);
    uiTimer += dt;
    if (uiTimer > 0.1) {
      uiTimer = 0;
      toolbar.update();
      inspector.update();
      const { cloud, snapshot } = collisions;
      $('collision').hidden = !cloud;
      if (cloud) {
        $('collision-text').textContent = `Collision · ${snapshot.count} particles · ${duration(collisions.elapsed)} elapsed${simulation.running ? '' : ' · paused'}`;
      }
    }
    renderer.render(view.scene, rig.camera);
  });

  $('loading').remove();
  // Handle for debugging in the browser console.
  window.planetary = { graphics: GRAPHICS, store, simulation, rig, trails, backend, renderer, view, collisions, debris };
}

main().catch((error) => {
  console.error(error);
  const loading = $('loading');
  if (loading) loading.textContent = `PLANETARY could not start: ${error.message}. A browser with WebGPU or WebGL 2 is required.`;
});

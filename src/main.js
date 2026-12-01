// Wires physics, objects, rendering and interface together.
import { PHYSICS_PRESETS } from './config/settings.js';
import { BodyStore } from './objects/bodyStore.js';
import { createStar } from './objects/bodyFactory.js';
import { TrailRecorder } from './objects/trailRecorder.js';
import { Simulation } from './physics/simulation.js';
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

const $ = (id) => document.getElementById(id);

async function main() {
  const viewport = $('viewport');
  const { renderer, backend } = await createRenderer(viewport);
  $('backend').textContent = backend;

  const store = new BodyStore();
  const simulation = new Simulation(store, PHYSICS_PRESETS.standard);
  const trails = new TrailRecorder(store);
  simulation.onStep = () => trails.record();

  const canvas = renderer.domElement;
  const rig = new CameraRig(canvas, canvas.clientWidth / canvas.clientHeight);
  const view = new SceneView(store, trails, rig);
  const notices = new Notices($('notice'));
  let selected = null;

  const focus = (body) => { selected = body; rig.focus(body); };
  const inspect = (body) => { selected = body; inspector.open(body); };

  const inspector = new Inspector($('inspector'), store, {
    onFocus: focus,
    onDelete: (body) => {
      store.remove(body);
      simulation.refresh();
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

  const toolbar = new Toolbar($('toolbar'), simulation, {
    onToggleAdd: () => {
      const opening = $('add-panel').hidden;
      if (!opening) placement.cancel();
      showPanel(opening);
    },
    onReset: () => {
      if (store.bodies.length > 1 && !window.confirm('Remove every body and start over?')) return;
      placement.cancel();
      rig.release();
      store.clear();
      simulation.reset();
      focus(populate());
      rig.goalDistance = 340000;
    },
  });

  store.subscribe((event, body) => {
    if (event !== 'remove') return;
    if (selected === body) selected = null;
    // Keep the view where it is rather than jumping elsewhere.
    if (rig.target === body) rig.release();
  });

  simulation.onContact = (a, b) => {
    notices.show(`${a.name} and ${b.name} touched. Paused: collisions are not simulated yet. If you press Play they will pass through each other.`, 12000);
  };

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
    simulation.update(dt);
    trails.assignReferences();
    rig.update(dt);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    placement.update(width, height);
    view.update();
    labels.update(rig, width, height, selected);
    uiTimer += dt;
    if (uiTimer > 0.1) {
      uiTimer = 0;
      toolbar.update();
      inspector.update();
    }
    renderer.render(view.scene, rig.camera);
  });

  $('loading').remove();
  // Handle for debugging in the browser console.
  window.planetary = { store, simulation, rig, trails, backend, renderer, view };
}

main().catch((error) => {
  console.error(error);
  const loading = $('loading');
  if (loading) loading.textContent = `PLANETARY could not start: ${error.message}. A browser with WebGPU or WebGL 2 is required.`;
});

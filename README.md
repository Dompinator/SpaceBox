# PLANETARY

A browser-based 3D planetary physics sandbox. No backend and no build step.

**Stage 1** of development: the 3D environment, object creation, placement and
N-body gravity.

## Run it

- **GitHub Pages:** repository Settings → Pages → *Deploy from a branch* →
  `main`, folder `/ (root)`.
- **Locally:** `npm start`, then open <http://localhost:8000>. Opening
  `index.html` directly from disk does not work (browser module rules).

Add `?webgl` to the address to force the WebGL 2 renderer.

## Controls

| Action | Input |
| --- | --- |
| Rotate / zoom / pan | Drag / scroll / right-drag |
| Properties | Right-click a body or its name (touch: long-press) |
| Follow a body | Double-click it, or press F with it selected |
| Place a body | Add → choose a type → click. Shift+click places several |
| Cancel | Esc |
| Play / pause | Space |

## Folder structure

```
index.html          page and interface markup
css/                interface styles
src/
  main.js           connects the modules and runs the frame loop
  config/           constants; physics and graphics settings (kept separate)
  physics/          gravity, integrator, orbits, temperature (no DOM, no Three.js)
  objects/          body generation, body list, trail recording
  render/           WebGPU/WebGL renderer, camera, planets, sky, lines
  interaction/      pointer input and placement
  ui/               toolbar, Add panel, properties sidebar, labels
vendor/three/       Three.js r187 (MIT), stored locally
tests/              physics tests: `npm test` (Node 20+)
```

## What the simulation does

- Every body attracts every other body (direct-sum N-body, velocity Verlet with
  an adaptive time step). Orbits are never scripted.
- Sizes and distances share one scale. Small worlds are marked with dots.
- **Still** bodies are held in place but still attract others, until released.
- Temperature is an instantaneous radiative-equilibrium estimate.
- The trails are recorded motion. The blue ellipse shown while placing is a
  two-body prediction.
- Surfaces are generated procedurally and are decorative.

## Not implemented yet

Collisions and fragmentation (the simulation pauses on contact), SPH, material
physics, moons/asteroids as their own object types, graphics quality levels,
cast shadows and eclipses, rings, saving, and the Tools menu.

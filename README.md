# PLANETARY

A browser-based 3D planetary physics sandbox. No backend and no build step.

**Stage 2** of development: object creation, N-body gravity and particle-based
collisions.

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
| Cause an impact | Properties → Impact → choose target, speed, angle |
| Empty universe | New Universe |

## Folder structure

```
index.html          page and interface markup
css/                interface styles
src/
  main.js           connects the modules and runs the frame loop
  config/           constants; physics and graphics settings (kept separate)
  physics/          gravity, orbits, temperature, collisions, debris (no DOM, no Three.js)
    sph/            particle engine, equations of state, fragments, Web Worker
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
- **Still** places a body at rest (zero velocity). Nothing moves until you press
  Play, then gravity acts on it like on any other body. Use *Hold still* in the
  properties panel to pin a body in place.
- Temperature is an instantaneous radiative-equilibrium estimate.
- The trails are recorded motion. The blue ellipse shown while placing is a
  two-body prediction.
- Surfaces are generated procedurally and are decorative.

## Collisions

When two planets of comparable size are about to touch, both are converted into
particles and simulated with smoothed-particle hydrodynamics (SPH): self-gravity,
pressure, shock heating, iron cores and rocky mantles (Tillotson equation of
state), and a polytrope for gas giants. Nothing is scripted. Afterwards the
gravitationally bound pieces become new bodies and the rest become debris.

While a collision runs, simulated time advances only as fast as the particles can
be computed (typically a minute or two of waiting for half a day of impact).
**Finish now** ends it early.

### Settings

| Graphics | Particles | Textures |
| --- | --- | --- |
| Potato | 300 | 256 px |
| Low | 500 | 512 px |
| Medium (default) | 800 | 1024 px |
| High | 1800 | 1536 px |
| Ultra | 4000 | 2048 px |

Graphics also changes sphere detail, star count, resolution and atmospheres.
Cost grows with the square of the particle count, so Ultra collisions can take
many minutes. **Physics** (Fast, Standard, High) sets the time step.

Anything hitting a star, and impactors below 1/40 of the target's mass or 0.01
Earth masses, are absorbed without particles.

### Limits of the model

- A few thousand particles at most: broad outcomes are meaningful, fine detail
  is not, and results differ somewhat between quality levels.
- No material strength, so solids behave as fluids.
- Water is treated as rock; atmospheres are not simulated.
- Debris is a small N-body disk: pieces attract each other and the bodies, and
  stick when they touch outside a body's Roche limit. Collision radii are inflated
  (as in Kokubo & Ida) because the sampled disk has far fewer pieces than a real
  one. A lump over 0.002 Earth masses becomes a real Moon body. A Theia-like
  impact (0.1 Earth masses, 45 degrees) forms a small moon after about a year of
  simulated time; a full Moon-mass satellite needs more particles than a browser
  can simulate.
- Time never slows for a collision. The world keeps its chosen speed and the
  colliding bodies move as one mass under gravity, while the particles inside
  are computed as fast as the worker can manage and never run ahead of the
  world's clock, so a heavy collision plays out in slow motion rather than
  stopping everything. Outside gravity on the particles inside the cloud
  (tides) is ignored while it runs.
- Add menu: random planets, plus named Stars (Sun, Arcturus, Proxima Centauri,
  Sirius, Betelgeuse, Stephenson 2-18; the last two have uncertain masses),
  Asteroids (Apophis, 20 m to 300 km) and Moons (Europa, Titan, Ganymede, Moon).
  Stars that touch merge into one body.
- Every planet keeps a relaxed particle set ready in the background. Until it
  touches something, the planet is drawn as a smooth sphere; once it does, the
  particles are drawn with each pixel looking up the planet's own surface
  texture, so the change is hard to see. Only planets in contact are simulated;
  simulating every planet's particles all the time is not possible in a browser.
- While particles exist, other bodies feel them as a single mass at their centre.
- Remnant radii use the same mass-radius relations as new planets. Spin is capped
  at the break-up rate. Impact heat does not cool over time.

## Not implemented yet

GPU compute for collisions, moons and asteroids as their own object types,
cast shadows and eclipses, rings, saving, and the Tools
menu.

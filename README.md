# SpaceBox — 3D Planetary Collision & N-Body Sandbox

Hyper-realistic SI-unit 3D N-body gravitational simulator, solar system architect, and planetary collision sandbox powered by Three.js, React, and TypeScript.

## Physics & Features

- **Symplectic N-Body Gravity**: 4th-order Yoshida & 2nd-order Leapfrog integrators with encounter-aware sub-stepping to prevent high-velocity tunneling.
- **Physical Particle Crash & Ejecta Swarm**: High-capacity typed-array SI particle swarm driven by real N-body gravity, Stefan-Boltzmann radiative cooling with blackbody thermal emission, and physical surface re-impact/accretion.
- **Quality-Scaled Particle Budgets**: `LOW` (600), `MEDIUM` (1,800), `HIGH` (4,000), and `ULTRA` (7,500) active SI crash particles with matching macro fragment counts.
- **Leinhardt & Stewart (2012) Impact Regimes**: Grazing hit-and-run tidal shearing, cratering ejecta curtains, catastrophic disruption, super-catastrophic fragmentation, and Roche limit tidal shredding.
- **Thermal Magma Shaders & Procedural Worlds**: Custom GLSL magma impact scars, atmospheric Rayleigh limb scattering, procedural planetary textures, Cassini rings with real-time planet shadow casting, and procedural impact audio.
- **6 Scenarios**: Our Solar System, Earth–Theia Giant Impact, Roche Limit Shredding, Binary Star Billiards, Jovian Moon System, and sunless Empty Sandbox.

## Development & GitHub Pages Build

```bash
npm install
npm run dev
npm run build
```

Static production bundles output to `dist/` with relative asset paths (`base: './'`) for direct GitHub Pages hosting (`gh-pages` branch).

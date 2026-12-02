// Turns a planet into equal-mass particles with a plausible internal structure.
// The engine then relaxes them towards hydrostatic equilibrium.

import { G } from '../../config/constants.js';
import { ROCK, IRON, GAS, MATERIALS } from './eos.js';

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

// Radius enclosing a given mass fraction.
function radiusProfile(spec, coreShare) {
  const R = spec.radius;
  if (spec.gas) {
    // n = 1 polytrope: M(x) ∝ sin x − x cos x with x = πr/R.
    return (f) => {
      let lo = 0;
      let hi = Math.PI;
      for (let i = 0; i < 40; i++) {
        const x = (lo + hi) / 2;
        if ((Math.sin(x) - x * Math.cos(x)) / Math.PI < f) lo = x;
        else hi = x;
      }
      return (lo / Math.PI) * R;
    };
  }
  // Two uniform layers: a core about 2.4 times denser than the mantle.
  const contrast = 2.4;
  const coreVolume = (coreShare / contrast) / (coreShare / contrast + 1 - coreShare);
  return (f) => {
    const v = f < coreShare
      ? (f / coreShare) * coreVolume
      : coreVolume + ((f - coreShare) / (1 - coreShare)) * (1 - coreVolume);
    return Math.cbrt(v) * R;
  };
}

/**
 * spec: { mass, radius, gas, coreFraction, position, velocity, spin: [x,y,z] }
 * Returns particles in the body's own frame (centred on the origin, at rest).
 */
export function buildParticles(spec, count, random) {
  const coreShare = spec.gas ? 0 : Math.min(0.9, Math.max(0, spec.coreFraction));
  const radiusAt = radiusProfile(spec, coreShare);
  const particles = [];
  const mass = spec.mass / count;
  const shellSize = Math.max(8, Math.round(count ** (2 / 3) * 0.9));
  for (let start = 0; start < count; start += shellSize) {
    const n = Math.min(shellSize, count - start);
    const turn = random() * Math.PI * 2;
    const flip = random() < 0.5 ? -1 : 1;
    for (let k = 0; k < n; k++) {
      const f = (start + n / 2) / count;
      const y = flip * (1 - (2 * (k + 0.5)) / n);
      const ring = Math.sqrt(1 - y * y);
      const angle = turn + GOLDEN * k;
      // A little radial scatter within the shell avoids artificial layering.
      const r = radiusAt(Math.min(1, Math.max(0, f + ((random() - 0.5) * n * 0.7) / count)));
      const material = spec.gas ? GAS : (start + n / 2) / count < coreShare ? IRON : ROCK;
      particles.push({
        x: r * ring * Math.cos(angle),
        y: r * y,
        z: r * ring * Math.sin(angle),
        mass,
        material,
        u: MATERIALS[material].u0,
        K: spec.gas ? (2 * G * spec.radius ** 2) / Math.PI : 0,
        depth: r / spec.radius,
      });
    }
  }
  const spacing = Math.cbrt(((4 / 3) * Math.PI * spec.radius ** 3) / count);
  for (const p of particles) p.h = 1.3 * spacing;
  return particles;
}

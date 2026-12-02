// Estimated surface (or cloud-top) temperature from instantaneous radiative
// equilibrium. There is no thermal inertia yet.

import { STEFAN_BOLTZMANN } from '../config/constants.js';
import { distance } from './vec3.js';

export function updateTemperatures(bodies) {
  const stars = bodies.filter((b) => b.type === 'star');
  for (const b of bodies) {
    if (b.type === 'star') continue;
    let flux = 0;
    for (const s of stars) {
      const d = Math.max(distance(b.position, s.position), s.radius);
      flux += s.luminosity / (4 * Math.PI * d * d);
    }
    // 2.7 K floor is the cosmic microwave background.
    const absorbed = (flux * (1 - b.albedo)) / (4 * STEFAN_BOLTZMANN);
    b.temperature = (absorbed + b.internalTemperature ** 4 + 2.725 ** 4) ** 0.25 + b.greenhouse + b.impactHeat;
  }
}

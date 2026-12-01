import type { Body } from './body';
import { SIGMA } from './constants';

export function equilibriumTemperature(body: Body, stars: Body[]): number {
  if (body.kind === 'star') return body.surfaceTemp;
  if (body.kind === 'blackhole') return 2.7;
  let flux = 0;
  for (const s of stars) {
    const dx = body.pos[0] - s.pos[0];
    const dy = body.pos[1] - s.pos[1];
    const dz = body.pos[2] - s.pos[2];
    const d2 = Math.max(dx * dx + dy * dy + dz * dz, 1);
    flux += s.luminosity / (4 * Math.PI * d2);
  }
  if (flux <= 0) return 2.7;
  return Math.max(2.7, Math.pow(((1 - body.albedo) * flux) / (4 * SIGMA), 0.25));
}

/**
 * Radiative Stefan-Boltzmann cooling of impact-heated surfaces and crater scars.
 * Scaled thermal skin capacity allows realistic cooling visible across sim timescales.
 */
export function stepThermalCooling(body: Body, stars: Body[], dt: number, enableCooling: boolean): void {
  if (body.kind === 'star' || body.kind === 'blackhole') {
    if (body.impactHeat > 0) {
      body.impactHeat = Math.max(0, body.impactHeat * Math.exp(-dt / (86400 * 10)));
    }
    return;
  }

  const eq = equilibriumTemperature(body, stars);
  // Blend base equilibrium slowly toward stellar equilibrium
  body.surfaceTemp += (eq - body.surfaceTemp) * Math.min(1, dt / (86400 * 30));

  if (!enableCooling) return;

  if (body.impactHeat > 0.5) {
    const tTotal = body.surfaceTemp + body.impactHeat;
    const area = 4 * Math.PI * body.radius * body.radius;
    const radPower = area * SIGMA * (tTotal ** 4 - body.surfaceTemp ** 4);
    // Effective radiating crust/magma ocean thermal mass (~1% of planet mass participates rapidly)
    const cp = 1050; // J/(kg*K) silicate specific heat
    const activeMass = Math.max(1e12, body.mass * 0.008);
    const dT = (radPower * dt) / (activeMass * cp);
    body.impactHeat = Math.max(0, body.impactHeat - Math.min(body.impactHeat * 0.65, dT));
  } else {
    body.impactHeat = 0;
  }

  // Cool localized impact scars
  for (let i = body.impactScars.length - 1; i >= 0; i--) {
    const scar = body.impactScars[i];
    // Hotter scars radiate faster
    const coolingRate = 1 / (86400 * 45);
    scar.heat *= Math.exp(-dt * coolingRate * (1 + scar.peakTemp / 3000));
    if (scar.heat < 0.015) {
      body.impactScars.splice(i, 1);
    }
  }
}

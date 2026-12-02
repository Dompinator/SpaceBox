// Equations of state. Rock and iron use the Tillotson equation (Tillotson 1962;
// constants for basalt from Benz & Asphaug 1999, iron from Melosh 1989).
// Giant-planet gas uses an n = 1 polytrope plus a thermal term for shock heating.
//
// There is no material strength: solids behave as fluids, which is a good
// approximation for bodies whose shape is set by their own gravity.

export const ROCK = 0;
export const IRON = 1;
export const GAS = 2;

export const MATERIALS = [
  { name: 'rock', rho0: 2700, A: 2.67e10, B: 2.67e10, E0: 4.87e8, a: 0.5, b: 1.5, alpha: 5, beta: 5, eiv: 4.72e6, ecv: 1.82e7, u0: 1e5, heatCapacity: 1000 },
  { name: 'iron', rho0: 7800, A: 1.28e11, B: 1.05e11, E0: 9.5e6, a: 0.5, b: 1.5, alpha: 5, beta: 5, eiv: 2.4e6, ecv: 8.67e6, u0: 1e5, heatCapacity: 600 },
  { name: 'gas', rho0: 100, gamma: 5 / 3, u0: 1e6, heatCapacity: 12000 },
];

/**
 * Writes pressure (Pa) into out[0] and sound speed (m/s) into out[1].
 * `K` is the polytropic constant, used only by gas.
 */
export function equationOfState(material, rho, u, K, out) {
  const m = MATERIALS[material];
  if (material === GAS) {
    const thermal = (m.gamma - 1) * rho * Math.max(0, u - m.u0);
    const p = K * rho * rho + thermal;
    out[0] = p;
    out[1] = Math.sqrt(2 * K * rho + (m.gamma * thermal) / rho);
    return out;
  }
  const eta = rho / m.rho0;
  const mu = eta - 1;
  const w = u / (m.E0 * eta * eta) + 1;
  const condensed = (m.a + m.b / w) * rho * u + m.A * mu + m.B * mu * mu;
  let p = condensed;
  if (rho < m.rho0 && u > m.eiv) {
    const z = m.rho0 / rho - 1;
    const vapour = m.a * rho * u
      + ((m.b * rho * u) / w + m.A * mu * Math.exp(-m.beta * z)) * Math.exp(-m.alpha * z * z);
    if (u >= m.ecv) p = vapour;
    else p = ((u - m.eiv) * vapour + (m.ecv - u) * condensed) / (m.ecv - m.eiv);
  }
  // No tension: material that is pulled apart separates.
  out[0] = Math.max(0, p);
  // Bulk estimate of the sound speed, never below a small floor.
  out[1] = Math.sqrt(Math.max(m.A / m.rho0, (m.A + 2 * m.B * Math.max(0, mu)) / rho * Math.max(eta, 1)) * 1 + Math.max(0, p) / rho);
  return out;
}

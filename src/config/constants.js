// Physical constants. Everything in the simulation is SI (m, kg, s, K).
export const G = 6.6743e-11;
export const AU = 1.495978707e11;
export const DAY = 86400;
export const YEAR = 365.25 * DAY;
export const STEFAN_BOLTZMANN = 5.670374e-8;

export const EARTH_MASS = 5.9722e24;
export const EARTH_RADIUS = 6.371e6;
export const JUPITER_MASS = 1.89813e27;
export const SUN_MASS = 1.98847e30;
export const SUN_RADIUS = 6.957e8;
export const SUN_LUMINOSITY = 3.828e26;

// Rendering only: one scene unit is 1000 km. Sizes and distances share this
// scale, so nothing is exaggerated.
export const METERS_PER_UNIT = 1e6;

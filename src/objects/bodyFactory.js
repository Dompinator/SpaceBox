// Creates bodies with randomized but physically consistent properties.

import { EARTH_MASS, EARTH_RADIUS, SUN_MASS, SUN_RADIUS, SUN_LUMINOSITY } from '../config/constants.js';
import { createRandom } from './random.js';

let nextId = 1;
export const newId = () => nextId++;

const SYLLABLES_A = ['Ka', 'Ve', 'Or', 'Ta', 'Ny', 'Zel', 'Ar', 'Io', 'Mer', 'Sol', 'Cy', 'Ela', 'Du', 'Hy'];
const SYLLABLES_B = ['ra', 'lon', 'this', 'mir', 'dra', 'phe', 'nor', 'vex', 'ria', 'tan', 'dus', 'ne'];

function randomName(rng) {
  return `${rng.pick(SYLLABLES_A)}${rng.pick(SYLLABLES_B)}-${Math.floor(rng.range(10, 99))}`;
}

export function baseBody(fields) {
  return {
    id: newId(),
    position: [0, 0, 0],
    velocity: [0, 0, 0],
    acceleration: [0, 0, 0],
    fixed: false,
    rotationAngle: 0,
    temperature: 0,
    internalTemperature: 0,
    greenhouse: 0,
    albedo: 0,
    luminosity: 0,
    impactHeat: 0,
    spinAxis: null,
    ...fields,
  };
}

// Rocky mass-radius relation. From 1 Earth mass up this is Zeng, Sasselov &
// Jacobsen (2016); below it a steeper exponent matches Mars and the Moon.
// Water raises the radius slightly.
export function rockyRadius(massEarths, coreFraction, waterFraction) {
  const exponent = massEarths < 1 ? 0.3 : 1 / 3.7;
  return (1.07 - 0.21 * coreFraction) * massEarths ** exponent * (1 + 0.4 * waterFraction) * EARTH_RADIUS;
}

function createRocky(rng, { minMass, maxMass, type }) {
  const massEarths = rng.logRange(minMass, maxMass);
  const core = rng.range(0.15, 0.38);
  const water = rng.next() < 0.4 ? rng.range(0.001, 0.03) : 0;
  // Heavier worlds hold thicker atmospheres.
  const hasAtmosphere = massEarths > 0.3 && (massEarths > 0.8 || rng.next() < 0.5);
  const albedo = hasAtmosphere ? rng.range(0.22, 0.4) : rng.range(0.08, 0.2);
  const metal = core;
  const silicate = 1 - core - water;
  const composition = [['Silicate rock', silicate], ['Iron-nickel core', metal]];
  if (water > 0) composition.push(['Water', water]);
  return baseBody({
    type,
    mass: massEarths * EARTH_MASS,
    radius: rockyRadius(massEarths, core, water),
    composition,
    albedo,
    greenhouse: hasAtmosphere ? rng.range(8, 40) : 0,
    hasAtmosphere,
    waterFraction: water,
    inertiaFactor: 0.33,
    rotationPeriod: rng.logRange(9, 60) * 3600,
    axialTilt: rng.range(0, 35) * (Math.PI / 180),
  });
}

// Observed trend for cold giants: radius grows with mass up to about Jupiter,
// then flattens. Anchors are [Earth masses, Earth radii].
const GIANT_RADII = [[50, 7.2], [95, 9.1], [160, 10.4], [318, 11.2], [600, 11.4], [1000, 11.2]];

export function giantRadius(massEarths) {
  // Stripped giants below the table shrink with mass.
  if (massEarths < GIANT_RADII[0][0]) return GIANT_RADII[0][1] * (massEarths / GIANT_RADII[0][0]) ** 0.4;
  if (massEarths > 1000) return 11.2;
  const i = Math.max(1, GIANT_RADII.findIndex(([m]) => m >= massEarths));
  const [m0, r0] = GIANT_RADII[i - 1];
  const [m1, r1] = GIANT_RADII[i];
  const t = Math.log(massEarths / m0) / Math.log(m1 / m0);
  return r0 + (r1 - r0) * t;
}

function createGasGiant(rng) {
  const massEarths = rng.logRange(55, 950);
  const heavy = Math.min(0.3, rng.range(8, 30) / massEarths);
  const helium = rng.range(0.22, 0.27) * (1 - heavy);
  return baseBody({
    type: 'gas',
    mass: massEarths * EARTH_MASS,
    radius: giantRadius(massEarths) * rng.range(0.97, 1.03) * EARTH_RADIUS,
    composition: [['Hydrogen', 1 - heavy - helium], ['Helium', helium], ['Heavy elements', heavy]],
    albedo: rng.range(0.3, 0.5),
    internalTemperature: rng.range(50, 100),
    hasAtmosphere: true,
    waterFraction: 0,
    inertiaFactor: 0.25,
    rotationPeriod: rng.range(9, 18) * 3600,
    axialTilt: rng.range(0, 30) * (Math.PI / 180),
  });
}

export function createStar() {
  return baseBody({
    name: 'Sol',
    type: 'star',
    seed: 1,
    mass: SUN_MASS,
    radius: SUN_RADIUS,
    temperature: 5772,
    luminosity: SUN_LUMINOSITY,
    composition: [['Hydrogen', 0.735], ['Helium', 0.248], ['Heavy elements', 0.017]],
    inertiaFactor: 0.07,
    rotationPeriod: 25.4 * 86400,
    axialTilt: 7.25 * (Math.PI / 180),
    spinRate: (2 * Math.PI) / (25.4 * 86400),
  });
}

export const CREATORS = {
  small:  { label: 'Add Random Small Planet', create: (rng) => createRocky(rng, { minMass: 0.05, maxMass: 0.5, type: 'small' }) },
  medium: { label: 'Add Random Medium Planet', create: (rng) => createRocky(rng, { minMass: 0.7, maxMass: 1.6, type: 'medium' }) },
  gas:    { label: 'Add Random Gas Giant', create: createGasGiant },
};

export const TYPE_LABELS = { star: 'Star', small: 'Small rocky planet', medium: 'Medium rocky planet', gas: 'Gas giant', fragment: 'Fragment', moon: 'Moon (accreted from debris)' };

export function createBody(kind, seed) {
  const rng = createRandom(seed);
  const body = CREATORS[kind].create(rng);
  body.seed = rng.seed;
  body.name = randomName(rng);
  body.spinRate = (2 * Math.PI) / body.rotationPeriod;
  return body;
}

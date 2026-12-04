// Creates bodies with randomized but physically consistent properties.

import { EARTH_MASS, EARTH_RADIUS, SUN_MASS, SUN_RADIUS, SUN_LUMINOSITY, STEFAN_BOLTZMANN } from '../config/constants.js';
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

// Named presets use measured values (the more uncertain ones are marked).
const DAY_S = 86400;
const SOL = { mass: SUN_MASS, radius: SUN_RADIUS };

function namedStar(name, solarMass, solarRadius, kelvin, rotationDays, seed) {
  const radius = solarRadius * SOL.radius;
  return baseBody({
    name,
    type: 'star',
    seed,
    mass: solarMass * SOL.mass,
    radius,
    temperature: kelvin,
    luminosity: 4 * Math.PI * radius ** 2 * STEFAN_BOLTZMANN * kelvin ** 4,
    composition: [['Hydrogen', 0.735], ['Helium', 0.248], ['Heavy elements', 0.017]],
    inertiaFactor: 0.07,
    rotationPeriod: rotationDays * DAY_S,
    axialTilt: 0,
  });
}

function namedAsteroid(name, diameterM, density, rotationHours, seed) {
  const radius = diameterM / 2;
  return baseBody({
    name,
    type: 'asteroid',
    seed,
    mass: (4 / 3) * Math.PI * radius ** 3 * density,
    radius,
    composition: [['Silicate rock', 0.8], ['Iron-nickel core', 0.2]],
    albedo: 0.15,
    hasAtmosphere: false,
    waterFraction: 0,
    inertiaFactor: 0.4,
    rotationPeriod: rotationHours * 3600,
    axialTilt: 0.3,
  });
}

function namedMoon(name, mass, radius, { albedo, ice, rotationDays, atmosphere = false, greenhouse = 0, seed }) {
  return baseBody({
    name,
    type: 'moon',
    seed,
    mass,
    radius,
    composition: ice > 0
      ? [['Silicate rock', 0.9 - ice], ['Iron-nickel core', 0.1], ['Water ice', ice]]
      : [['Silicate rock', 0.65], ['Iron-nickel core', 0.35]],
    albedo,
    greenhouse,
    hasAtmosphere: atmosphere,
    waterFraction: ice,
    inertiaFactor: 0.33,
    rotationPeriod: rotationDays * DAY_S,   // tidally locked to its planet
    axialTilt: 0,
  });
}

const fixed = (make) => () => make();

export const CREATORS = {
  small:  { group: 'Planets', label: 'Random Small Planet', create: (rng) => createRocky(rng, { minMass: 0.05, maxMass: 0.5, type: 'small' }) },
  medium: { group: 'Planets', label: 'Random Medium (Earth-sized) Planet', create: (rng) => createRocky(rng, { minMass: 0.7, maxMass: 1.6, type: 'medium' }) },
  gas:    { group: 'Planets', label: 'Random Gas Giant', create: createGasGiant },

  'star-sun':        { group: 'Stars', label: 'Sun', create: fixed(() => namedStar('Sun', 1, 1, 5772, 25.4, 1)) },
  'star-arcturus':   { group: 'Stars', label: 'Arcturus', create: fixed(() => namedStar('Arcturus', 1.08, 25.4, 4286, 2 * 365, 2)) },
  'star-proxima':    { group: 'Stars', label: 'Proxima Centauri', create: fixed(() => namedStar('Proxima Centauri', 0.1221, 0.1542, 3042, 83, 3)) },
  'star-sirius':     { group: 'Stars', label: 'Sirius', create: fixed(() => namedStar('Sirius', 2.063, 1.711, 9940, 5.5, 4)) },
  'star-betelgeuse': { group: 'Stars', label: 'Betelgeuse', create: fixed(() => namedStar('Betelgeuse', 16.5, 764, 3600, 36 * 365, 5)) },
  'star-stephenson': { group: 'Stars', label: 'Stephenson 2-18', create: fixed(() => namedStar('Stephenson 2-18', 40, 2150, 3200, 100 * 365, 6)) },

  'ast-apophis': { group: 'Asteroids', label: 'Apophis', create: fixed(() => namedAsteroid('Apophis', 340, 3200, 30.4, 11)) },
  'ast-tiny':    { group: 'Asteroids', label: 'Tiny Asteroid (20 m)', create: fixed(() => namedAsteroid('Tiny Asteroid', 20, 2600, 2, 12)) },
  'ast-small':   { group: 'Asteroids', label: 'Small Asteroid (100 m)', create: fixed(() => namedAsteroid('Small Asteroid', 100, 2600, 5, 13)) },
  'ast-city':    { group: 'Asteroids', label: 'City Killer (1 km)', create: fixed(() => namedAsteroid('City Killer', 1000, 2600, 8, 14)) },
  'ast-country': { group: 'Asteroids', label: 'Country Killer (10 km)', create: fixed(() => namedAsteroid('Country Killer', 10000, 2600, 10, 15)) },
  'ast-planet':  { group: 'Asteroids', label: 'Planet Killer (300 km)', create: fixed(() => namedAsteroid('Planet Killer', 300000, 2600, 9, 16)) },

  'moon-europa':    { group: 'Moons', label: 'Europa', create: fixed(() => namedMoon('Europa', 4.7998e22, 1.5608e6, { albedo: 0.67, ice: 0.08, rotationDays: 3.551, seed: 21 })) },
  'moon-titan':     { group: 'Moons', label: 'Titan', create: fixed(() => namedMoon('Titan', 1.3452e23, 2.5747e6, { albedo: 0.22, ice: 0.4, rotationDays: 15.945, atmosphere: true, greenhouse: 21, seed: 22 })) },
  'moon-ganymede':  { group: 'Moons', label: 'Ganymede', create: fixed(() => namedMoon('Ganymede', 1.4819e23, 2.6341e6, { albedo: 0.43, ice: 0.45, rotationDays: 7.155, seed: 23 })) },
  'moon-moon':      { group: 'Moons', label: 'Moon (Earth\u2019s)', create: fixed(() => namedMoon('Moon', 7.342e22, 1.7374e6, { albedo: 0.12, ice: 0, rotationDays: 27.32, seed: 24 })) },
};

export const TYPE_LABELS = { star: 'Star', small: 'Small rocky planet', medium: 'Medium rocky planet', gas: 'Gas giant', fragment: 'Fragment', asteroid: 'Asteroid', moon: 'Moon (accreted from debris)' };

export function createBody(kind, seed) {
  const rng = createRandom(seed);
  const body = CREATORS[kind].create(rng);
  body.seed ??= rng.seed;
  body.name ??= randomName(rng);
  body.spinRate = (2 * Math.PI) / body.rotationPeriod;
  return body;
}

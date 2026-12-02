// Turns the bound pieces left after a collision into new bodies. Mass, momentum,
// composition, heating and spin come from the particles; radius comes from the
// same mass-radius relations used for new planets.

import { G, EARTH_MASS, EARTH_RADIUS } from '../config/constants.js';
import { baseBody, rockyRadius, giantRadius } from './bodyFactory.js';
import { add, sub, scale, cross, length, distance } from '../physics/vec3.js';
import { IRON, ROCK, GAS } from '../physics/sph/eos.js';

// Hottest surface a rocky body shows: above this, rock vapour hides what is below.
const MAX_ROCK_SURFACE_HEAT = 2000;
const MAX_GAS_SURFACE_HEAT = 1000;

const share = (body, name) => body.composition.find(([n]) => n === name)?.[1] ?? 0;

function radiusFor(mass, materials, water) {
  const earths = mass / EARTH_MASS;
  if (materials[GAS] > mass / 2) return giantRadius(earths) * EARTH_RADIUS;
  const core = Math.min(0.9, materials[IRON] / mass);
  return rockyRadius(earths, core, water);
}

// Pieces whose finished radii would overlap are one body.
function mergeOverlapping(clumps) {
  const list = clumps.map((c) => ({ ...c, materials: [...c.materials], sources: new Map(c.sources) }));
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < list.length && !merged; i++) {
      for (let j = i + 1; j < list.length && !merged; j++) {
        const a = list[i], b = list[j];
        if (distance(a.position, b.position) > 1.02 * (radiusFor(a.mass, a.materials, 0) + radiusFor(b.mass, b.materials, 0))) continue;
        const m = a.mass + b.mass;
        const position = scale(add(scale(a.position, a.mass), scale(b.position, b.mass)), 1 / m);
        const velocity = scale(add(scale(a.velocity, a.mass), scale(b.velocity, b.mass)), 1 / m);
        const orbital = (c) => scale(cross(sub(c.position, position), sub(c.velocity, velocity)), c.mass);
        a.angularMomentum = [a.angularMomentum, b.angularMomentum, orbital(a), orbital(b)].reduce(add);
        a.heating = (a.heating * a.mass + b.heating * b.mass) / m;
        for (let k = 0; k < 3; k++) a.materials[k] += b.materials[k];
        for (const [id, value] of b.sources) a.sources.set(id, (a.sources.get(id) ?? 0) + value);
        Object.assign(a, { mass: m, position, velocity, particles: a.particles + b.particles });
        list.splice(j, 1);
        merged = true;
      }
    }
  }
  return list.sort((a, b) => b.mass - a.mass);
}

/** `originals` maps body id -> the body as it was before the collision. */
export function createRemnants(clumps, originals) {
  const used = new Set();
  return mergeOverlapping(clumps).map((c) => {
    const ranked = [...c.sources].sort((a, b) => b[1] - a[1]);
    const parent = originals.get(ranked[0][0]) ?? [...originals.values()][0];
    const gas = c.materials[GAS] > c.mass / 2;

    // Water and gas make-up follow the bodies the material came from.
    let water = 0, helium = 0, hydrogen = 0, heavy = 0;
    for (const [id, m] of c.sources) {
      const source = originals.get(id);
      if (!source) continue;
      water += m * share(source, 'Water');
      hydrogen += m * share(source, 'Hydrogen');
      helium += m * share(source, 'Helium');
      heavy += m * share(source, 'Heavy elements');
    }
    water = Math.min(water, c.materials[ROCK]) / c.mass;
    const iron = c.materials[IRON] / c.mass;
    const rock = c.materials[ROCK] / c.mass - water;
    let composition;
    if (c.materials[GAS] > 0) {
      const light = hydrogen + helium || 1;
      const gasShare = (c.materials[GAS] / c.mass) * (light / (light + heavy || 1));
      composition = [
        ['Hydrogen', (gasShare * hydrogen) / light],
        ['Helium', (gasShare * helium) / light],
        ['Heavy elements', c.materials[GAS] / c.mass - gasShare],
        ['Silicate rock', rock], ['Iron-nickel core', iron], ['Water', water],
      ];
    } else composition = [['Silicate rock', rock], ['Iron-nickel core', iron], ['Water', water]];
    composition = composition.filter(([, f]) => f > 1e-6);

    const earths = c.mass / EARTH_MASS;
    const type = gas ? 'gas' : earths < 0.02 ? 'fragment' : earths < 0.6 ? 'small' : 'medium';
    const radius = radiusFor(c.mass, c.materials, water);
    const inertiaFactor = gas ? 0.25 : 0.33;
    // Spin from the particles, limited to the break-up rate of the finished body.
    const inertia = inertiaFactor * c.mass * radius ** 2;
    const momentum = length(c.angularMomentum);
    const spinRate = Math.max(1e-7, Math.min(momentum / inertia, 0.9 * Math.sqrt((G * c.mass) / radius ** 3)));
    const spinAxis = momentum > 0 ? scale(c.angularMomentum, 1 / momentum) : [0, 1, 0];
    const intact = !used.has(parent.id);
    used.add(parent.id);
    // A violently heated rocky world loses its atmosphere.
    const keepsAtmosphere = intact && parent.hasAtmosphere && earths > 0.3 && c.heating < 1000;

    return baseBody({
      name: intact ? parent.name : `${parent.name.slice(0, 28)} fragment`,
      type,
      seed: (parent.seed + 7919 * used.size + c.particles) >>> 0,
      mass: c.mass,
      radius,
      composition,
      position: [...c.position],
      velocity: [...c.velocity],
      albedo: parent.albedo,
      greenhouse: keepsAtmosphere ? parent.greenhouse : 0,
      internalTemperature: gas ? parent.internalTemperature : 0,
      impactHeat: Math.min(parent.impactHeat + c.heating, gas ? MAX_GAS_SURFACE_HEAT : MAX_ROCK_SURFACE_HEAT),
      hasAtmosphere: gas || keepsAtmosphere,
      waterFraction: water,
      inertiaFactor,
      spinRate,
      rotationPeriod: (2 * Math.PI) / spinRate,
      spinAxis,
      axialTilt: Math.acos(Math.min(1, Math.max(-1, spinAxis[1]))),
    });
  });
}

/** A lump of debris that grew to moon size becomes an ordinary body. */
export function createMoon(piece, parent, index = 0) {
  const iron = piece.material === IRON ? 0.6 : 0.2;
  const earths = piece.mass / EARTH_MASS;
  const radius = rockyRadius(earths, iron, 0);
  const spinRate = 2e-5;
  return baseBody({
    name: `${(parent?.name ?? 'Debris').slice(0, 26)} moon ${index + 1}`,
    type: 'moon',
    seed: ((parent?.seed ?? 1) + 104729 * (index + 1)) >>> 0,
    mass: piece.mass,
    radius,
    composition: [['Silicate rock', 1 - iron], ['Iron-nickel core', iron]],
    position: [...piece.position],
    velocity: [...piece.velocity],
    albedo: 0.12,
    impactHeat: 800,
    waterFraction: 0,
    inertiaFactor: 0.33,
    spinRate,
    rotationPeriod: (2 * Math.PI) / spinRate,
    spinAxis: [0, 1, 0],
    axialTilt: 0,
  });
}

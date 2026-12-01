import { Body, resetBodyIds } from './body';
import {
  AU,
  DEG,
  HR,
  L_SUN,
  M_EARTH,
  M_JUPITER,
  M_MOON,
  M_SUN,
  R_EARTH,
  R_JUPITER,
  R_MOON,
  R_SUN,
} from './constants';
import { orbitFor } from './orbits';
import type { BodyInit } from './types';

export type BodyTemplateId =
  | 'sun'
  | 'red-dwarf'
  | 'blue-giant'
  | 'black-hole'
  | 'terran'
  | 'rocky'
  | 'lava'
  | 'ice'
  | 'gas-giant'
  | 'ringed-giant'
  | 'moon'
  | 'asteroid';

export interface BodyTemplate {
  id: BodyTemplateId;
  label: string;
  category: 'Star' | 'Planet' | 'Minor';
  summary: string;
  accent: string;
}

export const BODY_TEMPLATES: BodyTemplate[] = [
  { id: 'sun', label: 'Yellow Star', category: 'Star', summary: '1.0 M☉ G-type', accent: '#fbbf24' },
  { id: 'red-dwarf', label: 'Red Dwarf', category: 'Star', summary: '0.35 M☉ M-type', accent: '#f97316' },
  { id: 'blue-giant', label: 'Blue Giant', category: 'Star', summary: '4.5 M☉ B-type', accent: '#38bdf8' },
  { id: 'black-hole', label: 'Black Hole', category: 'Star', summary: '5 M☉ Singularity', accent: '#a855f7' },
  { id: 'terran', label: 'Terran World', category: 'Planet', summary: '1.0 M⊕ Ocean/Land', accent: '#3b82f6' },
  { id: 'rocky', label: 'Rocky Planet', category: 'Planet', summary: '0.4 M⊕ Silicate', accent: '#d97706' },
  { id: 'lava', label: 'Lava World', category: 'Planet', summary: '1.3 M⊕ Molten', accent: '#ef4444' },
  { id: 'ice', label: 'Ice World', category: 'Planet', summary: '0.6 M⊕ Cryo', accent: '#67e8f9' },
  { id: 'gas-giant', label: 'Gas Giant', category: 'Planet', summary: '318 M⊕ Jovian', accent: '#eab308' },
  { id: 'ringed-giant', label: 'Ringed Giant', category: 'Planet', summary: '95 M⊕ Saturnian', accent: '#fde047' },
  { id: 'moon', label: 'Moon', category: 'Minor', summary: '0.012 M⊕ Satellite', accent: '#94a3b8' },
  { id: 'asteroid', label: 'Impactor', category: 'Minor', summary: 'Fast iron asteroid', accent: '#f43f5e' },
];

const SYL = ['ka', 've', 'lor', 'xi', 'tha', 'mun', 'ora', 'dra', 'pel', 'zen', 'ri', 'sol', 'nar', 'eth', 'bel', 'cor'];
function randName(prefix?: string): string {
  let s = '';
  const n = 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < n; i++) s += SYL[Math.floor(Math.random() * SYL.length)];
  const base = s[0].toUpperCase() + s.slice(1);
  return prefix ? `${prefix}-${base}` : `${base}-${Math.floor(10 + Math.random() * 890)}`;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const sphereMass = (r: number, rho: number) => (4 / 3) * Math.PI * r ** 3 * rho;

export function createBodyFromTemplate(templateId: BodyTemplateId, customName?: string): Body {
  const seed = Math.floor(Math.random() * 1e9);

  switch (templateId) {
    case 'sun':
      return new Body({
        name: customName ?? 'Sun',
        kind: 'star',
        typeLabel: 'G-type main-sequence star',
        radius: R_SUN,
        mass: M_SUN,
        luminosity: L_SUN,
        surfaceTemp: 5772,
        albedo: 0,
        composition: [
          { name: 'Hydrogen', pct: 73.5 },
          { name: 'Helium', pct: 24.9 },
          { name: 'Heavier elements', pct: 1.6 },
        ],
        spinPeriod: 25.4 * 24 * HR,
        axialTilt: 7.25 * DEG,
        inertiaFactor: 0.07,
        palette: { style: 'star', colors: ['#ff7b1c', '#ffd25a', '#fff4cc'] },
        seed,
      });

    case 'red-dwarf':
      return new Body({
        name: customName ?? randName('Gliese'),
        kind: 'star',
        typeLabel: 'M-type red dwarf star',
        radius: R_SUN * 0.42,
        mass: M_SUN * 0.35,
        luminosity: L_SUN * 0.025,
        surfaceTemp: 3350,
        albedo: 0,
        composition: [
          { name: 'Hydrogen', pct: 71 },
          { name: 'Helium', pct: 27 },
          { name: 'Heavier elements', pct: 2 },
        ],
        spinPeriod: 18 * 24 * HR,
        axialTilt: 4 * DEG,
        inertiaFactor: 0.1,
        palette: { style: 'star', colors: ['#b91c1c', '#f97316', '#fde047'] },
        seed,
      });

    case 'blue-giant':
      return new Body({
        name: customName ?? randName('Rigel'),
        kind: 'star',
        typeLabel: 'B-type blue giant star',
        radius: R_SUN * 2.3,
        mass: M_SUN * 4.5,
        luminosity: L_SUN * 35,
        surfaceTemp: 14500,
        albedo: 0,
        composition: [
          { name: 'Hydrogen', pct: 74 },
          { name: 'Helium', pct: 24.5 },
          { name: 'Metals', pct: 1.5 },
        ],
        spinPeriod: 6 * 24 * HR,
        axialTilt: 5 * DEG,
        inertiaFactor: 0.06,
        palette: { style: 'star', colors: ['#1d4ed8', '#38bdf8', '#e0f2fe'] },
        seed,
      });

    case 'black-hole':
      return new Body({
        name: customName ?? randName('Cygnus'),
        kind: 'blackhole',
        typeLabel: 'Stellar-mass black hole',
        radius: R_SUN * 0.25, // Visual accretion/horizon scale
        mass: M_SUN * 5.0,
        luminosity: L_SUN * 0.05,
        surfaceTemp: 0,
        albedo: 0,
        composition: [{ name: 'Degenerate singularity', pct: 100 }],
        spinPeriod: 4 * HR,
        axialTilt: 14 * DEG,
        inertiaFactor: 0.2,
        palette: { style: 'blackhole', colors: ['#000000', '#f97316', '#38bdf8'] },
        seed,
      });

    case 'terran': {
      const r = rand(0.9, 1.2) * R_EARTH;
      const rho = rand(5100, 5700);
      return new Body({
        name: customName ?? randName(),
        kind: 'terran',
        typeLabel: 'Temperate ocean planet',
        radius: r,
        mass: sphereMass(r, rho),
        albedo: 0.31,
        surfaceTemp: 288,
        composition: [
          { name: 'Silicates', pct: 66.5 },
          { name: 'Iron / nickel', pct: 32.5 },
          { name: 'Water / volatiles', pct: 1.0 },
        ],
        spinPeriod: rand(14, 30) * HR,
        axialTilt: rand(12, 28) * DEG,
        inertiaFactor: 0.33,
        palette: { style: 'terran', colors: ['#0a2463', '#1e6091', '#3f7d20', '#9b8b62'] },
        atmosphere: { color: '#58b4ff', density: 0.85 },
        seed,
      });
    }

    case 'rocky': {
      const r = rand(0.45, 0.85) * R_EARTH;
      const rho = rand(3900, 5400);
      return new Body({
        name: customName ?? randName(),
        kind: 'rocky',
        typeLabel: 'Silicate terrestrial planet',
        radius: r,
        mass: sphereMass(r, rho),
        albedo: 0.22,
        surfaceTemp: 240,
        composition: [
          { name: 'Silicates', pct: 70 },
          { name: 'Iron / nickel', pct: 30 },
        ],
        spinPeriod: rand(18, 80) * HR,
        axialTilt: rand(2, 30) * DEG,
        inertiaFactor: 0.36,
        palette: { style: 'barren', colors: ['#78350f', '#c26d42'] },
        atmosphere: { color: '#e69d6c', density: 0.3 },
        seed,
      });
    }

    case 'lava': {
      const r = rand(0.85, 1.35) * R_EARTH;
      const rho = rand(4900, 6200);
      return new Body({
        name: customName ?? randName(),
        kind: 'lava',
        typeLabel: 'Tectonic magma world',
        radius: r,
        mass: sphereMass(r, rho),
        albedo: 0.12,
        surfaceTemp: 1550,
        impactHeat: 900,
        composition: [
          { name: 'Molten silicates', pct: 62 },
          { name: 'Iron core', pct: 38 },
        ],
        spinPeriod: rand(10, 45) * HR,
        axialTilt: rand(0, 15) * DEG,
        inertiaFactor: 0.34,
        palette: { style: 'lava', colors: ['#221311', '#991b1b', '#ff6b1a'] },
        atmosphere: { color: '#ff7034', density: 0.5 },
        seed,
      });
    }

    case 'ice': {
      const r = rand(0.45, 1.05) * R_EARTH;
      const rho = rand(1800, 2900);
      return new Body({
        name: customName ?? randName(),
        kind: 'ice',
        typeLabel: 'Cryogenic ice world',
        radius: r,
        mass: sphereMass(r, rho),
        albedo: 0.62,
        surfaceTemp: 95,
        composition: [
          { name: 'Water / methane ice', pct: 64 },
          { name: 'Silicate core', pct: 36 },
        ],
        spinPeriod: rand(12, 48) * HR,
        axialTilt: rand(5, 45) * DEG,
        inertiaFactor: 0.35,
        palette: { style: 'ice', colors: ['#dbeafe', '#7dd3fc'] },
        atmosphere: { color: '#93c5fd', density: 0.35 },
        seed,
      });
    }

    case 'gas-giant': {
      const r = rand(0.75, 1.15) * R_JUPITER;
      const rho = rand(1100, 1600);
      return new Body({
        name: customName ?? randName(),
        kind: 'gas',
        typeLabel: 'Jovian gas giant',
        radius: r,
        mass: sphereMass(r, rho),
        albedo: 0.5,
        surfaceTemp: 165,
        composition: [
          { name: 'Hydrogen', pct: 88.5 },
          { name: 'Helium', pct: 10.2 },
          { name: 'Methane / ammonia', pct: 1.3 },
        ],
        spinPeriod: rand(8, 12) * HR,
        axialTilt: rand(2, 12) * DEG,
        inertiaFactor: 0.25,
        palette: {
          style: 'gas',
          colors: ['#b98051', '#ebd6b0', '#935534', '#f3e7ce', '#c99b68'],
        },
        atmosphere: { color: '#f5d0a9', density: 0.6 },
        seed,
      });
    }

    case 'ringed-giant': {
      const r = rand(0.7, 0.95) * R_JUPITER;
      const rho = rand(650, 950);
      return new Body({
        name: customName ?? randName(),
        kind: 'gas',
        typeLabel: 'Ringed gas giant',
        radius: r,
        mass: sphereMass(r, rho),
        albedo: 0.47,
        surfaceTemp: 134,
        composition: [
          { name: 'Hydrogen', pct: 94.5 },
          { name: 'Helium', pct: 4.5 },
          { name: 'Ices / rock', pct: 1.0 },
        ],
        spinPeriod: 10.7 * HR,
        axialTilt: 26.7 * DEG,
        inertiaFactor: 0.22,
        palette: {
          style: 'gas',
          colors: ['#d8c18b', '#f2e5bd', '#ad9159', '#f7efd4', '#c9ae74'],
        },
        atmosphere: { color: '#fde68a', density: 0.5 },
        ring: {
          innerRadiusRatio: 1.35,
          outerRadiusRatio: 2.45,
          color: '#e7d7b1',
          opacity: 0.85,
        },
        seed,
      });
    }

    case 'moon': {
      const r = rand(0.75, 1.4) * R_MOON;
      const rho = rand(2600, 3600);
      return new Body({
        name: customName ?? randName('Luna'),
        kind: 'rocky',
        typeLabel: 'Natural satellite',
        radius: r,
        mass: sphereMass(r, rho),
        albedo: 0.14,
        surfaceTemp: 220,
        composition: [
          { name: 'Silicates', pct: 80 },
          { name: 'Iron core', pct: 20 },
        ],
        spinPeriod: 48 * HR,
        axialTilt: 6.5 * DEG,
        inertiaFactor: 0.39,
        palette: { style: 'barren', colors: ['#646970', '#b8bec7'] },
        seed,
      });
    }

    case 'asteroid': {
      const r = rand(0.18, 0.45) * R_MOON;
      const rho = rand(4200, 6800);
      return new Body({
        name: customName ?? randName('Imp'),
        kind: 'asteroid',
        typeLabel: 'Iron-silicate impactor',
        radius: r,
        mass: sphereMass(r, rho),
        albedo: 0.12,
        surfaceTemp: 180,
        composition: [
          { name: 'Iron / nickel', pct: 55 },
          { name: 'Silicates', pct: 45 },
        ],
        spinPeriod: 4.5 * HR,
        axialTilt: 22 * DEG,
        inertiaFactor: 0.4,
        palette: { style: 'barren', colors: ['#4a423d', '#94867c'] },
        seed,
      });
    }
  }
}

export type ScenarioId =
  | 'solar-system'
  | 'earth-theia'
  | 'roche-shred'
  | 'binary-chaos'
  | 'jovian-system'
  | 'empty';

export interface ScenarioSpec {
  id: ScenarioId;
  name: string;
  subtitle: string;
  recommendedSpeed: number;
  initialFocusIndex: number;
  cameraOffset: [number, number, number];
  build: () => Body[];
}

function makePlanet(
  init: BodyInit,
  primary: Body,
  orbitRadius: number,
  eccentricity = 0,
  inclinationDeg = 0,
  phaseAngleRad = 0
): Body {
  const b = new Body(init);
  const px = primary.pos[0] + Math.cos(phaseAngleRad) * orbitRadius;
  const pz = primary.pos[2] + Math.sin(phaseAngleRad) * orbitRadius;
  b.pos = [px, primary.pos[1], pz];
  const sol = orbitFor(primary, b.mass, b.pos, eccentricity, inclinationDeg * DEG);
  b.vel = sol.vel;
  return b;
}

export const SCENARIOS: ScenarioSpec[] = [
  {
    id: 'solar-system',
    name: 'Our Solar System',
    subtitle: 'Sun + 8 major planets, Moon, Galilean moons & Saturn rings in SI units',
    recommendedSpeed: 86400 * 3, // 3 days/s
    initialFocusIndex: 0,
    cameraOffset: [0, 260000, 480000],
    build: () => {
      resetBodyIds();
      const sun = createBodyFromTemplate('sun', 'Sun');

      const mercury = makePlanet(
        {
          name: 'Mercury',
          kind: 'rocky',
          typeLabel: 'Terrestrial planet',
          radius: 2.4397e6,
          mass: 3.3011e23,
          albedo: 0.088,
          surfaceTemp: 440,
          composition: [
            { name: 'Iron core', pct: 70 },
            { name: 'Silicates', pct: 30 },
          ],
          spinPeriod: 1407.6 * HR,
          axialTilt: 0.034 * DEG,
          inertiaFactor: 0.346,
          palette: { style: 'barren', colors: ['#5c5855', '#a8a29e'] },
          seed: 101,
        },
        sun,
        0.3871 * AU,
        0.2056,
        7.0,
        0.6
      );

      const venus = makePlanet(
        {
          name: 'Venus',
          kind: 'rocky',
          typeLabel: 'Dense-atmosphere planet',
          radius: 6.0518e6,
          mass: 4.8675e24,
          albedo: 0.77,
          surfaceTemp: 737,
          composition: [
            { name: 'Silicates', pct: 68 },
            { name: 'Iron core', pct: 32 },
          ],
          spinPeriod: -5832.5 * HR,
          axialTilt: 177.36 * DEG,
          inertiaFactor: 0.33,
          palette: { style: 'barren', colors: ['#b4874c', '#e6c58a'] },
          atmosphere: { color: '#fbbf24', density: 1.1 },
          seed: 102,
        },
        sun,
        0.7233 * AU,
        0.0068,
        3.39,
        2.1
      );

      const earth = makePlanet(
        {
          name: 'Earth',
          kind: 'terran',
          typeLabel: 'Ocean-bearing terrestrial planet',
          radius: R_EARTH,
          mass: M_EARTH,
          albedo: 0.306,
          surfaceTemp: 288,
          composition: [
            { name: 'Silicates', pct: 67.5 },
            { name: 'Iron / nickel', pct: 32.4 },
            { name: 'Water', pct: 0.1 },
          ],
          spinPeriod: 23.934 * HR,
          axialTilt: 23.44 * DEG,
          inertiaFactor: 0.3307,
          palette: { style: 'terran', colors: ['#0a2558', '#1f64a3', '#386f34', '#8f7e56'] },
          atmosphere: { color: '#60a5fa', density: 0.9 },
          seed: 103,
        },
        sun,
        1.0 * AU,
        0.0167,
        0,
        3.9
      );

      const moon = makePlanet(
        {
          name: 'Moon',
          kind: 'rocky',
          typeLabel: 'Natural satellite',
          radius: R_MOON,
          mass: M_MOON,
          albedo: 0.12,
          surfaceTemp: 250,
          composition: [
            { name: 'Silicates', pct: 85 },
            { name: 'Iron core', pct: 15 },
          ],
          spinPeriod: 655.7 * HR,
          axialTilt: 6.68 * DEG,
          inertiaFactor: 0.393,
          palette: { style: 'barren', colors: ['#62666d', '#b8bdc4'] },
          seed: 104,
        },
        earth,
        3.844e8,
        0.0549,
        5.14,
        0.5
      );

      const mars = makePlanet(
        {
          name: 'Mars',
          kind: 'rocky',
          typeLabel: 'Iron-oxide terrestrial planet',
          radius: 3.3895e6,
          mass: 6.4171e23,
          albedo: 0.25,
          surfaceTemp: 210,
          composition: [
            { name: 'Silicates / oxides', pct: 76 },
            { name: 'Iron / sulfur', pct: 24 },
          ],
          spinPeriod: 24.623 * HR,
          axialTilt: 25.19 * DEG,
          inertiaFactor: 0.366,
          palette: { style: 'barren', colors: ['#7c2d12', '#d97746'] },
          atmosphere: { color: '#fb923c', density: 0.28 },
          seed: 105,
        },
        sun,
        1.5237 * AU,
        0.0934,
        1.85,
        5.1
      );

      const jupiter = makePlanet(
        {
          name: 'Jupiter',
          kind: 'gas',
          typeLabel: 'Gas giant',
          radius: R_JUPITER,
          mass: M_JUPITER,
          albedo: 0.503,
          surfaceTemp: 165,
          composition: [
            { name: 'Hydrogen', pct: 89.8 },
            { name: 'Helium', pct: 10.2 },
          ],
          spinPeriod: 9.925 * HR,
          axialTilt: 3.13 * DEG,
          inertiaFactor: 0.254,
          palette: {
            style: 'gas',
            colors: ['#b57a4a', '#ead6b5', '#914d2c', '#f5e9d0', '#c79663'],
          },
          atmosphere: { color: '#fed7aa', density: 0.55 },
          seed: 106,
        },
        sun,
        5.2044 * AU,
        0.0489,
        1.3,
        1.2
      );

      const io = makePlanet(
        {
          name: 'Io',
          kind: 'lava',
          typeLabel: 'Volcanic Galilean moon',
          radius: 1.8216e6,
          mass: 8.9319e22,
          albedo: 0.63,
          surfaceTemp: 110,
          impactHeat: 300,
          composition: [
            { name: 'Silicates', pct: 78 },
            { name: 'Sulfur / iron', pct: 22 },
          ],
          spinPeriod: 42.45 * HR,
          axialTilt: 0.05 * DEG,
          palette: { style: 'lava', colors: ['#854d0e', '#facc15', '#f97316'] },
          seed: 1061,
        },
        jupiter,
        4.217e8,
        0.004,
        0.05,
        0
      );

      const europa = makePlanet(
        {
          name: 'Europa',
          kind: 'ice',
          typeLabel: 'Subsurface-ocean icy moon',
          radius: 1.5608e6,
          mass: 4.7998e22,
          albedo: 0.67,
          surfaceTemp: 102,
          composition: [
            { name: 'Silicates', pct: 88 },
            { name: 'Water ice', pct: 12 },
          ],
          spinPeriod: 85.22 * HR,
          axialTilt: 0.1 * DEG,
          palette: { style: 'ice', colors: ['#f1f5f9', '#bae6fd'] },
          seed: 1062,
        },
        jupiter,
        6.711e8,
        0.009,
        0.47,
        2.1
      );

      const saturn = makePlanet(
        {
          name: 'Saturn',
          kind: 'gas',
          typeLabel: 'Ringed gas giant',
          radius: 5.8232e7,
          mass: 5.6834e26,
          albedo: 0.499,
          surfaceTemp: 134,
          composition: [
            { name: 'Hydrogen', pct: 96.3 },
            { name: 'Helium', pct: 3.25 },
            { name: 'Methane / ammonia', pct: 0.45 },
          ],
          spinPeriod: 10.656 * HR,
          axialTilt: 26.73 * DEG,
          inertiaFactor: 0.21,
          palette: {
            style: 'gas',
            colors: ['#d7be85', '#f2e4bd', '#a98d56', '#f7efd2', '#c8ac70'],
          },
          atmosphere: { color: '#fef08a', density: 0.45 },
          ring: {
            innerRadiusRatio: 1.28,
            outerRadiusRatio: 2.38,
            color: '#e5d5b0',
            opacity: 0.88,
          },
          seed: 107,
        },
        sun,
        9.5826 * AU,
        0.0565,
        2.48,
        3.2
      );

      const uranus = makePlanet(
        {
          name: 'Uranus',
          kind: 'gas',
          typeLabel: 'Ice giant',
          radius: 2.5362e7,
          mass: 8.681e25,
          albedo: 0.488,
          surfaceTemp: 76,
          composition: [
            { name: 'Water / ammonia ices', pct: 80 },
            { name: 'Hydrogen / helium', pct: 20 },
          ],
          spinPeriod: -17.24 * HR,
          axialTilt: 97.77 * DEG,
          inertiaFactor: 0.23,
          palette: {
            style: 'gas',
            colors: ['#67c7d1', '#99e2eb', '#52b2be', '#b8eff5', '#76d1dc'],
          },
          atmosphere: { color: '#67e8f9', density: 0.55 },
          ring: {
            innerRadiusRatio: 1.5,
            outerRadiusRatio: 1.9,
            color: '#94a3b8',
            opacity: 0.35,
          },
          seed: 108,
        },
        sun,
        19.191 * AU,
        0.0472,
        0.77,
        4.6
      );

      const neptune = makePlanet(
        {
          name: 'Neptune',
          kind: 'gas',
          typeLabel: 'Ice giant',
          radius: 2.4622e7,
          mass: 1.0241e26,
          albedo: 0.442,
          surfaceTemp: 72,
          composition: [
            { name: 'Water / methane ices', pct: 80 },
            { name: 'Hydrogen / helium', pct: 20 },
          ],
          spinPeriod: 16.11 * HR,
          axialTilt: 28.32 * DEG,
          inertiaFactor: 0.23,
          palette: {
            style: 'gas',
            colors: ['#2b56b8', '#4f7de0', '#1d3c8a', '#6d98f2', '#3966cb'],
          },
          atmosphere: { color: '#3b82f6', density: 0.65 },
          seed: 109,
        },
        sun,
        30.07 * AU,
        0.0086,
        1.77,
        5.8
      );

      return [sun, mercury, venus, earth, moon, mars, jupiter, io, europa, saturn, uranus, neptune];
    },
  },
  {
    id: 'earth-theia',
    name: 'Earth–Theia Giant Impact',
    subtitle: 'Oblique planetary collision producing a magma ocean & Moon-forming debris disk',
    recommendedSpeed: 120, // 2 min/s so the crash unfolds cinematically!
    initialFocusIndex: 0,
    cameraOffset: [0, 38, 72],
    build: () => {
      resetBodyIds();
      const protoEarth = new Body({
        name: 'Proto-Earth',
        kind: 'terran',
        typeLabel: 'Proto-terrestrial world',
        radius: R_EARTH * 0.96,
        mass: M_EARTH * 0.89,
        albedo: 0.28,
        surfaceTemp: 420,
        composition: [
          { name: 'Silicates', pct: 68 },
          { name: 'Iron core', pct: 32 },
        ],
        spinPeriod: 12 * HR,
        axialTilt: 10 * DEG,
        inertiaFactor: 0.33,
        palette: { style: 'terran', colors: ['#0d3068', '#256fa8', '#5c5346', '#9e845c'] },
        atmosphere: { color: '#60a5fa', density: 0.8 },
        pos: [0, 0, 0],
        vel: [-850, 0, 0],
        seed: 201,
      });

      const theia = new Body({
        name: 'Theia',
        kind: 'rocky',
        typeLabel: 'Mars-sized protoplanet',
        radius: R_EARTH * 0.56,
        mass: M_EARTH * 0.14,
        albedo: 0.2,
        surfaceTemp: 340,
        composition: [
          { name: 'Silicates', pct: 74 },
          { name: 'Iron core', pct: 26 },
        ],
        spinPeriod: 18 * HR,
        axialTilt: 18 * DEG,
        inertiaFactor: 0.35,
        palette: { style: 'barren', colors: ['#7c2d12', '#d97746'] },
        atmosphere: { color: '#fb923c', density: 0.35 },
        // Positioned for an oblique 45-deg impact in ~25 seconds at 120x speed
        pos: [R_EARTH * 4.4, R_EARTH * 0.2, R_EARTH * 1.45],
        vel: [-10200, -180, -1550],
        seed: 202,
      });

      // Distant Sun to illuminate the impact
      const sun = createBodyFromTemplate('sun', 'Sun');
      sun.pos = [-AU, 0.12 * AU, 0.4 * AU];
      sun.vel = [0, 0, 0];

      return [protoEarth, theia, sun];
    },
  },
  {
    id: 'roche-shred',
    name: 'Roche Limit Shredding',
    subtitle: 'Icy moon plunging inside a ringed gas giant’s Roche tidal limit',
    recommendedSpeed: 600,
    initialFocusIndex: 0,
    cameraOffset: [0, 140, 320],
    build: () => {
      resetBodyIds();
      const giant = createBodyFromTemplate('gas-giant', 'Hyperion Prime');
      giant.pos = [0, 0, 0];
      giant.vel = [0, 0, 0];

      // Plunging icy moon grazing inside ~1.8 R_giant (Roche limit ~2.8 R_giant)
      const moon = createBodyFromTemplate('ice', 'Cryo-Moon');
      moon.radius = R_MOON * 2.2;
      moon.mass = M_MOON * 4.5;
      moon.pos = [giant.radius * 3.1, 0, giant.radius * 0.6];
      const sol = orbitFor(giant, moon.mass, moon.pos, 0.52, 4 * DEG);
      // Slightly inward velocity to plunge through Roche sphere
      moon.vel = [sol.vel[0] * 0.68 - 4500, sol.vel[1], sol.vel[2] * 0.68];

      const outerMoon = makePlanet(
        {
          name: 'Shepherd',
          kind: 'rocky',
          typeLabel: 'Outer moon',
          radius: R_MOON * 1.1,
          mass: M_MOON * 1.2,
          surfaceTemp: 110,
          composition: [
            { name: 'Silicates', pct: 75 },
            { name: 'Ice', pct: 25 },
          ],
          spinPeriod: 20 * HR,
          axialTilt: 2 * DEG,
          palette: { style: 'barren', colors: ['#64748b', '#cbd5e1'] },
          seed: 303,
        },
        giant,
        giant.radius * 6.2,
        0.02,
        2,
        2.5
      );

      const sun = createBodyFromTemplate('sun', 'Sun');
      sun.pos = [-4 * AU, 0.4 * AU, 2 * AU];

      return [giant, moon, outerMoon, sun];
    },
  },
  {
    id: 'binary-chaos',
    name: 'Binary Star Billiards',
    subtitle: 'Two orbiting suns perturbing circumbinary worlds & a rogue giant',
    recommendedSpeed: 86400 * 2,
    initialFocusIndex: 0,
    cameraOffset: [0, 120000, 220000],
    build: () => {
      resetBodyIds();
      const sep = 0.24 * AU;
      const starA = createBodyFromTemplate('sun', 'Solis A');
      const starB = createBodyFromTemplate('red-dwarf', 'Solis B');
      starB.mass = M_SUN * 0.68;
      starB.radius = R_SUN * 0.72;
      starB.luminosity = L_SUN * 0.22;

      const mTot = starA.mass + starB.mass;
      const rA = (sep * starB.mass) / mTot;
      const rB = (sep * starA.mass) / mTot;
      starA.pos = [-rA, 0, 0];
      starB.pos = [rB, 0, 0];

      const vOrb = Math.sqrt((6.6743e-11 * mTot) / sep);
      starA.vel = [0, 0, (vOrb * starB.mass) / mTot];
      starB.vel = [0, 0, -(vOrb * starA.mass) / mTot];

      // Virtual barycenter proxy for orbit calculation
      const proxy = createBodyFromTemplate('sun', 'Proxy');
      proxy.mass = mTot;
      proxy.pos = [0, 0, 0];
      proxy.vel = [0, 0, 0];

      const p1 = makePlanet(
        {
          name: 'Tatooine',
          kind: 'terran',
          typeLabel: 'Circumbinary planet',
          radius: R_EARTH * 1.15,
          mass: M_EARTH * 1.4,
          surfaceTemp: 310,
          composition: [
            { name: 'Silicates', pct: 70 },
            { name: 'Iron', pct: 30 },
          ],
          spinPeriod: 26 * HR,
          axialTilt: 14 * DEG,
          palette: { style: 'terran', colors: ['#1d4ed8', '#38bdf8', '#b45309', '#fde68a'] },
          atmosphere: { color: '#7dd3fc', density: 0.75 },
          seed: 401,
        },
        proxy,
        0.95 * AU,
        0.06,
        3,
        0.8
      );

      const p2 = makePlanet(
        {
          name: 'Vulcan',
          kind: 'lava',
          typeLabel: 'Inner hot planet',
          radius: R_EARTH * 0.9,
          mass: M_EARTH * 0.85,
          surfaceTemp: 1350,
          impactHeat: 700,
          composition: [
            { name: 'Silicates', pct: 60 },
            { name: 'Iron', pct: 40 },
          ],
          spinPeriod: 32 * HR,
          axialTilt: 8 * DEG,
          palette: { style: 'lava', colors: ['#1f1210', '#b91c1c', '#fb923c'] },
          atmosphere: { color: '#f97316', density: 0.45 },
          seed: 402,
        },
        proxy,
        0.62 * AU,
        0.18,
        -6,
        3.5
      );

      const rogue = makePlanet(
        {
          name: 'Nemesis',
          kind: 'gas',
          typeLabel: 'Eccentric rogue giant',
          radius: R_JUPITER * 0.88,
          mass: M_JUPITER * 0.9,
          surfaceTemp: 240,
          composition: [
            { name: 'Hydrogen', pct: 88 },
            { name: 'Helium', pct: 12 },
          ],
          spinPeriod: 9 * HR,
          axialTilt: 18 * DEG,
          palette: { style: 'gas', colors: ['#4338ca', '#818cf8', '#312e81', '#c7d2fe', '#6366f1'] },
          atmosphere: { color: '#818cf8', density: 0.6 },
          seed: 403,
        },
        proxy,
        1.1 * AU,
        0.65,
        12,
        5.0
      );

      return [starA, starB, p1, p2, rogue];
    },
  },
  {
    id: 'jovian-system',
    name: 'Jovian Moon System',
    subtitle: 'Jupiter, Io, Europa, Ganymede, Callisto & an incoming dwarf planet',
    recommendedSpeed: 1800,
    initialFocusIndex: 0,
    cameraOffset: [0, 950, 2100],
    build: () => {
      resetBodyIds();
      const jupiter = createBodyFromTemplate('gas-giant', 'Jupiter');
      jupiter.radius = R_JUPITER;
      jupiter.mass = M_JUPITER;

      const io = makePlanet(
        {
          name: 'Io',
          kind: 'lava',
          typeLabel: 'Volcanic moon',
          radius: 1.8216e6,
          mass: 8.93e22,
          surfaceTemp: 130,
          impactHeat: 420,
          composition: [
            { name: 'Silicates', pct: 76 },
            { name: 'Sulfur / iron', pct: 24 },
          ],
          spinPeriod: 42.5 * HR,
          axialTilt: 0.05 * DEG,
          palette: { style: 'lava', colors: ['#713f12', '#facc15', '#ea580c'] },
          seed: 501,
        },
        jupiter,
        4.217e8,
        0.004,
        0,
        0.3
      );

      const europa = makePlanet(
        {
          name: 'Europa',
          kind: 'ice',
          typeLabel: 'Ice-shell moon',
          radius: 1.5608e6,
          mass: 4.8e22,
          surfaceTemp: 102,
          composition: [
            { name: 'Silicates', pct: 88 },
            { name: 'Water ice', pct: 12 },
          ],
          spinPeriod: 85.2 * HR,
          axialTilt: 0.1 * DEG,
          palette: { style: 'ice', colors: ['#e2e8f0', '#7dd3fc'] },
          seed: 502,
        },
        jupiter,
        6.711e8,
        0.009,
        0.5,
        1.9
      );

      const ganymede = makePlanet(
        {
          name: 'Ganymede',
          kind: 'rocky',
          typeLabel: 'Largest Galilean moon',
          radius: 2.6341e6,
          mass: 1.4819e23,
          surfaceTemp: 110,
          composition: [
            { name: 'Silicates', pct: 60 },
            { name: 'Water ice', pct: 40 },
          ],
          spinPeriod: 171.7 * HR,
          axialTilt: 0.2 * DEG,
          palette: { style: 'barren', colors: ['#57534e', '#a8a29e'] },
          seed: 503,
        },
        jupiter,
        1.0704e9,
        0.001,
        0.2,
        3.7
      );

      const callisto = makePlanet(
        {
          name: 'Callisto',
          kind: 'ice',
          typeLabel: 'Cratered ice-rock moon',
          radius: 2.4103e6,
          mass: 1.0759e23,
          surfaceTemp: 134,
          composition: [
            { name: 'Silicates', pct: 55 },
            { name: 'Water ice', pct: 45 },
          ],
          spinPeriod: 400.5 * HR,
          axialTilt: 0.2 * DEG,
          palette: { style: 'barren', colors: ['#3f3f46', '#71717a'] },
          seed: 504,
        },
        jupiter,
        1.8827e9,
        0.007,
        0.3,
        5.2
      );

      // Incoming dwarf impactor headed across Io's orbit
      const impactor = createBodyFromTemplate('rocky', 'Eris-X');
      impactor.radius = 2.1e6;
      impactor.mass = 1.1e23;
      impactor.pos = [1.4e9, 1.2e7, -9e8];
      impactor.vel = [-11500, -100, 12800];

      const sun = createBodyFromTemplate('sun', 'Sun');
      sun.pos = [-5.2 * AU, 0.3 * AU, 1.5 * AU];

      return [jupiter, io, europa, ganymede, callisto, impactor, sun];
    },
  },
  {
    id: 'empty',
    name: 'Empty Sandbox',
    subtitle: 'Pure empty void — spawn stars, planets, black holes, or rogue impactors from scratch',
    recommendedSpeed: 3600,
    initialFocusIndex: 0,
    cameraOffset: [0, 1400, 3200],
    build: () => {
      resetBodyIds();
      return [];
    },
  },
];

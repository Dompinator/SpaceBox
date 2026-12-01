export type BodyKind =
  | 'star'
  | 'blackhole'
  | 'rocky'
  | 'terran'
  | 'lava'
  | 'ice'
  | 'gas'
  | 'asteroid'
  | 'debris';

export type PaletteStyle =
  | 'star'
  | 'blackhole'
  | 'barren'
  | 'terran'
  | 'lava'
  | 'ice'
  | 'gas'
  | 'debris';

export interface CompositionPart {
  name: string;
  pct: number;
}

export interface PaletteSpec {
  style: PaletteStyle;
  colors: string[];
}

export interface AtmosphereSpec {
  color: string;
  density: number; // 0..1.5 visual thickness
}

export interface RingSpec {
  innerRadiusRatio: number; // multiple of body radius
  outerRadiusRatio: number;
  color: string;
  opacity: number;
  tilt?: number;
}

export interface ImpactScar {
  // Unit normal in body's local frame
  nx: number;
  ny: number;
  nz: number;
  radiusRad: number; // angular radius on sphere (0.08..0.75 rad)
  heat: number; // 0..1 intensity (decays over time)
  peakTemp: number; // K
}

export type CollisionRegime =
  | 'merger'
  | 'disruption'
  | 'supercatastrophic'
  | 'hit_and_run'
  | 'tidal_shred'
  | 'absorption'
  | 'bounce';

export interface CollisionEvent {
  id: number;
  time: number;
  pos: [number, number, number];
  normal: [number, number, number];
  velCenter: [number, number, number];
  relVel: [number, number, number];
  relSpeed: number; // m/s
  escapeSpeed: number; // m/s
  kineticEnergy: number; // J
  radiusScale: number; // characteristic radius in m
  ejectedMass: number; // kg
  regime: CollisionRegime;
  primaryName: string;
  secondaryName: string;
  primaryColor: string;
  secondaryColor: string;
  debrisSpawned: number;
  particlesSpawned: number;
}

export type CollisionModel = 'realistic' | 'merger' | 'bounce';
export type IntegratorType = 'yoshida4' | 'leapfrog';
export type GraphicsQuality = 'ULTRA' | 'HIGH' | 'MEDIUM' | 'LOW';
export type PhysicsQuality = 'HIGH' | 'MEDIUM' | 'LOW';
export type PlacementMode = 'orbit' | 'slingshot' | 'cannon' | 'still';

export interface SimConfig {
  collisionModel: CollisionModel;
  integrator: IntegratorType;
  enableRoche: boolean;
  enableFragmentation: boolean;
  debrisDetail: number; // 0.5 .. 1.6 multiplier
  enableCooling: boolean;
  maxBodies: number;
  maxParticles: number;
  particlesPerCrash: number;
  macroFragmentsPerCrash: number;
}

export interface GraphicsPreset {
  texture: number;
  segments: number;
  stars: number;
  pixelRatio: number;
  bloom: boolean;
  maxParticles: number;
  particlesPerCrash: number;
  macroFragmentsPerCrash: number;
  maxBodies: number;
}

export interface PhysicsPreset {
  maxStep: number;
  stepFraction: number;
}

export interface BodyInit {
  name: string;
  kind: BodyKind;
  typeLabel: string;
  radius: number;
  mass: number;
  albedo?: number;
  luminosity?: number;
  surfaceTemp?: number;
  impactHeat?: number;
  composition: CompositionPart[];
  spinPeriod: number;
  axialTilt: number;
  inertiaFactor?: number;
  palette: PaletteSpec;
  seed: number;
  pos?: [number, number, number];
  vel?: [number, number, number];
  atmosphere?: AtmosphereSpec;
  ring?: RingSpec;
  isDebris?: boolean;
  canMerge?: boolean;
  age?: number;
}

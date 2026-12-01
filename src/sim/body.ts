import { G } from './constants';
import type {
  AtmosphereSpec,
  BodyInit,
  BodyKind,
  CompositionPart,
  ImpactScar,
  PaletteSpec,
  RingSpec,
} from './types';

let nextBodyId = 1;

export function resetBodyIds(start = 1): void {
  nextBodyId = start;
}

export class Body {
  id: number;
  name: string;
  kind: BodyKind;
  typeLabel: string;
  radius: number; // m
  mass: number; // kg
  albedo: number;
  luminosity: number; // W
  surfaceTemp: number; // K (base / current effective)
  impactHeat: number; // K excess above equilibrium
  composition: CompositionPart[];
  spinPeriod: number; // s
  axialTilt: number; // rad
  inertiaFactor: number;
  palette: PaletteSpec;
  seed: number;
  spinAngle = 0;

  pos: [number, number, number];
  vel: [number, number, number];
  acc: [number, number, number] = [0, 0, 0];
  trail: number[] = [];

  atmosphere?: AtmosphereSpec;
  ring?: RingSpec;
  impactScars: ImpactScar[] = [];

  isDebris: boolean;
  age: number;
  rocheStress = 0; // 0..1 accumulated tidal stress before shredding
  textureDirty = false;
  lastCollisionTime = -1e9;

  constructor(p: BodyInit) {
    this.id = nextBodyId++;
    this.name = p.name;
    this.kind = p.kind;
    this.typeLabel = p.typeLabel;
    this.radius = p.radius;
    this.mass = p.mass;
    this.albedo = p.albedo ?? 0.3;
    this.luminosity = p.luminosity ?? 0;
    this.surfaceTemp = p.surfaceTemp ?? 288;
    this.impactHeat = p.impactHeat ?? 0;
    this.composition = p.composition.map((c) => ({ ...c }));
    this.spinPeriod = p.spinPeriod || 86400;
    this.axialTilt = p.axialTilt || 0;
    this.inertiaFactor = p.inertiaFactor ?? 0.33;
    this.palette = {
      style: p.palette.style,
      colors: [...p.palette.colors],
    };
    this.seed = p.seed;
    this.pos = p.pos ? [p.pos[0], p.pos[1], p.pos[2]] : [0, 0, 0];
    this.vel = p.vel ? [p.vel[0], p.vel[1], p.vel[2]] : [0, 0, 0];
    this.atmosphere = p.atmosphere ? { ...p.atmosphere } : undefined;
    this.ring = p.ring ? { ...p.ring } : undefined;
    this.isDebris = Boolean(p.isDebris);
    this.age = p.age ?? 0;
  }

  get density(): number {
    return this.mass / ((4 / 3) * Math.PI * this.radius ** 3);
  }

  get surfaceGravity(): number {
    return (G * this.mass) / Math.max(this.radius * this.radius, 1);
  }

  get escapeVelocity(): number {
    return Math.sqrt((2 * G * this.mass) / Math.max(this.radius, 1));
  }

  get totalTemp(): number {
    return this.surfaceTemp + this.impactHeat;
  }

  addImpactScar(worldNormal: [number, number, number], radiusRad: number, peakTemp: number): void {
    // Convert world-space outward normal into body-local frame (undo axialTilt Z then spinAngle Y)
    const ca = Math.cos(-this.axialTilt);
    const sa = Math.sin(-this.axialTilt);
    const x1 = worldNormal[0] * ca - worldNormal[1] * sa;
    const y1 = worldNormal[0] * sa + worldNormal[1] * ca;
    const z1 = worldNormal[2];

    const cs = Math.cos(-this.spinAngle);
    const ss = Math.sin(-this.spinAngle);
    const lx = x1 * cs + z1 * ss;
    const ly = y1;
    const lz = -x1 * ss + z1 * cs;

    const len = Math.hypot(lx, ly, lz) || 1;
    this.impactScars.unshift({
      nx: lx / len,
      ny: ly / len,
      nz: lz / len,
      radiusRad: Math.min(1.1, Math.max(0.12, radiusRad)),
      heat: 1,
      peakTemp,
    });
    if (this.impactScars.length > 4) {
      this.impactScars.length = 4;
    }
  }
}

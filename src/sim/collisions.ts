import { Body } from './body';
import { G } from './constants';
import type { CollisionEvent, CompositionPart, SimConfig } from './types';

let nextCollisionId = 1;

function mergeCompositions(a: Body, b: Body): CompositionPart[] {
  const map = new Map<string, number>();
  const total = a.mass + b.mass;
  for (const c of a.composition) {
    map.set(c.name, (map.get(c.name) ?? 0) + (c.pct * a.mass) / total);
  }
  for (const c of b.composition) {
    map.set(c.name, (map.get(c.name) ?? 0) + (c.pct * b.mass) / total);
  }
  return [...map.entries()]
    .filter(([, pct]) => pct >= 0.1)
    .sort((x, y) => y[1] - x[1])
    .map(([name, pct]) => ({ name, pct: Math.round(pct * 10) / 10 }));
}

function createDebrisFragment(
  pos: [number, number, number],
  vel: [number, number, number],
  mass: number,
  density: number,
  temp: number,
  parentPaletteColors: string[],
  seedOffset: number,
  namePrefix: string
): Body {
  const radius = Math.max(7e4, Math.cbrt((3 * mass) / (4 * Math.PI * Math.max(density, 1800))));
  const isHot = temp > 1100;
  const fragment = new Body({
    name: `${namePrefix} Frag-${seedOffset}`,
    kind: 'debris',
    typeLabel: isHot ? 'Molten impact ejecta' : 'Planetary debris fragment',
    radius,
    mass,
    albedo: 0.18,
    surfaceTemp: Math.min(temp, 1600),
    impactHeat: Math.max(0, temp - 800),
    composition: [
      { name: 'Silicates', pct: 74 },
      { name: 'Iron / nickel', pct: 26 },
    ],
    spinPeriod: (0.8 + Math.random() * 5.5) * 3600,
    axialTilt: (Math.random() - 0.5) * Math.PI,
    inertiaFactor: 0.4,
    palette: {
      style: isHot ? 'lava' : 'debris',
      colors: [
        parentPaletteColors[0] ?? '#6e4a35',
        parentPaletteColors[1] ?? '#b98a62',
        '#ff6a1a',
      ],
    },
    seed: (Date.now() + seedOffset * 9973) & 0x7fffffff,
    pos,
    vel,
    isDebris: true,
  });
  fragment.lastCollisionTime = -1;
  return fragment;
}

function updateSpinConservation(
  survivor: Body,
  a: Body,
  b: Body,
  comPos: [number, number, number],
  comVel: [number, number, number],
  newRadius: number
): void {
  const spinVec = (body: Body): [number, number, number] => {
    const omega = (2 * Math.PI) / (body.spinPeriod || 86400);
    const Lmag = body.inertiaFactor * body.mass * body.radius * body.radius * omega;
    return [-Math.sin(body.axialTilt) * Lmag, Math.cos(body.axialTilt) * Lmag, 0];
  };
  const s1 = spinVec(a);
  const s2 = spinVec(b);

  const orbContrib = (body: Body): [number, number, number] => {
    const rx = body.pos[0] - comPos[0];
    const ry = body.pos[1] - comPos[1];
    const rz = body.pos[2] - comPos[2];
    const vx = body.vel[0] - comVel[0];
    const vy = body.vel[1] - comVel[1];
    const vz = body.vel[2] - comVel[2];
    return [
      body.mass * (ry * vz - rz * vy),
      body.mass * (rz * vx - rx * vz),
      body.mass * (rx * vy - ry * vx),
    ];
  };
  const o1 = orbContrib(a);
  const o2 = orbContrib(b);

  const Lx = s1[0] + s2[0] + o1[0] + o2[0];
  const Ly = s1[1] + s2[1] + o1[1] + o2[1];
  const Lz = s1[2] + s2[2] + o1[2] + o2[2];
  const Lmag = Math.hypot(Lx, Ly, Lz);

  const I = survivor.inertiaFactor * survivor.mass * newRadius * newRadius;
  if (I > 0 && Lmag > 1) {
    const omegaBreakup = Math.sqrt((G * survivor.mass) / (newRadius ** 3)) * 0.85;
    const omega = Math.min(omegaBreakup, Lmag / I);
    const sign = Ly >= 0 ? 1 : -1;
    survivor.spinPeriod = sign * Math.max(1200, (2 * Math.PI) / Math.max(omega, 1e-8));
    const horiz = Math.hypot(Lx, Lz);
    survivor.axialTilt = Math.atan2(horiz, Math.abs(Ly)) * (Lx >= 0 ? -1 : 1);
  }
}

export interface CollisionStepResult {
  added: Body[];
  removedIds: Set<number>;
  events: CollisionEvent[];
}

export function resolveCollisionsAndTides(
  bodies: Body[],
  simTime: number,
  config: SimConfig
): CollisionStepResult {
  const added: Body[] = [];
  const removedIds = new Set<number>();
  const events: CollisionEvent[] = [];

  const n = bodies.length;
  for (let i = 0; i < n; i++) {
    const b1 = bodies[i];
    if (removedIds.has(b1.id)) continue;

    for (let j = i + 1; j < n; j++) {
      const b2 = bodies[j];
      if (removedIds.has(b2.id)) continue;

      const dx = b2.pos[0] - b1.pos[0];
      const dy = b2.pos[1] - b1.pos[1];
      const dz = b2.pos[2] - b1.pos[2];
      const dist = Math.hypot(dx, dy, dz);
      const sumR = b1.radius + b2.radius;

      if (
        b1.isDebris &&
        b2.isDebris &&
        simTime - Math.max(b1.lastCollisionTime, b2.lastCollisionTime) < 400
      ) {
        continue;
      }

      if (dist > sumR) continue;

      const primary = b1.mass >= b2.mass ? b1 : b2;
      const secondary = b1.mass >= b2.mass ? b2 : b1;

      const nx = (secondary.pos[0] - primary.pos[0]) / Math.max(dist, 1);
      const ny = (secondary.pos[1] - primary.pos[1]) / Math.max(dist, 1);
      const nz = (secondary.pos[2] - primary.pos[2]) / Math.max(dist, 1);

      const rvx = secondary.vel[0] - primary.vel[0];
      const rvy = secondary.vel[1] - primary.vel[1];
      const rvz = secondary.vel[2] - primary.vel[2];
      const vRel = Math.hypot(rvx, rvy, rvz);

      const vNorm = rvx * nx + rvy * ny + rvz * nz;
      if (vNorm > 0 && dist > sumR * 0.85) {
        continue;
      }

      const mTot = primary.mass + secondary.mass;
      const mu = (primary.mass * secondary.mass) / mTot;
      const ke = 0.5 * mu * vRel * vRel;
      const vEsc = Math.sqrt((2 * G * mTot) / Math.max(sumR, 1));

      const contactPos: [number, number, number] = [
        primary.pos[0] + nx * primary.radius,
        primary.pos[1] + ny * primary.radius,
        primary.pos[2] + nz * primary.radius,
      ];
      const comPos: [number, number, number] = [
        (primary.pos[0] * primary.mass + secondary.pos[0] * secondary.mass) / mTot,
        (primary.pos[1] * primary.mass + secondary.pos[1] * secondary.mass) / mTot,
        (primary.pos[2] * primary.mass + secondary.pos[2] * secondary.mass) / mTot,
      ];
      const comVel: [number, number, number] = [
        (primary.vel[0] * primary.mass + secondary.vel[0] * secondary.mass) / mTot,
        (primary.vel[1] * primary.mass + secondary.vel[1] * secondary.mass) / mTot,
        (primary.vel[2] * primary.mass + secondary.vel[2] * secondary.mass) / mTot,
      ];

      const cosTheta = Math.min(1, Math.max(0, Math.abs(vNorm) / Math.max(vRel, 1e-6)));
      const impactAngle = Math.acos(cosTheta);

      const primaryColor = primary.palette.colors[1] ?? primary.palette.colors[0] ?? '#ff9944';
      const secondaryColor =
        secondary.palette.colors[1] ?? secondary.palette.colors[0] ?? '#aaaaaa';

      const baseMacroCount = Math.max(
        4,
        Math.round(config.macroFragmentsPerCrash * config.debrisDetail)
      );
      const baseParticleCount = Math.max(
        60,
        Math.round(config.particlesPerCrash * config.debrisDetail)
      );

      // --- 1. STAR OR BLACK HOLE ABSORPTION ---
      if (primary.kind === 'star' || primary.kind === 'blackhole') {
        updateSpinConservation(primary, primary, secondary, comPos, comVel, primary.radius);
        primary.mass = mTot;
        primary.pos = comPos;
        primary.vel = comVel;
        if (primary.kind === 'star') {
          primary.radius = Math.cbrt(primary.radius ** 3 + secondary.radius ** 3 * 0.15);
          primary.impactHeat += Math.min(4000, (ke / (primary.mass * 12000)) * 2e4);
          primary.luminosity *= 1 + Math.min(0.35, secondary.mass / primary.mass);
        } else {
          primary.radius = primary.radius * Math.cbrt(mTot / (mTot - secondary.mass));
        }
        removedIds.add(secondary.id);
        const pCount = secondary.isDebris
          ? Math.round(baseParticleCount * 0.15)
          : Math.round(baseParticleCount * 0.8);
        events.push({
          id: nextCollisionId++,
          time: simTime,
          pos: contactPos,
          normal: [nx, ny, nz],
          velCenter: comVel,
          relVel: [rvx, rvy, rvz],
          relSpeed: vRel,
          escapeSpeed: vEsc,
          kineticEnergy: ke,
          radiusScale: Math.max(secondary.radius * 2.5, primary.radius * 0.3),
          ejectedMass: secondary.mass * 0.05,
          regime: 'absorption',
          primaryName: primary.name,
          secondaryName: secondary.name,
          primaryColor,
          secondaryColor,
          debrisSpawned: 0,
          particlesSpawned: pCount,
        });
        continue;
      }

      // --- 2. ELASTIC BOUNCE MODE ---
      if (config.collisionModel === 'bounce') {
        const restitution = 0.88;
        const jImpulse =
          (-(1 + restitution) * Math.min(vNorm, -1)) / (1 / primary.mass + 1 / secondary.mass);
        primary.vel[0] -= (jImpulse * nx) / primary.mass;
        primary.vel[1] -= (jImpulse * ny) / primary.mass;
        primary.vel[2] -= (jImpulse * nz) / primary.mass;
        secondary.vel[0] += (jImpulse * nx) / secondary.mass;
        secondary.vel[1] += (jImpulse * ny) / secondary.mass;
        secondary.vel[2] += (jImpulse * nz) / secondary.mass;

        const overlap = sumR - dist + sumR * 0.01;
        const w1 = secondary.mass / mTot;
        const w2 = primary.mass / mTot;
        primary.pos[0] -= nx * overlap * w1;
        primary.pos[1] -= ny * overlap * w1;
        primary.pos[2] -= nz * overlap * w1;
        secondary.pos[0] += nx * overlap * w2;
        secondary.pos[1] += ny * overlap * w2;
        secondary.pos[2] += nz * overlap * w2;

        primary.impactHeat += Math.min(1800, (ke * 0.05) / (primary.mass * 1000));
        secondary.impactHeat += Math.min(2200, (ke * 0.08) / (secondary.mass * 1000));
        primary.addImpactScar([nx, ny, nz], 0.25, 2200);
        secondary.addImpactScar([-nx, -ny, -nz], 0.35, 2400);

        events.push({
          id: nextCollisionId++,
          time: simTime,
          pos: contactPos,
          normal: [nx, ny, nz],
          velCenter: comVel,
          relVel: [rvx, rvy, rvz],
          relSpeed: vRel,
          escapeSpeed: vEsc,
          kineticEnergy: ke,
          radiusScale: Math.min(primary.radius, secondary.radius) * 1.4,
          ejectedMass: secondary.mass * 0.005,
          regime: 'bounce',
          primaryName: primary.name,
          secondaryName: secondary.name,
          primaryColor,
          secondaryColor,
          debrisSpawned: 0,
          particlesSpawned: Math.round(baseParticleCount * 0.25),
        });
        continue;
      }

      // Compute Leinhardt & Stewart catastrophic disruption threshold Q*_D
      const rEff = Math.cbrt(primary.radius ** 3 + secondary.radius ** 3);
      const qGrav = (3 * G * mTot) / (5 * Math.max(rEff, 1));
      const bImpact = Math.sin(impactAngle);
      const obliquityFactor = Math.max(0.25, 1 - 0.65 * bImpact * bImpact);
      const qStarD = Math.max(2e4, qGrav * 1.35) / obliquityFactor;
      const qR = ke / mTot;
      const disruptionRatio = qR / qStarD;

      const allowFragments =
        config.collisionModel === 'realistic' &&
        config.enableFragmentation &&
        bodies.length + added.length < config.maxBodies &&
        !primary.isDebris &&
        !secondary.isDebris;

      // --- 3. HIT-AND-RUN / GRAZING MANTLE STRIPPING ---
      if (
        config.collisionModel === 'realistic' &&
        impactAngle > (46 * Math.PI) / 180 &&
        vRel > vEsc * 1.15 &&
        secondary.mass / primary.mass < 0.65 &&
        disruptionRatio < 1.3 &&
        !secondary.isDebris
      ) {
        const restitution = 0.52;
        const vNormalApproach = Math.min(vNorm, -1);
        const jImp =
          (-(1 + restitution) * vNormalApproach) / (1 / primary.mass + 1 / secondary.mass);
        primary.vel[0] -= (jImp * nx) / primary.mass;
        primary.vel[1] -= (jImp * ny) / primary.mass;
        primary.vel[2] -= (jImp * nz) / primary.mass;
        secondary.vel[0] += (jImp * nx) / secondary.mass;
        secondary.vel[1] += (jImp * ny) / secondary.mass;
        secondary.vel[2] += (jImp * nz) / secondary.mass;

        const drag = 0.14;
        secondary.vel[0] -= (rvx - vNorm * nx) * drag;
        secondary.vel[1] -= (rvy - vNorm * ny) * drag;
        secondary.vel[2] -= (rvz - vNorm * nz) * drag;

        const sep = sumR - dist + sumR * 0.04;
        secondary.pos[0] += nx * sep;
        secondary.pos[1] += ny * sep;
        secondary.pos[2] += nz * sep;

        const stripFrac = Math.min(0.32, 0.12 + 0.18 * (vRel / (vEsc * 2)));
        const strippedMass = secondary.mass * stripFrac;
        const fineDustFrac = 0.18;
        secondary.mass *= 1 - stripFrac;
        secondary.radius *= Math.cbrt(1 - stripFrac);

        const heatA = Math.min(4800, (ke * 0.15) / (primary.mass * 1050));
        const heatB = Math.min(6200, (ke * 0.35) / (secondary.mass * 1050));
        primary.impactHeat += heatA;
        secondary.impactHeat += heatB;
        primary.addImpactScar(
          [nx, ny, nz],
          Math.min(0.65, (secondary.radius / primary.radius) * 1.4),
          3800
        );
        secondary.addImpactScar([-nx, -ny, -nz], 0.72, 4200);
        primary.lastCollisionTime = simTime;
        secondary.lastCollisionTime = simTime;

        let spawned = 0;
        if (allowFragments) {
          const count = Math.min(
            Math.max(4, Math.round(baseMacroCount * 0.65)),
            config.maxBodies - (bodies.length + added.length)
          );
          const fragMass = (strippedMass * (1 - fineDustFrac)) / Math.max(1, count);
          for (let f = 0; f < count; f++) {
            const spread = 0.3;
            const px =
              contactPos[0] +
              (Math.random() - 0.5) * secondary.radius * 1.8 +
              nx * secondary.radius * 0.6;
            const py =
              contactPos[1] +
              (Math.random() - 0.5) * secondary.radius * 1.8 +
              ny * secondary.radius * 0.6;
            const pz =
              contactPos[2] +
              (Math.random() - 0.5) * secondary.radius * 1.8 +
              nz * secondary.radius * 0.6;
            const vx =
              secondary.vel[0] * 0.65 +
              primary.vel[0] * 0.35 +
              (Math.random() - 0.5) * vRel * spread;
            const vy =
              secondary.vel[1] * 0.65 +
              primary.vel[1] * 0.35 +
              (Math.random() - 0.5) * vRel * spread;
            const vz =
              secondary.vel[2] * 0.65 +
              primary.vel[2] * 0.35 +
              (Math.random() - 0.5) * vRel * spread;
            const frag = createDebrisFragment(
              [px, py, pz],
              [vx, vy, vz],
              fragMass,
              secondary.density,
              3200,
              secondary.palette.colors,
              f + 1,
              secondary.name
            );
            frag.lastCollisionTime = simTime;
            added.push(frag);
            spawned++;
          }
        }

        events.push({
          id: nextCollisionId++,
          time: simTime,
          pos: contactPos,
          normal: [nx, ny, nz],
          velCenter: comVel,
          relVel: [rvx, rvy, rvz],
          relSpeed: vRel,
          escapeSpeed: vEsc,
          kineticEnergy: ke,
          radiusScale: secondary.radius * 1.8,
          ejectedMass: strippedMass * fineDustFrac,
          regime: 'hit_and_run',
          primaryName: primary.name,
          secondaryName: secondary.name,
          primaryColor,
          secondaryColor,
          debrisSpawned: spawned,
          particlesSpawned: Math.round(baseParticleCount * 0.85),
        });
        continue;
      }

      // --- 4. SUPER-CATASTROPHIC OBLITERATION ---
      if (allowFragments && disruptionRatio >= 1.35 && mTot > 1e19) {
        const count = Math.min(
          baseMacroCount,
          config.maxBodies - (bodies.length + added.length)
        );
        const macroFrac = 0.64;
        const dustFrac = 0.36;
        const fragMass = (mTot * macroFrac) / Math.max(1, count);
        const avgDensity =
          (primary.density * primary.mass + secondary.density * secondary.mass) / mTot;

        let tx = -nz;
        let tz = nx;
        if (Math.hypot(tx, tz) < 1e-4) {
          tx = 1;
          tz = 0;
        } else {
          const tl = Math.hypot(tx, tz);
          tx /= tl;
          tz /= tl;
        }

        for (let f = 0; f < count; f++) {
          const angle = (f / count) * Math.PI * 2 + Math.random() * 0.35;
          const elev = (Math.random() - 0.5) * 0.9;
          const dirX = Math.cos(angle) * tx + Math.sin(angle) * nx;
          const dirY = elev;
          const dirZ = Math.cos(angle) * tz + Math.sin(angle) * nz;
          const dLen = Math.hypot(dirX, dirY, dirZ) || 1;
          const ux = dirX / dLen;
          const uy = dirY / dLen;
          const uz = dirZ / dLen;

          const ejectSpeed = Math.max(vEsc * 0.9, vRel * (0.25 + Math.random() * 0.45));
          const spawnDist = sumR * (0.45 + Math.random() * 0.55);
          const frag = createDebrisFragment(
            [comPos[0] + ux * spawnDist, comPos[1] + uy * spawnDist, comPos[2] + uz * spawnDist],
            [
              comVel[0] + ux * ejectSpeed,
              comVel[1] + uy * ejectSpeed,
              comVel[2] + uz * ejectSpeed,
            ],
            fragMass,
            avgDensity,
            3800 + Math.random() * 1400,
            f % 2 === 0 ? primary.palette.colors : secondary.palette.colors,
            f + 1,
            primary.name
          );
          frag.lastCollisionTime = simTime;
          added.push(frag);
        }

        removedIds.add(primary.id);
        removedIds.add(secondary.id);

        events.push({
          id: nextCollisionId++,
          time: simTime,
          pos: contactPos,
          normal: [nx, ny, nz],
          velCenter: comVel,
          relVel: [rvx, rvy, rvz],
          relSpeed: vRel,
          escapeSpeed: vEsc,
          kineticEnergy: ke,
          radiusScale: sumR * 1.9,
          ejectedMass: mTot * dustFrac,
          regime: 'supercatastrophic',
          primaryName: primary.name,
          secondaryName: secondary.name,
          primaryColor,
          secondaryColor,
          debrisSpawned: count,
          particlesSpawned: Math.round(baseParticleCount * 1.3),
        });
        continue;
      }

      // --- 5. MERGER OR CATASTROPHIC DISRUPTION WITH REMNANT CORE ---
      const isDisruption = allowFragments && disruptionRatio >= 0.36;
      const ejectMassFrac = isDisruption ? Math.min(0.45, 0.14 + 0.25 * disruptionRatio) : 0.015;
      const survivorMass = mTot * (1 - ejectMassFrac);
      const volNew = (primary.radius ** 3 + secondary.radius ** 3) * (survivorMass / mTot);
      const newRadius = Math.cbrt(Math.max(volNew, 1e12));

      updateSpinConservation(primary, primary, secondary, comPos, comVel, newRadius);
      primary.mass = survivorMass;
      primary.radius = newRadius;
      primary.pos = comPos;
      primary.vel = comVel;
      primary.composition = mergeCompositions(primary, secondary);
      primary.lastCollisionTime = simTime;

      const thermalEfficiency = 0.44;
      const cp = primary.kind === 'gas' ? 12000 : 1050;
      const dTemp = Math.min(8500, (ke * thermalEfficiency) / (survivorMass * cp));
      primary.impactHeat += dTemp;

      const scarRad = Math.min(
        1.05,
        Math.max(0.22, Math.cbrt(secondary.mass / primary.mass) * 1.55)
      );
      primary.addImpactScar([nx, ny, nz], scarRad, primary.totalTemp + 1600);

      if (secondary.ring && !primary.ring && secondary.mass > primary.mass * 0.15) {
        primary.ring = { ...secondary.ring };
      }

      let spawned = 0;
      if (isDisruption) {
        const ejectMass = mTot * ejectMassFrac;
        const count = Math.min(
          Math.max(5, Math.round(baseMacroCount * 0.8)),
          config.maxBodies - (bodies.length + added.length)
        );
        const fragMass = (ejectMass * 0.72) / Math.max(1, count);
        for (let f = 0; f < count; f++) {
          const phi = Math.random() * Math.PI * 2;
          const cone = 0.45 + Math.random() * 0.7;
          const rx = Math.cos(phi);
          const ry = (Math.random() - 0.5) * 0.7;
          const rz = Math.sin(phi);
          const ux = nx * (1 - cone * 0.5) + rx * cone;
          const uy = ny * (1 - cone * 0.5) + ry * cone;
          const uz = nz * (1 - cone * 0.5) + rz * cone;
          const ul = Math.hypot(ux, uy, uz) || 1;
          const dxu = ux / ul;
          const dyu = uy / ul;
          const dzu = uz / ul;

          const speed = Math.max(vEsc * 0.75, vRel * (0.28 + Math.random() * 0.35));
          const spawnDist = newRadius * (1.35 + Math.random() * 0.55);
          const frag = createDebrisFragment(
            [comPos[0] + dxu * spawnDist, comPos[1] + dyu * spawnDist, comPos[2] + dzu * spawnDist],
            [comVel[0] + dxu * speed, comVel[1] + dyu * speed, comVel[2] + dzu * speed],
            fragMass,
            secondary.density,
            3200 + Math.random() * 1100,
            secondary.palette.colors,
            f + 1,
            secondary.name
          );
          frag.lastCollisionTime = simTime;
          added.push(frag);
          spawned++;
        }
      }

      removedIds.add(secondary.id);

      const pScale = secondary.isDebris
        ? Math.round(baseParticleCount * 0.12)
        : isDisruption
        ? baseParticleCount
        : Math.round(baseParticleCount * 0.65);

      events.push({
        id: nextCollisionId++,
        time: simTime,
        pos: contactPos,
        normal: [nx, ny, nz],
        velCenter: comVel,
        relVel: [rvx, rvy, rvz],
        relSpeed: vRel,
        escapeSpeed: vEsc,
        kineticEnergy: ke,
        radiusScale: Math.max(secondary.radius * 2.0, newRadius * 0.65),
        ejectedMass: mTot * ejectMassFrac * (isDisruption ? 0.28 : 1),
        regime: isDisruption ? 'disruption' : 'merger',
        primaryName: primary.name,
        secondaryName: secondary.name,
        primaryColor,
        secondaryColor,
        debrisSpawned: spawned,
        particlesSpawned: pScale,
      });
    }
  }

  // --- 6. ROCHE LIMIT TIDAL DISRUPTION CHECK ---
  if (config.enableRoche && bodies.length + added.length < config.maxBodies - 6) {
    const baseMacroCount = Math.max(
      6,
      Math.round(config.macroFragmentsPerCrash * config.debrisDetail)
    );
    const baseParticleCount = Math.max(
      120,
      Math.round(config.particlesPerCrash * config.debrisDetail)
    );

    for (let i = 0; i < bodies.length; i++) {
      const sat = bodies[i];
      if (
        removedIds.has(sat.id) ||
        sat.kind === 'star' ||
        sat.kind === 'blackhole' ||
        sat.kind === 'gas' ||
        sat.isDebris
      ) {
        continue;
      }
      for (let j = 0; j < bodies.length; j++) {
        if (i === j) continue;
        const host = bodies[j];
        if (removedIds.has(host.id) || host.mass < sat.mass * 25) continue;

        const dx = sat.pos[0] - host.pos[0];
        const dy = sat.pos[1] - host.pos[1];
        const dz = sat.pos[2] - host.pos[2];
        const d = Math.hypot(dx, dy, dz);
        const roche = 2.25 * host.radius * Math.cbrt(host.density / Math.max(sat.density, 500));

        if (d < roche && d > host.radius + sat.radius) {
          sat.rocheStress += 0.35 * (roche / d);
          sat.impactHeat += 25;
          if (sat.rocheStress >= 1.0) {
            const count = Math.min(
              baseMacroCount,
              config.maxBodies - (bodies.length + added.length)
            );
            const fragMass = (sat.mass * 0.78) / Math.max(1, count);
            const rvx = sat.vel[0] - host.vel[0];
            const rvy = sat.vel[1] - host.vel[1];
            const rvz = sat.vel[2] - host.vel[2];
            const vMag = Math.hypot(rvx, rvy, rvz) || 1;
            const tx = rvx / vMag;
            const ty = rvy / vMag;
            const tz = rvz / vMag;

            for (let f = 0; f < count; f++) {
              const along = (f / count - 0.5) * sat.radius * 7;
              const radial = (Math.random() - 0.5) * sat.radius * 2.2;
              const nx = dx / d;
              const ny = dy / d;
              const nz = dz / d;
              const px = sat.pos[0] + tx * along + nx * radial;
              const py =
                sat.pos[1] + ty * along + ny * radial + (Math.random() - 0.5) * sat.radius;
              const pz = sat.pos[2] + tz * along + nz * radial;

              const shear = 1 - (radial / d) * 0.5;
              const vx = host.vel[0] + rvx * shear + (Math.random() - 0.5) * vMag * 0.03;
              const vy = host.vel[1] + rvy * shear + (Math.random() - 0.5) * vMag * 0.02;
              const vz = host.vel[2] + rvz * shear + (Math.random() - 0.5) * vMag * 0.03;

              const frag = createDebrisFragment(
                [px, py, pz],
                [vx, vy, vz],
                fragMass,
                sat.density,
                1300,
                sat.palette.colors,
                f + 1,
                sat.name
              );
              frag.lastCollisionTime = simTime;
              added.push(frag);
            }

            if (
              !host.ring &&
              (host.kind === 'gas' || host.kind === 'rocky' || host.kind === 'terran')
            ) {
              host.ring = {
                innerRadiusRatio: Math.max(1.35, (d * 0.8) / host.radius),
                outerRadiusRatio: Math.min(3.4, (d * 1.35) / host.radius),
                color: sat.palette.colors[0] ?? '#cbd5e1',
                opacity: 0.72,
              };
            }

            removedIds.add(sat.id);
            events.push({
              id: nextCollisionId++,
              time: simTime,
              pos: [...sat.pos],
              normal: [dx / d, dy / d, dz / d],
              velCenter: [...sat.vel],
              relVel: [rvx, rvy, rvz],
              relSpeed: vMag,
              escapeSpeed: Math.sqrt((2 * G * host.mass) / Math.max(d, 1)),
              kineticEnergy: 0.5 * sat.mass * (vMag * vMag) * 0.15,
              radiusScale: sat.radius * 2.5,
              ejectedMass: sat.mass * 0.22,
              regime: 'tidal_shred',
              primaryName: host.name,
              secondaryName: sat.name,
              primaryColor: host.palette.colors[0] ?? '#94a3b8',
              secondaryColor: sat.palette.colors[0] ?? '#e2e8f0',
              debrisSpawned: count,
              particlesSpawned: Math.round(baseParticleCount * 1.1),
            });
            break;
          }
        } else {
          sat.rocheStress = Math.max(0, sat.rocheStress - 0.05);
        }
      }
    }
  }

  return { added, removedIds, events };
}

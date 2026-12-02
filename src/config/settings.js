// Physics accuracy sets how finely time is stepped. Graphics quality sets how
// the scene is drawn and how many particles a collision is made of. Particles
// are real simulated mass, so more of them also resolves a collision better.

export const PHYSICS_PRESETS = {
  // eta: time step as a fraction of the shortest dynamical time in the system.
  // courant: the same kind of safety factor for collision particles.
  fast:     { label: 'Fast',     eta: 0.04,  maxSubstepsPerFrame: 2000,  courant: 0.3 },
  standard: { label: 'Standard', eta: 0.015, maxSubstepsPerFrame: 4000,  courant: 0.22 },
  high:     { label: 'High',     eta: 0.004, maxSubstepsPerFrame: 12000, courant: 0.15 },
};

export const GRAPHICS_PRESETS = {
  potato: { label: 'Potato', particles: 400,  textureWidth: 256,  sphereSegments: 24,  maxPixelRatio: 0.75, starCount: 1500,  atmospheres: false, particleDetail: 0 },
  low:    { label: 'Low',    particles: 700,  textureWidth: 512,  sphereSegments: 48,  maxPixelRatio: 1,    starCount: 3500,  atmospheres: true,  particleDetail: 0 },
  medium: { label: 'Medium', particles: 1200, textureWidth: 1024, sphereSegments: 64,  maxPixelRatio: 1.5,  starCount: 6000,  atmospheres: true,  particleDetail: 1 },
  high:   { label: 'High',   particles: 2500, textureWidth: 1536, sphereSegments: 96,  maxPixelRatio: 2,    starCount: 9000,  atmospheres: true,  particleDetail: 1 },
  ultra:  { label: 'Ultra',  particles: 5000, textureWidth: 2048, sphereSegments: 160, maxPixelRatio: 2,    starCount: 14000, atmospheres: true,  particleDetail: 2 },
};

export const DEFAULT_GRAPHICS = 'medium';

// The active graphics profile, read by the rendering modules.
export const GRAPHICS = { ...GRAPHICS_PRESETS[DEFAULT_GRAPHICS] };

export function setGraphics(key) {
  Object.assign(GRAPHICS, GRAPHICS_PRESETS[key]);
}

export const TIME_RATES = [
  { label: '1 second / s', value: 1 },
  { label: '1 minute / s', value: 60 },
  { label: '1 hour / s', value: 3600 },
  { label: '6 hours / s', value: 21600 },
  { label: '1 day / s', value: 86400 },
  { label: '1 week / s', value: 604800 },
  { label: '30 days / s', value: 2592000 },
];

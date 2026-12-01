// Physics accuracy and graphics quality are deliberately separate objects.
// Physics modules never read graphics settings, and the reverse.

export const PHYSICS_PRESETS = {
  // eta: time step as a fraction of the shortest dynamical time in the system.
  fast:     { label: 'Fast',     eta: 0.04,  maxSubstepsPerFrame: 2000 },
  standard: { label: 'Standard', eta: 0.015, maxSubstepsPerFrame: 4000 },
  high:     { label: 'High',     eta: 0.004, maxSubstepsPerFrame: 12000 },
};

// Only one graphics profile exists so far. ULTRA to POTATO will be added here.
export const GRAPHICS = {
  textureWidth: 1024,
  sphereSegments: 96,
  maxPixelRatio: 2,
  starCount: 7000,
};

export const TIME_RATES = [
  { label: '1 second / s', value: 1 },
  { label: '1 minute / s', value: 60 },
  { label: '1 hour / s', value: 3600 },
  { label: '6 hours / s', value: 21600 },
  { label: '1 day / s', value: 86400 },
  { label: '1 week / s', value: 604800 },
  { label: '30 days / s', value: 2592000 },
];

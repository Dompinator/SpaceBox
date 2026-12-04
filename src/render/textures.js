// Procedural surface textures, generated from each body's seed and composition.
import * as THREE from 'three';
import { GRAPHICS } from '../config/settings.js';
import { createRandom } from '../objects/random.js';
import { createNoise } from './noise.js';

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function ramp(stops, x) {
  if (x <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) return mix(stops[i - 1][1], stops[i][1], (x - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  }
  return stops[stops.length - 1][1];
}

// Calls shade(x, y, z) for every texel of an equirectangular map. The
// direction convention matches THREE.SphereGeometry's UVs.
function paint(width, shade) {
  const height = width / 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(width, height);
  let i = 0;
  for (let row = 0; row < height; row++) {
    const theta = ((row + 0.5) / height) * Math.PI;
    const y = Math.cos(theta), s = Math.sin(theta);
    for (let col = 0; col < width; col++) {
      const phi = ((col + 0.5) / width) * Math.PI * 2;
      const c = shade(-Math.cos(phi) * s, y, Math.sin(phi) * s);
      image.data[i++] = c[0];
      image.data[i++] = c[1];
      image.data[i++] = c[2];
      image.data[i++] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function rockyTexture(body, rng, { noise, fbm }) {
  // Surface appearance follows the temperature at the time of placement.
  const frozen = body.temperature < 255;
  const molten = body.temperature > 900;
  const boiling = body.temperature > 373;
  // Open water needs water, an atmosphere and a temperature below boiling.
  const wet = body.waterFraction > 0 && body.hasAtmosphere && !boiling;
  const icy = !boiling && (body.waterFraction > 0 || body.hasAtmosphere);
  const seaLevel = wet ? 0.46 + Math.min(0.12, body.waterFraction * 4) : 0;
  const iceLine = icy ? 0.55 + 0.4 * smooth(230, 320, body.temperature) : 2;
  const dry = rng.pick([
    [[0.25, [62, 52, 46]], [0.5, [128, 96, 70]], [0.75, [184, 150, 112]]],
    [[0.25, [54, 54, 56]], [0.5, [112, 108, 104]], [0.75, [172, 166, 156]]],
    [[0.25, [80, 42, 28]], [0.5, [150, 80, 46]], [0.75, [206, 140, 92]]],
  ]);
  const living = [[0.46, [194, 175, 130]], [0.5, [70, 98, 52]], [0.6, [112, 108, 66]], [0.7, [128, 108, 88]], [0.8, [220, 218, 214]]];
  const craters = [];
  if (!body.hasAtmosphere) {
    for (let i = 0; i < 90; i++) {
      const z = rng.range(-1, 1), a = rng.range(0, Math.PI * 2), s = Math.sqrt(1 - z * z);
      craters.push([s * Math.cos(a), z, s * Math.sin(a), rng.logRange(0.025, 0.28)]);
    }
  }
  return paint(GRAPHICS.textureWidth, (x, y, z) => {
    const h = fbm(x * 2.1 + 11, y * 2.1, z * 2.1, 7);
    const detail = noise(x * 60, y * 60, z * 60) - 0.5;
    let c;
    if (wet && !molten && h < seaLevel) c = ramp([[seaLevel - 0.2, [8, 24, 58]], [seaLevel, [28, 88, 122]]], h);
    else c = ramp(wet && !frozen && !molten ? living : dry, h + detail * 0.04);
    for (const [cx, cy, cz, radius] of craters) {
      const d2 = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2;
      if (d2 > radius * radius * 1.7) continue;
      const d = Math.sqrt(d2) / radius;
      const shade = d < 0.85 ? 0.8 + 0.2 * d * d : 1 + 0.28 * Math.max(0, 1 - Math.abs(d - 1) / 0.25);
      c = [c[0] * shade, c[1] * shade, c[2] * shade];
    }
    if (molten) {
      const crack = 1 - Math.abs(fbm(x * 5, y * 5, z * 5, 5) - 0.5) * 2;
      c = mix([c[0] * 0.35, c[1] * 0.3, c[2] * 0.3], [255, 110, 20], smooth(0.9, 1, crack));
    }
    const polar = Math.abs(y) + (fbm(x * 6, y * 6, z * 6, 4) - 0.5) * 0.3;
    if (!molten) c = mix(c, [232, 238, 244], smooth(iceLine, iceLine + 0.05, polar));
    if (body.hasAtmosphere && !molten) {
      const cloud = fbm(x * 3 + 40 + h, y * 7, z * 3 + h, 6);
      c = mix(c, [240, 242, 246], smooth(0.53, 0.75, cloud) * 0.85);
    }
    return c;
  });
}

function gasTexture(body, rng, { fbm }) {
  const palette = rng.pick([
    [[112, 76, 52], [196, 160, 120], [232, 218, 192], [168, 112, 76]],
    [[160, 136, 98], [214, 194, 150], [238, 226, 192], [186, 164, 120]],
    [[46, 82, 128], [96, 142, 180], [178, 208, 224], [70, 112, 156]],
    [[88, 60, 84], [158, 112, 116], [214, 180, 164], [120, 84, 100]],
  ]);
  const bands = Array.from({ length: 24 }, () => rng.pick(palette));
  const stops = bands.map((c, i) => [i / (bands.length - 1), c]);
  const storm = { lat: rng.range(-0.5, 0.5), lon: rng.range(-Math.PI, Math.PI), size: rng.range(0.07, 0.16) };
  return paint(GRAPHICS.textureWidth, (x, y, z) => {
    const warp = fbm(x * 3, y * 9, z * 3, 5) - 0.5;
    const swirl = fbm(x * 8 + warp * 4, y * 22, z * 8, 5) - 0.5;
    let c = ramp(stops, (y + 1) / 2 + warp * 0.07 + swirl * 0.025);
    let dLon = Math.atan2(z, x) - storm.lon;
    dLon = Math.atan2(Math.sin(dLon), Math.cos(dLon));
    const d = Math.hypot(dLon * 0.55, (y - storm.lat) * 1.4) / storm.size;
    if (d < 1) c = mix(c, palette[3], (1 - d * d) * (0.75 + swirl));
    const shade = 1 + swirl * 0.35 - 0.25 * y ** 6;
    return [c[0] * shade, c[1] * shade, c[2] * shade];
  });
}

/** Approximate colour of a glowing body at `kelvin`, as 0..1 RGB. */
export function blackbody(kelvin) {
  const t = Math.min(40000, Math.max(1000, kelvin)) / 100;
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305;
  const clamp = (v) => Math.min(255, Math.max(0, v)) / 255;
  return [clamp(r), clamp(g), clamp(b)];
}

function starTexture({ fbm }, kelvin = 5772) {
  // Hotter stars look whiter and bluer, cooler ones deeper orange and red.
  const tint = blackbody(kelvin).map((v, k) => v / [1, 0.93, 0.84][k]);
  return paint(GRAPHICS.textureWidth, (x, y, z) => {
    const g = fbm(x * 28, y * 28, z * 28, 4);
    const spots = smooth(0.7, 0.78, fbm(x * 4 + 7, y * 4, z * 4, 5));
    const c = ramp([[0.3, [255, 168, 60]], [0.5, [255, 214, 130]], [0.7, [255, 244, 214]]], g);
    const m = mix(c, [140, 62, 20], spots);
    return [Math.min(255, m[0] * tint[0]), Math.min(255, m[1] * tint[1]), Math.min(255, m[2] * tint[2])];
  });
}

export function createSurfaceTexture(body) {
  const rng = createRandom(body.seed + 1);
  const noise = createNoise(body.seed);
  if (body.type === 'star') return starTexture(noise, body.temperature);
  if (body.type === 'gas') return gasTexture(body, rng, noise);
  return rockyTexture(body, rng, noise);
}

export function createGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,250,235,1)');
  g.addColorStop(0.12, 'rgba(255,224,160,0.75)');
  g.addColorStop(0.35, 'rgba(255,170,80,0.18)');
  g.addColorStop(1, 'rgba(255,140,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

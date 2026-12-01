import * as THREE from 'three';
import type { Body } from '../sim/body';

function hash3(x: number, y: number, z: number, s: number): number {
  let h =
    Math.imul(x, 374761393) ^
    Math.imul(y, 668265263) ^
    Math.imul(z, 1274126177) ^
    Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

function vnoise(x: number, y: number, z: number, s: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = fade(x - xi);
  const fy = fade(y - yi);
  const fz = fade(z - zi);

  const c000 = hash3(xi, yi, zi, s);
  const c100 = hash3(xi + 1, yi, zi, s);
  const c010 = hash3(xi, yi + 1, zi, s);
  const c110 = hash3(xi + 1, yi + 1, zi, s);
  const c001 = hash3(xi, yi, zi + 1, s);
  const c101 = hash3(xi + 1, yi, zi + 1, s);
  const c011 = hash3(xi, yi + 1, zi + 1, s);
  const c111 = hash3(xi + 1, yi + 1, zi + 1, s);

  return lerp(
    lerp(lerp(c000, c100, fx), lerp(c010, c110, fx), fy),
    lerp(lerp(c001, c101, fx), lerp(c011, c111, fx), fy),
    fz
  );
}

function fbm(x: number, y: number, z: number, s: number, oct: number): number {
  let a = 0.5;
  let f = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += a * vnoise(x * f, y * f, z * f, s + i * 19);
    norm += a;
    a *= 0.5;
    f *= 2.04;
  }
  return sum / norm;
}

function hexToRgb(c: string): [number, number, number] {
  return [
    parseInt(c.slice(1, 3), 16),
    parseInt(c.slice(3, 5), 16),
    parseInt(c.slice(5, 7), 16),
  ];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export interface BodyTextureSet {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export function generateBodyTextures(
  body: Body,
  width: number,
  maxAnisotropy: number
): BodyTextureSet {
  const w = width;
  const h = Math.max(32, width >> 1);

  const albedoCv = document.createElement('canvas');
  albedoCv.width = w;
  albedoCv.height = h;
  const albedoCtx = albedoCv.getContext('2d')!;
  const albedoImg = albedoCtx.createImageData(w, h);

  const bumpCv = document.createElement('canvas');
  bumpCv.width = w;
  bumpCv.height = h;
  const bumpCtx = bumpCv.getContext('2d')!;
  const bumpImg = bumpCtx.createImageData(w, h);

  const roughCv = document.createElement('canvas');
  roughCv.width = w;
  roughCv.height = h;
  const roughCtx = roughCv.getContext('2d')!;
  const roughImg = roughCtx.createImageData(w, h);

  const cols = body.palette.colors.map(hexToRgb);
  const style = body.palette.style;
  const seed = body.seed;

  // Deterministic crater centers for barren/rocky/debris/ice worlds
  const craters: { x: number; y: number; z: number; r: number; depth: number }[] = [];
  if (style === 'barren' || style === 'ice' || style === 'debris') {
    const count = style === 'barren' ? 28 : 16;
    for (let i = 0; i < count; i++) {
      const u = hash3(i, 1, 7, seed) * 2 - 1;
      const phi = hash3(i, 2, 11, seed) * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      craters.push({
        x: s * Math.cos(phi),
        y: u,
        z: s * Math.sin(phi),
        r: 0.08 + hash3(i, 3, 13, seed) * 0.24,
        depth: 0.35 + hash3(i, 4, 17, seed) * 0.65,
      });
    }
  }

  for (let py = 0; py < h; py++) {
    const v = (py + 0.5) / h;
    const theta = v * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    for (let px = 0; px < w; px++) {
      const u = (px + 0.5) / w;
      const phi = u * Math.PI * 2;
      const x = sinT * Math.cos(phi);
      const y = cosT;
      const z = sinT * Math.sin(phi);

      let rgb: [number, number, number] = [128, 128, 128];
      let heightVal = 0.5;
      let roughVal = 0.85;

      if (style === 'terran') {
        const cont = fbm(x * 2.1, y * 2.1, z * 2.1, seed, 6);
        const detail = fbm(x * 7.5, y * 7.5, z * 7.5, seed + 53, 4);
        const elev = cont * 0.82 + detail * 0.18;
        const seaLevel = 0.5;

        if (elev < seaLevel) {
          const depth = clamp01(elev / seaLevel);
          rgb = mixRgb(cols[0], cols[1], Math.pow(depth, 1.4));
          heightVal = 0.35;
          roughVal = 0.18; // Glossy ocean
        } else {
          const landT = clamp01((elev - seaLevel) / 0.35);
          const dry = clamp01(fbm(x * 3.5, y * 3.5, z * 3.5, seed + 121, 3) * 1.4 - Math.abs(y) * 0.4);
          const greenOrDesert = mixRgb(cols[2], cols[3], clamp01(dry * 0.7 + landT * 0.45));
          rgb = mixRgb(greenOrDesert, [160, 155, 148], clamp01((landT - 0.65) * 3.2));
          heightVal = 0.45 + landT * 0.52;
          roughVal = 0.88;
        }

        // Polar ice caps
        const pole = Math.abs(y) + (detail - 0.5) * 0.22;
        if (pole > 0.84) {
          const iceMix = clamp01((pole - 0.84) * 10);
          rgb = mixRgb(rgb, [238, 245, 252], iceMix);
          roughVal = lerp(roughVal, 0.45, iceMix);
        }

        // Subtle cloud wisps baked softly
        const clouds = fbm(x * 3.2 + 4.1, y * 4.5, z * 3.2, seed + 701, 4);
        if (clouds > 0.59) {
          const cAlpha = clamp01((clouds - 0.59) * 2.2) * 0.65;
          rgb = mixRgb(rgb, [248, 252, 255], cAlpha);
          roughVal = lerp(roughVal, 0.75, cAlpha);
        }
      } else if (style === 'barren' || style === 'debris') {
        const baseN = fbm(x * 3.1, y * 3.1, z * 3.1, seed, 5);
        const ridge = Math.abs(fbm(x * 8.5, y * 8.5, z * 8.5, seed + 91, 3) - 0.5) * 2;
        let craterMod = 0;
        for (let c = 0; c < craters.length; c++) {
          const cr = craters[c];
          const dx = x - cr.x;
          const dy = y - cr.y;
          const dz = z - cr.z;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d < cr.r) {
            const rn = d / cr.r;
            if (rn < 0.78) {
              const bowl = 1 - (rn / 0.78) ** 2;
              craterMod -= bowl * 0.45 * cr.depth;
            } else {
              const rim = 1 - Math.abs(rn - 0.88) / 0.12;
              craterMod += Math.max(0, rim) * 0.28 * cr.depth;
            }
          }
        }
        heightVal = clamp01(baseN * 0.65 + ridge * 0.25 + craterMod + 0.1);
        rgb = mixRgb(cols[0], cols[1] ?? cols[0], clamp01(heightVal * 1.15));
        roughVal = 0.92;
      } else if (style === 'lava') {
        const crust = fbm(x * 4.2, y * 4.2, z * 4.2, seed, 5);
        const cracks = Math.abs(fbm(x * 9.0, y * 9.0, z * 9.0, seed + 33, 4) - 0.5) * 2;
        const lavaMask = clamp01(1 - cracks * 4.2);
        rgb = mixRgb(cols[0], cols[1] ?? cols[0], crust * 0.75);
        if (lavaMask > 0.05) {
          rgb = mixRgb(rgb, cols[2] ?? [255, 110, 20], lavaMask);
        }
        heightVal = clamp01(crust * 0.75 + (1 - lavaMask) * 0.25);
        roughVal = lerp(0.9, 0.35, lavaMask);
      } else if (style === 'ice') {
        const n = fbm(x * 4.0, y * 4.0, z * 4.0, seed, 5);
        const lineae = Math.abs(fbm(x * 11, y * 11, z * 11, seed + 77, 3) - 0.5) * 2;
        const fracture = clamp01(1 - lineae * 5.5);
        rgb = mixRgb(cols[0], cols[1] ?? cols[0], clamp01((n - 0.28) * 1.6));
        rgb = mixRgb(rgb, [110, 145, 180], fracture * 0.55);
        heightVal = clamp01(n * 0.8 + (1 - fracture) * 0.2);
        roughVal = lerp(0.32, 0.62, n);
      } else if (style === 'gas') {
        const turb = fbm(x * 4.2, y * 4.2, z * 4.2, seed, 5);
        const swirl = fbm(x * 9.5 + turb * 0.8, y * 24, z * 9.5, seed + 17, 4);
        const lat = y * 8.5 + (turb - 0.5) * 2.1 + (swirl - 0.5) * 0.55;
        const bandT = (Math.sin(lat) * 0.5 + 0.5) * (cols.length - 1);
        const i0 = Math.floor(bandT);
        const i1 = Math.min(cols.length - 1, i0 + 1);
        rgb = mixRgb(cols[i0], cols[i1], bandT - i0);
        const fine = (swirl - 0.5) * 32;
        rgb = [rgb[0] + fine, rgb[1] + fine, rgb[2] + fine];
        heightVal = clamp01(0.45 + swirl * 0.25);
        roughVal = 0.78;
      } else {
        // Star / fallback
        const n = fbm(x * 6, y * 6, z * 6, seed, 5);
        rgb = mixRgb(cols[0], cols[1] ?? cols[0], n);
        heightVal = n;
        roughVal = 0.9;
      }

      const idx = (py * w + px) * 4;
      albedoImg.data[idx] = clamp01(rgb[0] / 255) * 255;
      albedoImg.data[idx + 1] = clamp01(rgb[1] / 255) * 255;
      albedoImg.data[idx + 2] = clamp01(rgb[2] / 255) * 255;
      albedoImg.data[idx + 3] = 255;

      const bByte = Math.round(clamp01(heightVal) * 255);
      bumpImg.data[idx] = bByte;
      bumpImg.data[idx + 1] = bByte;
      bumpImg.data[idx + 2] = bByte;
      bumpImg.data[idx + 3] = 255;

      const rByte = Math.round(clamp01(roughVal) * 255);
      roughImg.data[idx] = rByte;
      roughImg.data[idx + 1] = rByte;
      roughImg.data[idx + 2] = rByte;
      roughImg.data[idx + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albedoCv);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCv);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCv);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  return { albedoMap, bumpMap, roughnessMap };
}

export function createSoftGlowTexture(inner = '#ffffff', mid = 'rgba(255,190,110,0.45)'): THREE.CanvasTexture {
  const size = 128;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.28, mid);
  g.addColorStop(0.65, 'rgba(255,140,60,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,240,220,0.85)');
  g.addColorStop(0.7, 'rgba(255,180,100,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMarkerTexture(): THREE.CanvasTexture {
  const size = 64;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d')!;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 4, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

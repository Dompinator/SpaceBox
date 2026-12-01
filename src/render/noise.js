// 3D value noise. Sampling on the sphere surface avoids seams and pole pinching.
export function createNoise(seed) {
  const hash = (x, y, z) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ seed;
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const noise = (x, y, z) => {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    let fx = x - ix, fy = y - iy, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    fz = fz * fz * (3 - 2 * fz);
    return lerp(
      lerp(lerp(hash(ix, iy, iz), hash(ix + 1, iy, iz), fx), lerp(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), fx), fy),
      lerp(lerp(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), fx), lerp(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), fx), fy),
      fz,
    );
  };
  // Fractal sum, normalised to 0..1.
  const fbm = (x, y, z, octaves) => {
    let sum = 0, amplitude = 0.5, total = 0, f = 1;
    for (let i = 0; i < octaves; i++) {
      sum += amplitude * noise(x * f, y * f, z * f);
      total += amplitude;
      amplitude *= 0.52;
      f *= 2.03;
    }
    return sum / total;
  };
  return { noise, fbm };
}

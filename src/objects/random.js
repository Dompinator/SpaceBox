// Seedable random numbers (mulberry32), so a body's appearance is reproducible.
export function createRandom(seed = (Math.random() * 2 ** 32) >>> 0) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    seed: state,
    next,
    range: (min, max) => min + (max - min) * next(),
    logRange: (min, max) => min * (max / min) ** next(),
    pick: (list) => list[Math.floor(next() * list.length)],
  };
}

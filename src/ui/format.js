import { AU, DAY, YEAR, EARTH_MASS, EARTH_RADIUS, JUPITER_MASS, SUN_MASS, SUN_RADIUS } from '../config/constants.js';

export function number(x, digits = 3) {
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e6 || a < 1e-3) {
    const [m, e] = x.toExponential(digits - 1).split('e');
    return `${m} × 10${[...String(Number(e))].map((c) => '⁻¹²³⁴⁵⁶⁷⁸⁹'['-123456789'.indexOf(c)] ?? '⁰').join('')}`;
  }
  return x.toLocaleString('en-US', { maximumSignificantDigits: Math.max(digits, Math.floor(Math.log10(a)) + 1) });
}

function count(x, unit) {
  const text = number(x);
  return `${text} ${unit}${text === '1' ? '' : 's'}`;
}

export function mass(kg) {
  if (kg > 0.05 * SUN_MASS) return count(kg / SUN_MASS, 'Sun');
  if (kg > 0.1 * JUPITER_MASS) return count(kg / JUPITER_MASS, 'Jupiter');
  return count(kg / EARTH_MASS, 'Earth');
}

export function radius(m) {
  const relative = m > 0.1 * SUN_RADIUS ? count(m / SUN_RADIUS, 'Sun') : count(m / EARTH_RADIUS, 'Earth');
  return `${number(m / 1000)} km (${relative})`;
}

export function distance(m) {
  return Math.abs(m) >= 0.02 * AU ? `${number(m / AU)} AU` : `${number(m / 1000)} km`;
}

export function speed(ms) {
  return Math.abs(ms) >= 1000 ? `${number(ms / 1000)} km/s` : `${number(ms)} m/s`;
}

export function duration(s) {
  if (!Number.isFinite(s)) return 'not bound';
  if (s >= 2 * YEAR) return `${number(s / YEAR)} years`;
  if (s >= 2 * DAY) return `${number(s / DAY)} days`;
  if (s >= 7200) return `${number(s / 3600)} hours`;
  if (s >= 120) return `${number(s / 60)} min`;
  return `${number(s)} s`;
}

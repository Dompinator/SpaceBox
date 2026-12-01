export const G = 6.6743e-11;
export const AU = 1.495978707e11;
export const R_EARTH = 6.371e6;
export const M_EARTH = 5.972e24;
export const R_MOON = 1.7374e6;
export const M_MOON = 7.342e22;
export const R_JUPITER = 6.9911e7;
export const M_JUPITER = 1.8982e27;
export const M_SUN = 1.98847e30;
export const R_SUN = 6.957e8;
export const L_SUN = 3.828e26;
export const SIGMA = 5.670374419e-8;
export const C_LIGHT = 2.99792458e8;

export const HR = 3600;
export const DAY = 86400;
export const YR = 365.25 * DAY;
export const DEG = Math.PI / 180;

// 1 render unit = 1,000 km. Physics always runs in SI (metres, kg, s, float64).
export const RENDER_SCALE = 1e-6;

export function formatSci(x: number, d = 3): string {
  if (x === 0) return '0';
  if (!Number.isFinite(x)) return '∞';
  return x.toExponential(d);
}

export function formatNum(x: number, d = 2): string {
  if (!Number.isFinite(x)) return '∞';
  return x.toLocaleString('en-US', {
    maximumFractionDigits: d,
    minimumFractionDigits: 0,
  });
}

export function formatDuration(s: number): string {
  if (!Number.isFinite(s)) return '∞';
  const abs = Math.abs(s);
  if (abs >= YR * 2) return `${formatNum(s / YR, 2)} yr`;
  if (abs >= DAY * 2) return `${formatNum(s / DAY, 1)} d`;
  if (abs >= HR * 2) return `${formatNum(s / HR, 1)} h`;
  if (abs >= 120) return `${formatNum(s / 60, 1)} min`;
  return `${formatNum(s, 1)} s`;
}

export function formatClock(s: number): string {
  const daysTotal = Math.floor(s / DAY);
  const years = Math.floor(daysTotal / 365);
  const days = daysTotal % 365;
  const hours = Math.floor((s % DAY) / HR);
  const mins = Math.floor((s % HR) / 60);
  if (years > 0) {
    return `T+ ${formatNum(years, 0)}y ${String(days).padStart(3, '0')}d ${String(hours).padStart(2, '0')}h`;
  }
  return `T+ ${formatNum(days, 0)}d ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
}

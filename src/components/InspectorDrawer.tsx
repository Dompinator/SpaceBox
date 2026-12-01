import { Crosshair, Flame, Moon, Trash2, X } from 'lucide-react';
import type { Body } from '../sim/body';
import {
  AU,
  M_EARTH,
  M_SUN,
  R_EARTH,
  R_SUN,
  formatDuration,
  formatNum,
  formatSci,
} from '../sim/constants';
import type { OrbitalElements } from '../sim/orbits';

export interface InspectorSnapshot {
  body: Body;
  orbital: OrbitalElements | null;
  speedMs: number;
  distanceAu: number;
}

interface InspectorDrawerProps {
  snapshot: InspectorSnapshot | null;
  onClose: () => void;
  onFocus: (id: number) => void;
  onLaunchImpactor: (targetId: number, size: 'asteroid' | 'moon' | 'planet') => void;
  onAddMoon: (targetId: number) => void;
  onScaleMass: (targetId: number, factor: number) => void;
  onHeatBody: (targetId: number) => void;
  onDelete: (targetId: number) => void;
}

export function InspectorDrawer({
  snapshot,
  onClose,
  onFocus,
  onLaunchImpactor,
  onAddMoon,
  onScaleMass,
  onHeatBody,
  onDelete,
}: InspectorDrawerProps) {
  if (!snapshot) return null;
  const { body, orbital, speedMs } = snapshot;

  const isStellar = body.kind === 'star' || body.kind === 'blackhole';
  const tempK = body.totalTemp;
  const tempC = tempK - 273.15;

  return (
    <aside
      aria-label="Body Inspector"
      className="pointer-events-auto fixed right-3 top-16 z-20 flex max-h-[calc(100vh-190px)] w-80 flex-col rounded-xl border border-slate-700/50 bg-[#090d16]/92 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-800 px-4 py-3">
        <div className="min-w-0">
          <h2 className="font-display truncate text-base font-semibold text-white">
            {body.name}
          </h2>
          <p className="truncate text-xs text-slate-400">{body.typeLabel}</p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onFocus(body.id)}
            title="Focus camera"
            className="rounded-lg border border-slate-700/60 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-cyan-300 hover:bg-slate-700 cursor-pointer"
          >
            Focus
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="sb-scroll flex-1 space-y-4 overflow-y-auto px-4 py-3 text-xs">
        {/* Quick Collision & Sandbox Actions */}
        <section className="space-y-2">
          <div className="text-[11px] font-medium text-slate-400">Collision &amp; Orbit Actions</div>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => onLaunchImpactor(body.id, 'asteroid')}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
              title="Fire a hypervelocity iron asteroid on a direct intercept course"
            >
              <Crosshair className="h-3 w-3 shrink-0" />
              <span>Asteroid</span>
            </button>
            <button
              type="button"
              onClick={() => onLaunchImpactor(body.id, 'moon')}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 py-1.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
              title="Launch a moon-sized impactor"
            >
              <Crosshair className="h-3 w-3 shrink-0" />
              <span>Moon Hit</span>
            </button>
            <button
              type="button"
              onClick={() => onLaunchImpactor(body.id, 'planet')}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-orange-500/40 bg-orange-500/15 px-2 py-1.5 text-[11px] font-medium text-orange-200 hover:bg-orange-500/25 cursor-pointer"
              title="Launch a Mars-class protoplanet collision"
            >
              <Crosshair className="h-3 w-3 shrink-0" />
              <span>Giant Hit</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onAddMoon(body.id)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700/70 bg-slate-800/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-700/80 cursor-pointer"
            >
              <Moon className="h-3.5 w-3.5 text-cyan-300" />
              <span>Add Moon</span>
            </button>
            <button
              type="button"
              onClick={() => onHeatBody(body.id)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700/70 bg-slate-800/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-700/80 cursor-pointer"
            >
              <Flame className="h-3.5 w-3.5 text-orange-400" />
              <span>Superheat</span>
            </button>
          </div>
        </section>

        {/* Mass Quick Modifiers */}
        <section className="space-y-1.5 border-t border-slate-800/80 pt-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Adjust Mass</span>
            <span className="font-mono-num text-slate-200">
              {isStellar
                ? `${formatNum(body.mass / M_SUN, 3)} M☉`
                : `${formatNum(body.mass / M_EARTH, 3)} M⊕`}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[0.5, 0.9, 1.5, 5].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => onScaleMass(body.id, f)}
                className="rounded border border-slate-700/60 bg-slate-900/80 py-1 font-mono-num text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                ×{f}
              </button>
            ))}
          </div>
        </section>

        {/* Physical Telemetry */}
        <section className="space-y-1.5 border-t border-slate-800/80 pt-3">
          <div className="text-[11px] font-medium text-slate-400">Physical Properties</div>
          <dl className="divide-y divide-slate-800/60">
            <div className="flex justify-between gap-2 py-1.5">
              <dt className="text-slate-400">Radius</dt>
              <dd className="font-mono-num text-right text-slate-100">
                {formatNum(body.radius / 1000, 0)} km (
                {isStellar
                  ? `${formatNum(body.radius / R_SUN, 2)} R☉`
                  : `${formatNum(body.radius / R_EARTH, 2)} R⊕`}
                )
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-1.5">
              <dt className="text-slate-400">Mass</dt>
              <dd className="font-mono-num text-right text-slate-100">{formatSci(body.mass, 3)} kg</dd>
            </div>
            <div className="flex justify-between gap-2 py-1.5">
              <dt className="text-slate-400">Density</dt>
              <dd className="font-mono-num text-right text-slate-100">
                {formatNum(body.density, 0)} kg/m³
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-1.5">
              <dt className="text-slate-400">Surface Gravity</dt>
              <dd className="font-mono-num text-right text-slate-100">
                {formatNum(body.surfaceGravity, 2)} m/s²
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-1.5">
              <dt className="text-slate-400">Escape Velocity</dt>
              <dd className="font-mono-num text-right text-slate-100">
                {formatNum(body.escapeVelocity / 1000, 2)} km/s
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-1.5">
              <dt className="text-slate-400">Temperature</dt>
              <dd
                className={`font-mono-num text-right ${
                  tempK > 900 ? 'text-orange-300 font-semibold' : 'text-slate-100'
                }`}
              >
                {formatNum(tempK, 0)} K ({formatNum(tempC, 0)} °C)
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-1.5">
              <dt className="text-slate-400">Speed</dt>
              <dd className="font-mono-num text-right text-cyan-300">
                {formatNum(speedMs / 1000, 2)} km/s
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-1.5">
              <dt className="text-slate-400">Rotation / Tilt</dt>
              <dd className="font-mono-num text-right text-slate-100">
                {formatNum(body.spinPeriod / 3600, 1)} h ·{' '}
                {formatNum((body.axialTilt * 180) / Math.PI, 1)}°
              </dd>
            </div>
          </dl>
        </section>

        {/* Orbital Elements */}
        {orbital && (
          <section className="space-y-1.5 border-t border-slate-800/80 pt-3">
            <div className="text-[11px] font-medium text-slate-400">
              Orbit around {orbital.primaryName}
            </div>
            <dl className="divide-y divide-slate-800/60">
              <div className="flex justify-between gap-2 py-1.5">
                <dt className="text-slate-400">Semi-major Axis</dt>
                <dd className="font-mono-num text-right text-slate-100">
                  {orbital.bound ? `${formatNum(orbital.semiMajorAxis / AU, 4)} AU` : 'Hyperbolic'}
                </dd>
              </div>
              <div className="flex justify-between gap-2 py-1.5">
                <dt className="text-slate-400">Eccentricity</dt>
                <dd className="font-mono-num text-right text-slate-100">
                  {formatNum(orbital.eccentricity, 3)}
                </dd>
              </div>
              <div className="flex justify-between gap-2 py-1.5">
                <dt className="text-slate-400">Inclination</dt>
                <dd className="font-mono-num text-right text-slate-100">
                  {formatNum(orbital.inclinationDeg, 1)}°
                </dd>
              </div>
              <div className="flex justify-between gap-2 py-1.5">
                <dt className="text-slate-400">Orbital Period</dt>
                <dd className="font-mono-num text-right text-slate-100">
                  {orbital.bound ? formatDuration(orbital.period) : 'Unbound'}
                </dd>
              </div>
            </dl>
          </section>
        )}

        {/* Composition */}
        <section className="space-y-1.5 border-t border-slate-800/80 pt-3">
          <div className="text-[11px] font-medium text-slate-400">Composition</div>
          <div className="space-y-1">
            {body.composition.map((c) => (
              <div key={c.name} className="flex justify-between text-[11px] text-slate-300">
                <span>{c.name}</span>
                <span className="font-mono-num text-slate-400">{c.pct}%</span>
              </div>
            ))}
          </div>
        </section>

        <div className="border-t border-slate-800/80 pt-3">
          <button
            type="button"
            onClick={() => onDelete(body.id)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove Body</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

import {
  ChevronDown,
  ChevronUp,
  Download,
  Pause,
  Play,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { formatDuration, formatNum, formatSci } from '../sim/constants';
import { BODY_TEMPLATES, type BodyTemplateId } from '../sim/presets';
import type {
  CollisionEvent,
  CollisionModel,
  GraphicsQuality,
  IntegratorType,
  PhysicsQuality,
  PlacementMode,
  SimConfig,
} from '../sim/types';

export type DockTab = 'spawn' | 'physics' | 'log' | 'visuals';

const SPEED_PRESETS = [
  { label: '1s/s', value: 1 },
  { label: '1m/s', value: 60 },
  { label: '10m/s', value: 600 },
  { label: '1h/s', value: 3600 },
  { label: '1d/s', value: 86400 },
  { label: '3d/s', value: 86400 * 3 },
  { label: '1w/s', value: 86400 * 7 },
  { label: '1mo/s', value: 86400 * 30 },
];

interface ControlDockProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  running: boolean;
  onToggleRunning: () => void;
  simSpeed: number;
  onChangeSimSpeed: (speed: number) => void;
  armedTemplate: BodyTemplateId | null;
  onArmTemplate: (tpl: BodyTemplateId | null) => void;
  placementMode: PlacementMode;
  onChangePlacementMode: (mode: PlacementMode) => void;
  eccentricity: number;
  onChangeEccentricity: (e: number) => void;
  inclinationDeg: number;
  onChangeInclinationDeg: (deg: number) => void;
  cannonSpeedKms: number;
  onChangeCannonSpeedKms: (kms: number) => void;
  onSpawnBelt: () => void;
  simConfig: SimConfig;
  onChangeSimConfig: (patch: Partial<SimConfig>) => void;
  physicsQuality: PhysicsQuality;
  onChangePhysicsQuality: (q: PhysicsQuality) => void;
  graphicsQuality: GraphicsQuality;
  onChangeGraphicsQuality: (q: GraphicsQuality) => void;
  showTrails: boolean;
  onToggleTrails: () => void;
  showVectors: boolean;
  onToggleVectors: () => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  showHabitableZone: boolean;
  onToggleHabitableZone: () => void;
  collisionLog: CollisionEvent[];
  onExportJson: () => void;
  onImportJson: () => void;
}

export function ControlDock({
  collapsed,
  onToggleCollapsed,
  running,
  onToggleRunning,
  simSpeed,
  onChangeSimSpeed,
  armedTemplate,
  onArmTemplate,
  placementMode,
  onChangePlacementMode,
  eccentricity,
  onChangeEccentricity,
  inclinationDeg,
  onChangeInclinationDeg,
  cannonSpeedKms,
  onChangeCannonSpeedKms,
  onSpawnBelt,
  simConfig,
  onChangeSimConfig,
  physicsQuality,
  onChangePhysicsQuality,
  graphicsQuality,
  onChangeGraphicsQuality,
  showTrails,
  onToggleTrails,
  showVectors,
  onToggleVectors,
  showGrid,
  onToggleGrid,
  showHabitableZone,
  onToggleHabitableZone,
  collisionLog,
  onExportJson,
  onImportJson,
}: ControlDockProps) {
  const [tab, setTab] = useState<DockTab>('spawn');
  const [catFilter, setCatFilter] = useState<'All' | 'Star' | 'Planet' | 'Minor'>('All');

  const filteredTemplates =
    catFilter === 'All'
      ? BODY_TEMPLATES
      : BODY_TEMPLATES.filter((t) => t.category === catFilter);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-3 pb-3">
      {/* Collapse / Expand Handle */}
      <button
        type="button"
        onClick={onToggleCollapsed}
        className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-slate-700/60 bg-[#090d16]/92 px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
      >
        {collapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5 text-cyan-300" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {!collapsed && (
        <div className="pointer-events-auto w-full max-w-[940px] rounded-xl border border-slate-700/50 bg-[#090d16]/92 shadow-2xl">
          {/* Top Row: Playback, Time Speed & Dock Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 px-3 py-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleRunning}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  running
                    ? 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                    : 'border border-slate-600/80 bg-slate-800 text-slate-100 hover:bg-slate-700'
                }`}
              >
                {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{running ? 'Pause' : 'Run Physics'}</span>
              </button>

              <div className="flex items-center gap-0.5 rounded-lg border border-slate-800 bg-slate-900/90 p-0.5 overflow-x-auto">
                {SPEED_PRESETS.map((p) => {
                  const active = Math.abs(simSpeed - p.value) < 0.01;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => onChangeSimSpeed(p.value)}
                      className={`rounded-md px-2 py-1 font-mono-num text-[11px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-slate-700 text-cyan-300 font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 p-0.5">
              {(
                [
                  ['spawn', 'Add & Crash'],
                  ['physics', 'Collision Lab'],
                  ['log', `Impacts (${collisionLog.length})`],
                  ['visuals', 'Visuals & I/O'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === id
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/30'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Tab Body */}
          <div className="px-3 py-2.5">
            {tab === 'spawn' && (
              <div className="space-y-2.5">
                {/* Placement Mode + Parameters */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 p-0.5">
                    {(
                      [
                        ['orbit', 'Orbit'],
                        ['slingshot', 'Slingshot Aim'],
                        ['cannon', 'Impact Cannon'],
                        ['still', 'Stationary'],
                      ] as [PlacementMode, string][]
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChangePlacementMode(mode)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          placementMode === mode
                            ? 'bg-slate-700 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {placementMode === 'orbit' && (
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
                      <label className="flex items-center gap-2">
                        <span className="text-slate-400">Eccentricity</span>
                        <input
                          type="range"
                          min={0}
                          max={0.85}
                          step={0.01}
                          value={eccentricity}
                          onChange={(e) => onChangeEccentricity(Number(e.target.value))}
                          className="sb-slider w-20"
                        />
                        <span className="font-mono-num w-8 text-cyan-300">
                          {eccentricity.toFixed(2)}
                        </span>
                      </label>
                      <label className="flex items-center gap-2">
                        <span className="text-slate-400">Tilt</span>
                        <input
                          type="range"
                          min={-45}
                          max={45}
                          step={1}
                          value={inclinationDeg}
                          onChange={(e) => onChangeInclinationDeg(Number(e.target.value))}
                          className="sb-slider w-20"
                        />
                        <span className="font-mono-num w-8 text-cyan-300">{inclinationDeg}°</span>
                      </label>
                    </div>
                  )}

                  {placementMode === 'cannon' && (
                    <label className="flex items-center gap-2 text-[11px] text-slate-300">
                      <span className="text-slate-400">Launch Speed</span>
                      <input
                        type="range"
                        min={5}
                        max={250}
                        step={5}
                        value={cannonSpeedKms}
                        onChange={(e) => onChangeCannonSpeedKms(Number(e.target.value))}
                        className="sb-slider w-28"
                      />
                      <span className="font-mono-num text-rose-300">{cannonSpeedKms} km/s</span>
                    </label>
                  )}

                  {placementMode === 'slingshot' && (
                    <span className="text-[11px] text-cyan-300">
                      Click &amp; drag on the orbital plane to aim velocity &amp; preview trajectory
                    </span>
                  )}

                  <div className="flex items-center gap-1.5">
                    {(['All', 'Star', 'Planet', 'Minor'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCatFilter(cat)}
                        className={`rounded px-2 py-0.5 text-[11px] transition-colors cursor-pointer ${
                          catFilter === cat
                            ? 'bg-slate-700 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={onSpawnBelt}
                      className="ml-1 inline-flex items-center gap-1 rounded border border-slate-700/70 bg-slate-800/80 px-2 py-0.5 text-[11px] text-amber-300 hover:bg-slate-700 cursor-pointer"
                      title="Spawn an asteroid belt of 20 bodies orbiting the focused star or planet"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>+ Belt</span>
                    </button>
                  </div>
                </div>

                {/* Body Template Buttons */}
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {filteredTemplates.map((tpl) => {
                    const active = armedTemplate === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => onArmTemplate(active ? null : tpl.id)}
                        className={`flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-cyan-400 bg-cyan-500/15 text-white'
                            : 'border-slate-800 bg-slate-900/80 text-slate-200 hover:border-slate-600 hover:bg-slate-800/80'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="truncate text-[11px] font-semibold">{tpl.label}</span>
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: tpl.accent }}
                          />
                        </div>
                        <span className="truncate text-[10px] text-slate-400">{tpl.summary}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === 'physics' && (
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-400">Collision Model</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ['realistic', 'Realistic'],
                        ['merger', 'Merger'],
                        ['bounce', 'Bounce'],
                      ] as [CollisionModel, string][]
                    ).map(([m, lbl]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onChangeSimConfig({ collisionModel: m })}
                        className={`rounded-md border py-1.5 text-[11px] font-medium cursor-pointer ${
                          simConfig.collisionModel === m
                            ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] font-medium text-slate-400 pt-1">Integrator</div>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        ['yoshida4', 'Yoshida 4th-Order'],
                        ['leapfrog', 'Leapfrog 2nd'],
                      ] as [IntegratorType, string][]
                    ).map(([intg, lbl]) => (
                      <button
                        key={intg}
                        type="button"
                        onClick={() => onChangeSimConfig({ integrator: intg })}
                        className={`rounded-md border py-1.5 text-[11px] font-medium cursor-pointer ${
                          simConfig.integrator === intg
                            ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-slate-400">Physical Phenomena</div>
                  <label className="flex items-center justify-between text-[11px] text-slate-200 cursor-pointer">
                    <span>Tidal Shredding (Roche Limit)</span>
                    <input
                      type="checkbox"
                      checked={simConfig.enableRoche}
                      onChange={(e) => onChangeSimConfig({ enableRoche: e.target.checked })}
                      className="accent-cyan-400"
                    />
                  </label>
                  <label className="flex items-center justify-between text-[11px] text-slate-200 cursor-pointer">
                    <span>N-Body Impact Fragmentation</span>
                    <input
                      type="checkbox"
                      checked={simConfig.enableFragmentation}
                      onChange={(e) => onChangeSimConfig({ enableFragmentation: e.target.checked })}
                      className="accent-cyan-400"
                    />
                  </label>
                  <label className="flex items-center justify-between text-[11px] text-slate-200 cursor-pointer">
                    <span>Stefan-Boltzmann Cooling</span>
                    <input
                      type="checkbox"
                      checked={simConfig.enableCooling}
                      onChange={(e) => onChangeSimConfig({ enableCooling: e.target.checked })}
                      className="accent-cyan-400"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-slate-400">Precision &amp; Debris Cap</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['HIGH', 'MEDIUM', 'LOW'] as PhysicsQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onChangePhysicsQuality(q)}
                        className={`rounded-md border py-1 text-[11px] font-medium cursor-pointer ${
                          physicsQuality === q
                            ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                    <span>Debris Detail</span>
                    <input
                      type="range"
                      min={0.5}
                      max={1.6}
                      step={0.1}
                      value={simConfig.debrisDetail}
                      onChange={(e) => onChangeSimConfig({ debrisDetail: Number(e.target.value) })}
                      className="sb-slider w-24"
                    />
                    <span className="font-mono-num text-cyan-300">{simConfig.debrisDetail.toFixed(1)}×</span>
                  </label>
                  <label className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                    <span>Max N-Bodies</span>
                    <input
                      type="range"
                      min={40}
                      max={260}
                      step={10}
                      value={simConfig.maxBodies}
                      onChange={(e) => onChangeSimConfig({ maxBodies: Number(e.target.value) })}
                      className="sb-slider w-24"
                    />
                    <span className="font-mono-num text-cyan-300">{simConfig.maxBodies}</span>
                  </label>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
                    <span>Particle Swarm Cap</span>
                    <span className="font-mono-num text-amber-300">
                      {simConfig.maxParticles.toLocaleString()} ({simConfig.particlesPerCrash}/hit)
                    </span>
                  </div>
                </div>
              </div>
            )}

            {tab === 'log' && (
              <div className="sb-scroll max-h-32 overflow-y-auto text-xs">
                {collisionLog.length === 0 ? (
                  <p className="py-4 text-center text-slate-400">
                    No collisions recorded yet. Use &ldquo;Impact Cannon&rdquo;, &ldquo;Slingshot Aim&rdquo;, or right-click a planet to launch an impactor.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800/70">
                    {collisionLog.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-100">
                            {ev.primaryName} × {ev.secondaryName}
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-amber-300 capitalize">
                            {ev.regime.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 font-mono-num text-slate-400">
                          <span>{formatNum(ev.relSpeed / 1000, 1)} km/s</span>
                          <span>{formatSci(ev.kineticEnergy, 2)} J</span>
                          {ev.debrisSpawned > 0 && (
                            <span className="text-orange-300">+{ev.debrisSpawned} frags</span>
                          )}
                          {ev.particlesSpawned > 0 && (
                            <span className="text-amber-300">+{ev.particlesSpawned} pts</span>
                          )}
                          <span>@{formatDuration(ev.time)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'visuals' && (
              <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">Quality &amp; Particles</span>
                  {(['ULTRA', 'HIGH', 'MEDIUM', 'LOW'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onChangeGraphicsQuality(q)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                        graphicsQuality === q
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { label: 'Orbit Trails', active: showTrails, fn: onToggleTrails },
                    { label: 'Velocity Vectors', active: showVectors, fn: onToggleVectors },
                    { label: 'Ecliptic Grid', active: showGrid, fn: onToggleGrid },
                    { label: 'Habitable Zone', active: showHabitableZone, fn: onToggleHabitableZone },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.fn}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                        item.active
                          ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onExportJson}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={onImportJson}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Import JSON</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

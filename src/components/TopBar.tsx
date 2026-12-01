import { RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { formatClock } from '../sim/constants';
import { SCENARIOS, type ScenarioId } from '../sim/presets';

interface TopBarProps {
  scenarioId: ScenarioId;
  onSelectScenario: (id: ScenarioId) => void;
  onResetScenario: () => void;
  simTime: number;
  bodyCount: number;
  particleCount: number;
  cpuLimited: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  bodiesQuickList: { id: number; name: string; kind: string }[];
  focusId: number | null;
  selectedId: number | null;
  onFocusBody: (id: number) => void;
  onSelectAndFocusBody: (id: number) => void;
}

export function TopBar({
  scenarioId,
  onSelectScenario,
  onResetScenario,
  simTime,
  bodyCount,
  particleCount,
  cpuLimited,
  soundEnabled,
  onToggleSound,
  bodiesQuickList,
  focusId,
  selectedId,
  onFocusBody,
  onSelectAndFocusBody,
}: TopBarProps) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col gap-2 p-3">
      <header className="pointer-events-auto flex items-center justify-between gap-4 rounded-xl border border-slate-700/40 bg-[#090d16]/90 px-4 py-2 shadow-lg">
        <div className="flex items-center gap-4">
          <h1 className="font-display text-base font-bold tracking-wide text-slate-100 whitespace-nowrap shrink-0">
            SpaceBox
          </h1>

          <div className="h-4 w-px bg-slate-700/60 hidden sm:block" />

          <div className="flex items-center gap-2">
            <label htmlFor="scenario-select" className="text-xs text-slate-400 hidden md:inline whitespace-nowrap">
              System
            </label>
            <select
              id="scenario-select"
              value={scenarioId}
              onChange={(e) => onSelectScenario(e.target.value as ScenarioId)}
              className="rounded-lg border border-slate-700/60 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {SCENARIOS.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onResetScenario}
              title="Reset current system"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/60 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700/80 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <div className="hidden sm:flex items-center gap-2 text-slate-400 font-mono-num">
            <span>{bodyCount} bodies</span>
            <span aria-hidden="true">·</span>
            <span>{particleCount.toLocaleString()} particles</span>
            <span aria-hidden="true">·</span>
            <span className={cpuLimited ? 'text-amber-400' : 'text-cyan-300'}>
              {formatClock(simTime)}
              {cpuLimited ? ' (step-capped)' : ''}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleSound}
            title={soundEnabled ? 'Mute collision audio' : 'Enable collision audio'}
            className="inline-flex items-center justify-center rounded-lg border border-slate-700/60 bg-slate-800/70 p-1.5 text-slate-300 transition-colors hover:bg-slate-700/80 hover:text-white cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4 text-cyan-300" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {bodiesQuickList.length > 0 && (
        <nav
          aria-label="System bodies"
          className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto self-start rounded-lg border border-slate-800/80 bg-[#090d16]/85 px-2 py-1"
        >
          {bodiesQuickList.map((b) => {
            const isFocus = b.id === focusId;
            const isSel = b.id === selectedId;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onFocusBody(b.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onSelectAndFocusBody(b.id);
                }}
                title="Click to focus camera · Right-click to inspect"
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSel
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : isFocus
                    ? 'bg-slate-700/80 text-white'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
                }`}
              >
                {b.name}
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}

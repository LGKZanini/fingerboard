import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_LINEAR_RAMP,
  DEFAULT_PEAK_PULL,
  DEFAULT_REPEATERS,
  evaluateProfile,
  getProfileDurationSec,
  type LinearRampConfig,
  type PeakPullConfig,
  type ProfileConfig,
  type ProfileSample,
  type ProfileType,
  type RepeatersConfig,
} from '../lib/profiles';

interface AutoProfilesPanelProps {
  onRawKgChange: (kg: number) => void;
}

const PRESET_TABS: { id: ProfileType; label: string }[] = [
  { id: 'peak-pull', label: 'Peak Pull' },
  { id: 'linear-ramp', label: 'Linear Ramp' },
  { id: 'repeaters', label: 'Repeaters 7s/3s' },
];

export function AutoProfilesPanel({ onRawKgChange }: AutoProfilesPanelProps) {
  const [selectedType, setSelectedType] = useState<ProfileType>('peak-pull');
  const [peakConfig, setPeakConfig] = useState<PeakPullConfig>(DEFAULT_PEAK_PULL);
  const [rampConfig, setRampConfig] = useState<LinearRampConfig>(DEFAULT_LINEAR_RAMP);
  const [repeatersConfig, setRepeatersConfig] =
    useState<RepeatersConfig>(DEFAULT_REPEATERS);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [sample, setSample] = useState<ProfileSample>({
    kg: 0,
    progress: 0,
    phase: 'Ready',
    completed: false,
  });

  const rafRef = useRef<number | null>(null);
  const startTsRef = useRef<number>(0);

  const activeConfig: ProfileConfig =
    selectedType === 'peak-pull'
      ? peakConfig
      : selectedType === 'linear-ramp'
        ? rampConfig
        : repeatersConfig;

  const stopPlayback = useCallback(
    (resetLoad = true) => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setIsPlaying(false);
      if (resetLoad) {
        onRawKgChange(0);
        setSample({ kg: 0, progress: 0, phase: 'Stopped', completed: false });
      }
    },
    [onRawKgChange],
  );

  const startPlayback = () => {
    stopPlayback(false);
    startTsRef.current = performance.now();
    setIsPlaying(true);

    const configSnapshot = activeConfig;
    const tick = (now: number) => {
      const elapsedSec = (now - startTsRef.current) / 1000;
      const nextSample = evaluateProfile(configSnapshot, elapsedSec);
      onRawKgChange(nextSample.kg);
      setSample(nextSample);

      if (nextSample.completed) {
        rafRef.current = null;
        setIsPlaying(false);
        return;
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handleSelectType = (type: ProfileType) => {
    if (isPlaying) {
      stopPlayback(true);
    }
    setSelectedType(type);
    setSample({ kg: 0, progress: 0, phase: 'Ready', completed: false });
  };

  const totalDurationSec = getProfileDurationSec(activeConfig);
  const progressPct = Math.round(sample.progress * 100);

  const inputClass =
    'mt-1 w-full rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--ink-chalk)] disabled:opacity-50';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--ink-chalk)]">
            Automated Load Profiles
          </h3>
          <p className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
            Deterministic force curves ({totalDurationSec.toFixed(1)}s total)
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isPlaying ? (
            <button
              type="button"
              onClick={() => stopPlayback(true)}
              className="cursor-pointer rounded border border-rose-500/45 bg-rose-500/12 px-4 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
            >
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={startPlayback}
              className="cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/12 px-4 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
            >
              Play Profile
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {PRESET_TABS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => handleSelectType(preset.id)}
            className={`cursor-pointer rounded border px-3 py-2 text-xs font-semibold transition ${
              selectedType === preset.id
                ? 'border-[var(--signal-cyan)] bg-cyan-500/15 text-[var(--signal-cyan)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-control)] text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 border-y border-[var(--border-hairline)] py-4 sm:grid-cols-3">
        {selectedType === 'peak-pull' && (
          <>
            <label className="text-xs text-[var(--ink-secondary)]">
              Peak (kg)
              <input
                type="number"
                min={1}
                max={150}
                step={1}
                disabled={isPlaying}
                value={peakConfig.peakKg}
                onChange={(e) =>
                  setPeakConfig((prev) => ({
                    ...prev,
                    peakKg: Math.max(1, Number(e.target.value) || 0),
                  }))
                }
                className={inputClass}
              />
            </label>
            <label className="text-xs text-[var(--ink-secondary)]">
              Rise (s)
              <input
                type="number"
                min={0.1}
                max={10}
                step={0.1}
                disabled={isPlaying}
                value={peakConfig.riseDurationSec}
                onChange={(e) =>
                  setPeakConfig((prev) => ({
                    ...prev,
                    riseDurationSec: Math.max(0.1, Number(e.target.value) || 0.1),
                  }))
                }
                className={inputClass}
              />
            </label>
            <label className="text-xs text-[var(--ink-secondary)]">
              Hold (s)
              <input
                type="number"
                min={0}
                max={15}
                step={0.5}
                disabled={isPlaying}
                value={peakConfig.holdDurationSec}
                onChange={(e) =>
                  setPeakConfig((prev) => ({
                    ...prev,
                    holdDurationSec: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className={inputClass}
              />
            </label>
          </>
        )}

        {selectedType === 'linear-ramp' && (
          <>
            <label className="text-xs text-[var(--ink-secondary)]">
              Target (kg)
              <input
                type="number"
                min={1}
                max={150}
                step={1}
                disabled={isPlaying}
                value={rampConfig.targetKg}
                onChange={(e) =>
                  setRampConfig((prev) => ({
                    ...prev,
                    targetKg: Math.max(1, Number(e.target.value) || 0),
                  }))
                }
                className={inputClass}
              />
            </label>
            <label className="text-xs text-[var(--ink-secondary)]">
              Duration (s)
              <input
                type="number"
                min={1}
                max={60}
                step={1}
                disabled={isPlaying}
                value={rampConfig.durationSec}
                onChange={(e) =>
                  setRampConfig((prev) => ({
                    ...prev,
                    durationSec: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
                className={inputClass}
              />
            </label>
          </>
        )}

        {selectedType === 'repeaters' && (
          <>
            <label className="text-xs text-[var(--ink-secondary)]">
              Target (kg)
              <input
                type="number"
                min={1}
                max={150}
                step={1}
                disabled={isPlaying}
                value={repeatersConfig.targetKg}
                onChange={(e) =>
                  setRepeatersConfig((prev) => ({
                    ...prev,
                    targetKg: Math.max(1, Number(e.target.value) || 0),
                  }))
                }
                className={inputClass}
              />
            </label>
            <label className="text-xs text-[var(--ink-secondary)]">
              Pull / Rest (s)
              <div className="mt-1 flex gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={30}
                  disabled={isPlaying}
                  aria-label="Pull duration seconds"
                  value={repeatersConfig.pullSec}
                  onChange={(e) =>
                    setRepeatersConfig((prev) => ({
                      ...prev,
                      pullSec: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="w-1/2 rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-2 py-1.5 font-mono text-xs tabular-nums text-[var(--ink-chalk)] disabled:opacity-50"
                />
                <input
                  type="number"
                  min={0}
                  max={30}
                  disabled={isPlaying}
                  aria-label="Rest duration seconds"
                  value={repeatersConfig.restSec}
                  onChange={(e) =>
                    setRepeatersConfig((prev) => ({
                      ...prev,
                      restSec: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-1/2 rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-2 py-1.5 font-mono text-xs tabular-nums text-[var(--ink-chalk)] disabled:opacity-50"
                />
              </div>
            </label>
            <label className="text-xs text-[var(--ink-secondary)]">
              Reps / Fatigue %
              <div className="mt-1 flex gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={20}
                  disabled={isPlaying}
                  aria-label="Number of reps"
                  value={repeatersConfig.reps}
                  onChange={(e) =>
                    setRepeatersConfig((prev) => ({
                      ...prev,
                      reps: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="w-1/2 rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-2 py-1.5 font-mono text-xs tabular-nums text-[var(--ink-chalk)] disabled:opacity-50"
                />
                <input
                  type="number"
                  min={0}
                  max={25}
                  step={1}
                  disabled={isPlaying}
                  aria-label="Fatigue percent per rep"
                  value={repeatersConfig.fatiguePercentPerRep}
                  onChange={(e) =>
                    setRepeatersConfig((prev) => ({
                      ...prev,
                      fatiguePercentPerRep: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-1/2 rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-2 py-1.5 font-mono text-xs tabular-nums text-[var(--ink-chalk)] disabled:opacity-50"
                />
              </div>
            </label>
          </>
        )}
      </div>

      <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] p-3.5">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-instrument)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--signal-cyan)]">
              {sample.phase}
            </span>
            {sample.rep !== undefined && sample.totalReps !== undefined && (
              <span className="font-mono tabular-nums text-[var(--ink-secondary)]">
                Rep {sample.rep}/{sample.totalReps}
              </span>
            )}
          </div>
          <span className="font-mono tabular-nums text-[var(--ink-chalk)]">
            {sample.kg.toFixed(1)} kg · {progressPct}%
          </span>
        </div>

        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-sm bg-[var(--bg-control)]">
          <div
            className="h-full bg-[var(--dsp-emerald)] transition-[width] duration-75"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}

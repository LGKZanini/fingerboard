import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

interface MousePullPadProps {
  rawKg: number;
  onRawKgChange: (kg: number) => void;
}

const SCALE_OPTIONS = [40, 80, 120] as const;
const CHART_WINDOW_MS = 10_000;
const CHART_SAMPLE_MS = 50;
const DECAY_RATE_PER_SEC = 8;

interface ForceSample {
  t: number;
  kg: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function MousePullPad({ rawKg, onRawKgChange }: MousePullPadProps) {
  const [maxScaleKg, setMaxScaleKg] = useState<number>(80);
  const [isPulling, setIsPulling] = useState<boolean>(false);
  const [samples, setSamples] = useState<ForceSample[]>([]);

  const padRef = useRef<HTMLDivElement | null>(null);
  const rawKgRef = useRef<number>(rawKg);
  const decayRafRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    rawKgRef.current = rawKg;
  }, [rawKg]);

  const stopDecay = useCallback(() => {
    if (decayRafRef.current !== null) {
      window.cancelAnimationFrame(decayRafRef.current);
      decayRafRef.current = null;
    }
  }, []);

  const startDecay = useCallback(() => {
    stopDecay();
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.max(0, (now - lastTime) / 1000);
      lastTime = now;

      const current = rawKgRef.current;
      if (current <= 0.05) {
        rawKgRef.current = 0;
        onRawKgChange(0);
        decayRafRef.current = null;
        return;
      }

      const next = Number((current * Math.exp(-dt * DECAY_RATE_PER_SEC)).toFixed(2));
      if (next <= 0.05) {
        rawKgRef.current = 0;
        onRawKgChange(0);
        decayRafRef.current = null;
        return;
      }

      rawKgRef.current = next;
      onRawKgChange(next);
      decayRafRef.current = window.requestAnimationFrame(tick);
    };

    decayRafRef.current = window.requestAnimationFrame(tick);
  }, [onRawKgChange, stopDecay]);

  // Clean up animation frame on unmount
  useEffect(() => {
    return () => {
      stopDecay();
    };
  }, [stopDecay]);

  // Sample last ~10 seconds for the live mini-chart
  useEffect(() => {
    const now = performance.now();
    setSamples([{ t: now, kg: rawKgRef.current }]);

    const timer = window.setInterval(() => {
      const ts = performance.now();
      const cutoff = ts - CHART_WINDOW_MS;
      setSamples((prev) => {
        const filtered = prev.filter((pt) => pt.t >= cutoff);
        return [...filtered, { t: ts, kg: rawKgRef.current }];
      });
    }, CHART_SAMPLE_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const computeKgFromPointer = useCallback(
    (clientY: number): number => {
      const el = padRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0) return 0;
      const ratio = clamp((rect.bottom - clientY) / rect.height, 0, 1);
      return Number((ratio * maxScaleKg).toFixed(2));
    },
    [maxScaleKg],
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    stopDecay();
    activePointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPulling(true);

    const nextKg = computeKgFromPointer(e.clientY);
    rawKgRef.current = nextKg;
    onRawKgChange(nextKg);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isPulling || activePointerIdRef.current !== e.pointerId) return;
    const nextKg = computeKgFromPointer(e.clientY);
    rawKgRef.current = nextKg;
    onRawKgChange(nextKg);
  };

  const handlePointerRelease = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsPulling(false);
    startDecay();
  };

  const fillPercent = clamp((rawKg / maxScaleKg) * 100, 0, 100);
  const chartCeiling = Math.max(
    maxScaleKg,
    ...samples.map((sample) => sample.kg),
  );

  const nowTs = samples.length > 0 ? samples[samples.length - 1].t : performance.now();
  const windowStart = nowTs - CHART_WINDOW_MS;
  const svgWidth = 360;
  const svgHeight = 96;

  const polylinePoints =
    samples.length >= 2
      ? samples
          .map((pt) => {
            const x = clamp(((pt.t - windowStart) / CHART_WINDOW_MS) * svgWidth, 0, svgWidth);
            const y = clamp(
              svgHeight - (pt.kg / chartCeiling) * (svgHeight - 8) - 4,
              4,
              svgHeight - 4,
            );
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : `0,${svgHeight - 4} ${svgWidth},${svgHeight - 4}`;

  const areaPoints = `0,${svgHeight - 4} ${polylinePoints} ${svgWidth},${svgHeight - 4}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-200">
            Interactive Mouse Pull Pad
          </h3>
          <p className="text-xs text-slate-400">
            Click &amp; drag vertically to pull; release for smooth decay to 0 kg.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-400">Max Scale:</span>
          {SCALE_OPTIONS.map((scale) => (
            <button
              key={scale}
              type="button"
              onClick={() => setMaxScaleKg(scale)}
              className={`rounded-md border px-2 py-1 text-xs font-mono transition cursor-pointer ${
                maxScaleKg === scale
                  ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {scale} kg
            </button>
          ))}
        </div>
      </div>

      <div
        ref={padRef}
        role="slider"
        tabIndex={0}
        aria-label="Mouse pull force pad"
        aria-valuemin={0}
        aria-valuemax={maxScaleKg}
        aria-valuenow={Number(rawKg.toFixed(1))}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerRelease}
        onPointerCancel={handlePointerRelease}
        className={`relative h-52 w-full select-none overflow-hidden rounded-xl border touch-none transition ${
          isPulling
            ? 'border-cyan-400/70 bg-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.12)] cursor-grabbing'
            : 'border-slate-700/80 bg-slate-950/90 hover:border-slate-600 cursor-grab'
        }`}
      >
        {/* Vertical fill */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-cyan-500/35 via-cyan-400/20 to-emerald-400/25 transition-[height] duration-75"
          style={{ height: `${fillPercent}%` }}
        />

        {/* Horizontal guide lines */}
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 text-[10px] font-mono text-slate-500">
          <div className="flex justify-between border-b border-dashed border-slate-800/80 pb-1">
            <span>{maxScaleKg} kg</span>
            <span>100%</span>
          </div>
          <div className="flex justify-between border-b border-dashed border-slate-800/80 pb-1">
            <span>{(maxScaleKg / 2).toFixed(0)} kg</span>
            <span>50%</span>
          </div>
          <div className="flex justify-between">
            <span>0 kg</span>
            <span>0%</span>
          </div>
        </div>

        {/* Center live readout overlay */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-3xl font-bold tabular-nums text-slate-100 drop-shadow">
            {rawKg.toFixed(1)} kg
          </span>
          <span className="mt-1 text-xs font-medium text-slate-400">
            {isPulling ? 'Pulling — drag up/down' : 'Press & hold anywhere to pull'}
          </span>
        </div>
      </div>

      {/* Live 10-second mini-chart */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span>Force Curve (last 10s)</span>
          <span>Ceiling: {chartCeiling.toFixed(0)} kg</span>
        </div>
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="h-24 w-full overflow-visible"
          preserveAspectRatio="none"
          aria-label="10-second force curve mini-chart"
        >
          <line
            x1={0}
            y1={svgHeight / 2}
            x2={svgWidth}
            y2={svgHeight / 2}
            stroke="rgba(148, 163, 184, 0.15)"
            strokeDasharray="4 4"
          />
          <polygon points={areaPoints} fill="rgba(34, 211, 238, 0.12)" />
          <polyline
            fill="none"
            stroke="#22d3ee"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={polylinePoints}
          />
        </svg>
      </div>
    </div>
  );
}

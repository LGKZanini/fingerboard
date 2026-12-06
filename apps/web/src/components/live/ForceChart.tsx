import { useEffect, useRef } from 'react';
import type { ForceSamplePoint } from './pullAccumulator.js';

export type ChartWindowSeconds = 10 | 30 | 60;

interface ForceChartProps {
  samplesRef: React.RefObject<ForceSamplePoint[]>;
  targetKg: number;
  windowSeconds: ChartWindowSeconds;
  showRaw: boolean;
  isStreaming: boolean;
}

const PADDING = { top: 20, right: 16, bottom: 28, left: 46 };

export function ForceChart({
  samplesRef,
  targetKg,
  windowSeconds,
  showRaw,
  isStreaming,
}: ForceChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 720, height: 300 });

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(240, Math.floor(rect.width));
      const height = Math.max(220, Math.floor(rect.height));
      sizeRef.current = { width, height };
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    updateSize();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateSize);
      observer.observe(container);
    }

    let rafId = 0;

    const renderFrame = () => {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const dpr = window.devicePixelRatio || 1;
        const { width, height } = sizeRef.current;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const plotWidth = Math.max(10, width - PADDING.left - PADDING.right);
        const plotHeight = Math.max(10, height - PADDING.top - PADDING.bottom);

        // Clear background
        ctx.fillStyle = '#020617';
        ctx.fillRect(0, 0, width, height);

        const nowMs = Date.now();
        const windowMs = windowSeconds * 1000;
        const minTimeMs = nowMs - windowMs;
        const allSamples = samplesRef.current ?? [];
        const visible = allSamples.filter((s) => s.timeMs >= minTimeMs);

        let maxKg = Math.max(20, targetKg * 1.15);
        for (const s of visible) {
          if (s.filteredKg > maxKg) maxKg = s.filteredKg * 1.1;
          if (showRaw && s.rawKg > maxKg) maxKg = s.rawKg * 1.1;
        }
        maxKg = Math.ceil(maxKg / 5) * 5;

        const xForTime = (t: number) =>
          PADDING.left + ((t - minTimeMs) / windowMs) * plotWidth;
        const yForKg = (kg: number) =>
          PADDING.top + plotHeight - (Math.max(0, kg) / maxKg) * plotHeight;

        // Horizontal grid & Y labels
        const ySteps = 4;
        ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let i = 0; i <= ySteps; i++) {
          const kgVal = (maxKg / ySteps) * i;
          const y = yForKg(kgVal);
          ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(PADDING.left, y);
          ctx.lineTo(PADDING.left + plotWidth, y);
          ctx.stroke();

          ctx.fillStyle = '#64748b';
          ctx.fillText(`${kgVal.toFixed(0)}`, PADDING.left - 8, y);
        }

        // X-axis time ticks
        const xTicks = 5;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (let i = 0; i <= xTicks; i++) {
          const ratio = i / xTicks;
          const x = PADDING.left + ratio * plotWidth;
          const secAgo = Math.round((1 - ratio) * windowSeconds);
          ctx.fillStyle = '#64748b';
          ctx.fillText(secAgo === 0 ? '0s' : `-${secAgo}s`, x, PADDING.top + plotHeight + 8);
        }

        // Target line (Meta kg)
        if (targetKg > 0 && targetKg <= maxKg) {
          const targetY = yForKg(targetKg);
          ctx.save();
          ctx.setLineDash([6, 4]);
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(PADDING.left, targetY);
          ctx.lineTo(PADDING.left + plotWidth, targetY);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = '#fbbf24';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(`Meta ${targetKg.toFixed(1)} kg`, PADDING.left + 6, targetY - 4);
        }

        // Raw curve overlay
        if (showRaw && visible.length > 1) {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          visible.forEach((point, idx) => {
            const x = xForTime(point.timeMs);
            const y = yForKg(point.rawKg);
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.stroke();
        }

        // Filtered curve + gradient fill + peak marker
        if (visible.length > 1) {
          let peakPoint = visible[0];
          for (const p of visible) {
            if (p.filteredKg > peakPoint.filteredKg) {
              peakPoint = p;
            }
          }

          ctx.beginPath();
          visible.forEach((point, idx) => {
            const x = xForTime(point.timeMs);
            const y = yForKg(point.filteredKg);
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.25;
          ctx.stroke();

          // Area fill under curve
          const lastX = xForTime(visible[visible.length - 1].timeMs);
          const firstX = xForTime(visible[0].timeMs);
          const baseY = yForKg(0);
          ctx.lineTo(lastX, baseY);
          ctx.lineTo(firstX, baseY);
          ctx.closePath();
          const grad = ctx.createLinearGradient(0, PADDING.top, 0, baseY);
          grad.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
          grad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
          ctx.fillStyle = grad;
          ctx.fill();

          // Peak marker
          if (peakPoint.filteredKg > 0.5) {
            const px = xForTime(peakPoint.timeMs);
            const py = yForKg(peakPoint.filteredKg);
            ctx.fillStyle = '#34d399';
            ctx.beginPath();
            ctx.arc(px, py, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#020617';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            const label = `Pico ${peakPoint.filteredKg.toFixed(1)} kg`;
            ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
            const labelW = ctx.measureText(label).width + 12;
            const labelX = Math.min(
              Math.max(PADDING.left + 4, px - labelW / 2),
              PADDING.left + plotWidth - labelW - 4,
            );
            const labelY = Math.max(PADDING.top + 2, py - 24);

            ctx.fillStyle = 'rgba(6, 78, 59, 0.9)';
            ctx.beginPath();
            ctx.roundRect(labelX, labelY, labelW, 18, 4);
            ctx.fill();

            ctx.fillStyle = '#a7f3d0';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, labelX + labelW / 2, labelY + 9);
          }
        } else {
          ctx.fillStyle = '#475569';
          ctx.font = '12px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            isStreaming
              ? 'Aguardando amostras de força...'
              : 'Conecte ao Signal Service e clique em Start (0x65) para iniciar o gráfico em 60 fps.',
            PADDING.left + plotWidth / 2,
            PADDING.top + plotHeight / 2,
          );
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [samplesRef, targetKg, windowSeconds, showRaw, isStreaming]);

  return (
    <div
      ref={containerRef}
      className="relative h-72 w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}

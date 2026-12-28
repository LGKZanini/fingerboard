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

const PADDING = { top: 18, right: 16, bottom: 26, left: 42 };

export function ForceChart({
  samplesRef,
  targetKg,
  windowSeconds,
  showRaw,
  isStreaming,
}: ForceChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 720, height: 240 });

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(240, Math.floor(rect.width));
      const height = Math.max(180, Math.floor(rect.height));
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

        ctx.fillStyle = '#e8e5dd';
        ctx.fillRect(0, 0, width, height);

        const nowMs = Date.now();
        const windowMs = windowSeconds * 1000;
        const minTimeMs = nowMs - windowMs;
        const allSamples = samplesRef.current ?? [];
        const visible = allSamples.filter((s) => s.timeMs >= minTimeMs);

        let maxKg = Math.max(20, targetKg * 1.25);
        for (const s of visible) {
          if (s.filteredKg > maxKg) maxKg = s.filteredKg * 1.12;
          if (showRaw && s.rawKg > maxKg) maxKg = s.rawKg * 1.12;
        }
        maxKg = Math.ceil(maxKg / 20) * 20;

        const xForTime = (t: number) =>
          PADDING.left + ((t - minTimeMs) / windowMs) * plotWidth;
        const yForKg = (kg: number) =>
          PADDING.top + plotHeight - (Math.max(0, kg) / maxKg) * plotHeight;

        if (targetKg > 0 && targetKg <= maxKg) {
          const targetY = yForKg(targetKg);
          ctx.fillStyle = 'rgba(229, 169, 26, 0.14)';
          ctx.fillRect(PADDING.left, PADDING.top, plotWidth, Math.max(0, targetY - PADDING.top));
        }

        const ySteps = 4;
        ctx.font = '600 11px "Barlow", system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let i = 0; i <= ySteps; i++) {
          const kgVal = (maxKg / ySteps) * i;
          const y = yForKg(kgVal);
          ctx.strokeStyle = i === 0 ? '#beb9ae' : '#dad7ce';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(PADDING.left, y);
          ctx.lineTo(PADDING.left + plotWidth, y);
          ctx.stroke();

          ctx.fillStyle = '#5d6576';
          ctx.fillText(`${kgVal.toFixed(0)}`, PADDING.left - 8, y);
        }

        const xTicks = 5;
        ctx.textBaseline = 'top';
        for (let i = 0; i <= xTicks; i++) {
          const ratio = i / xTicks;
          const x = PADDING.left + ratio * plotWidth;
          const secAgo = Math.round((1 - ratio) * windowSeconds);
          ctx.textAlign = i === 0 ? 'left' : i === xTicks ? 'right' : 'center';
          ctx.fillStyle = '#5d6576';
          ctx.fillText(secAgo === 0 ? 'agora' : `-${secAgo}s`, x, PADDING.top + plotHeight + 7);
        }

        if (targetKg > 0 && targetKg <= maxKg) {
          const targetY = yForKg(targetKg);
          ctx.save();
          ctx.setLineDash([6, 4]);
          ctx.strokeStyle = '#8c5a00';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(PADDING.left, targetY);
          ctx.lineTo(PADDING.left + plotWidth, targetY);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = '#8c5a00';
          ctx.font = '700 11px "Barlow", system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(`META ${targetKg.toFixed(1)} KG`, PADDING.left + 8, targetY - 5);
        }

        if (showRaw && visible.length > 1) {
          ctx.strokeStyle = 'rgba(73, 80, 95, 0.38)';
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
          ctx.strokeStyle = '#c93b1b';
          ctx.lineWidth = 2.5;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.stroke();

          const lastX = xForTime(visible[visible.length - 1].timeMs);
          const firstX = xForTime(visible[0].timeMs);
          const baseY = yForKg(0);
          ctx.lineTo(lastX, baseY);
          ctx.lineTo(firstX, baseY);
          ctx.closePath();
          const grad = ctx.createLinearGradient(0, PADDING.top, 0, baseY);
          grad.addColorStop(0, 'rgba(201, 59, 27, 0.20)');
          grad.addColorStop(1, 'rgba(201, 59, 27, 0.0)');
          ctx.fillStyle = grad;
          ctx.fill();

          if (peakPoint.filteredKg > 0.5) {
            const px = xForTime(peakPoint.timeMs);
            const py = yForKg(peakPoint.filteredKg);
            const hitTarget = targetKg > 0 && peakPoint.filteredKg >= targetKg;

            ctx.fillStyle = hitTarget ? '#e5a91a' : '#14171d';
            ctx.beginPath();
            ctx.arc(px, py, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.75;
            ctx.stroke();

            const label = `PICO ${peakPoint.filteredKg.toFixed(1)} KG`;
            ctx.font = '700 11px "Barlow", system-ui, sans-serif';
            const labelW = ctx.measureText(label).width + 14;
            const labelX = Math.min(
              Math.max(PADDING.left + 4, px - labelW / 2),
              PADDING.left + plotWidth - labelW - 4,
            );
            const labelY = Math.max(PADDING.top + 4, py - 26);

            ctx.fillStyle = hitTarget ? '#e5a91a' : '#14171d';
            ctx.beginPath();
            ctx.roundRect(labelX, labelY, labelW, 20, 2);
            ctx.fill();

            ctx.fillStyle = hitTarget ? '#14171d' : '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, labelX + labelW / 2, labelY + 10);
          }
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

  const hasSamples = (samplesRef.current?.length ?? 0) > 1;

  return (
    <div
      ref={containerRef}
      className="relative h-48 w-full overflow-hidden rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-recessed)] sm:h-64"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      {!hasSamples && !isStreaming && (
        <div className="pointer-events-none absolute inset-x-4 bottom-8 flex justify-center">
          <p className="whitespace-nowrap rounded-sm bg-[var(--bg-recessed)]/95 px-2.5 py-0.5 text-center text-[11px] font-medium text-[var(--ink-secondary)] sm:text-xs">
            Conecte a balança para ver a curva ao vivo.
          </p>
        </div>
      )}
    </div>
  );
}

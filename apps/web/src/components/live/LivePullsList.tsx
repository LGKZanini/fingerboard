import type { Grip, HandSide } from '../../db/index.js';
import { getGripVisualMeta, GripIllustration } from '../GripVisual.js';
import { CheckIcon, TrashIcon } from '../Icons.js';
import type { DetectedPull } from './pullAccumulator.js';

interface LivePullsListProps {
  pulls: DetectedPull[];
  grips: Grip[];
  targetKg: number;
  selectedGripId: string;
  selectedHand: HandSide;
  onGripChange: (gripId: string) => void;
  onHandChange: (hand: HandSide) => void;
  onDiscardPull: (pullId: string) => void;
  onClearPulls: () => void;
  onSaveSession: () => Promise<void>;
  saving: boolean;
  saveMessage: string | null;
}

const MIN_VISIBLE_SLOTS = 6;

export function LivePullsList({
  pulls,
  grips,
  targetKg,
  selectedGripId,
  selectedHand,
  onGripChange,
  onHandChange,
  onDiscardPull,
  onClearPulls,
  onSaveSession,
  saving,
  saveMessage,
}: LivePullsListProps) {
  const selectClass =
    'min-h-[44px] rounded-sm border border-[var(--border-strong)] bg-[var(--bg-recessed)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)]';
  const totalSlots = Math.max(MIN_VISIBLE_SLOTS, pulls.length);
  const selectedGrip = grips.find((g) => g.id === selectedGripId);
  const selectedMeta = selectedGrip ? getGripVisualMeta(selectedGrip.category) : null;

  return (
    <section className="space-y-4 border-t border-[var(--border-hairline)] pt-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-3">
          {selectedGrip && (
            <GripIllustration
              grip={selectedGrip}
              hand={selectedHand}
              size="md"
              showHandBadge
            />
          )}
          <div className="min-w-0">
            <h2 className="text-base font-bold tracking-tight text-[var(--ink-primary)]">
              Faixa de Tentativas
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              {selectedGrip && selectedMeta
                ? `${selectedGrip.name}${
                    selectedGrip.edgeMm &&
                    !selectedGrip.name.toLowerCase().includes(`${selectedGrip.edgeMm}mm`) &&
                    !selectedGrip.name.toLowerCase().includes(`${selectedGrip.edgeMm} mm`)
                      ? ` (${selectedGrip.edgeMm} mm)`
                      : ''
                  } · ${selectedMeta.cue}`
                : 'Puxe acima de 3 kg por 0,4s para carimbar cada tentativa na faixa e salvar a sessão.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
            <span>Pega</span>
            <select
              value={selectedGripId}
              onChange={(e) => onGripChange(e.target.value)}
              className={selectClass}
            >
              {grips.map((grip) => (
                <option key={grip.id} value={grip.id}>
                  {grip.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
            <span>Mão</span>
            <select
              value={selectedHand}
              onChange={(e) => onHandChange(e.target.value as HandSide)}
              className={selectClass}
            >
              <option value="both">Ambas</option>
              <option value="left">Esquerda</option>
              <option value="right">Direita</option>
            </select>
          </label>

          <button
            type="button"
            disabled={pulls.length === 0 || saving}
            onClick={onClearPulls}
            className="min-h-[44px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-control-hover)] disabled:cursor-not-allowed disabled:border-[var(--border-hairline)] disabled:bg-[var(--bg-surface)] disabled:text-[var(--ink-muted)]"
          >
            Limpar
          </button>

          <button
            type="button"
            disabled={pulls.length === 0 || saving || !selectedGripId}
            onClick={() => void onSaveSession()}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-sm bg-[var(--accent-vermilion)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-vermilion-hover)] disabled:cursor-not-allowed disabled:border disabled:border-[var(--border-hairline)] disabled:bg-[var(--bg-surface)] disabled:text-[var(--ink-muted)]"
          >
            <CheckIcon width={14} height={14} />
            <span>{saving ? 'Salvando…' : 'Salvar Sessão'}</span>
          </button>
        </div>
      </div>

      {saveMessage && (
        <div
          role="status"
          className="rounded-sm border border-[var(--status-ready)]/45 bg-[var(--status-ready-soft)] px-4 py-2.5 text-xs font-medium text-[var(--ink-primary)]"
        >
          {saveMessage}
        </div>
      )}

      {/* Always-present IFSC Zone / Top Horizontal Attempt Strip */}
      <div
        aria-label="Faixa de tentativas Zona e Meta"
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
      >
        {Array.from({ length: totalSlots }, (_, idx) => {
          const pull = pulls[idx];
          if (!pull) {
            return (
              <div
                key={`slot-${idx + 1}`}
                aria-label={`Tentativa ${idx + 1} aguardando`}
                className="flex min-h-[104px] flex-col justify-between rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-scoreboard text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                    #{idx + 1}
                  </span>
                  <span className="h-2 w-2 rounded-xs border border-[var(--border-strong)]" />
                </div>

                <div className="flex items-baseline justify-between">
                  <span className="font-scoreboard text-xl font-bold text-[var(--border-strong)]">
                    — <span className="text-xs font-semibold">kg</span>
                  </span>
                  <span className="font-scoreboard text-xs font-semibold text-[var(--border-strong)]">
                    — s
                  </span>
                </div>

                <div className="border-t border-[var(--border-hairline)] pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  Aguardando
                </div>
              </div>
            );
          }

          const hitTarget = targetKg > 0 && pull.peakKg >= targetKg;
          return (
            <div
              key={pull.id}
              className={`flex min-h-[104px] flex-col justify-between rounded-sm border p-3 ${
                hitTarget
                  ? 'zone-lock-active border-[var(--zone-gold)]/65 bg-[var(--bg-surface)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-scoreboard text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  #{idx + 1}
                </span>
                <span
                  className={`rounded-xs px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    hitTarget
                      ? 'bg-[var(--zone-gold)] text-[var(--zone-gold-ink)]'
                      : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                  }`}
                >
                  {hitTarget ? 'Meta' : 'Zona'}
                </span>
              </div>

              <div className="mt-1.5 flex items-baseline justify-between gap-1">
                <span className="font-scoreboard text-2xl font-bold leading-none text-[var(--ink-primary)]">
                  {pull.peakKg.toFixed(1)}
                  <span className="ml-0.5 text-xs font-semibold text-[var(--ink-muted)]">kg</span>
                </span>
                <span className="font-scoreboard text-sm font-semibold text-[var(--ink-secondary)]">
                  {(pull.durationMs / 1000).toFixed(1)}s
                </span>
              </div>

              <div className="mt-2 flex items-center justify-between border-t border-[var(--border-hairline)] pt-1.5 text-[11px] text-[var(--ink-secondary)]">
                <span className="tabular-readout">
                  Méd {pull.avgKg.toFixed(1)} · RFD {pull.rfdKgPerSec.toFixed(0)}
                </span>
                <button
                  type="button"
                  aria-label={`Descartar tentativa ${idx + 1}`}
                  onClick={() => onDiscardPull(pull.id)}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-xs text-[var(--ink-muted)] transition-colors hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)]"
                >
                  <TrashIcon width={13} height={13} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

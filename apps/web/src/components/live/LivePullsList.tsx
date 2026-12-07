import type { Grip, HandSide } from '../../db/index.js';
import type { DetectedPull } from './pullAccumulator.js';

interface LivePullsListProps {
  pulls: DetectedPull[];
  grips: Grip[];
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

export function LivePullsList({
  pulls,
  grips,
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
  return (
    <section className="overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)]">
      <div className="flex flex-col gap-3 border-b border-[var(--border-hairline)] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-[var(--ink-chalk)]">
            Puxadas Detectadas na Sessão
          </h3>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            Descarte falsos positivos ou salve a sessão livre no IndexedDB local.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
            <span>Pega:</span>
            <select
              value={selectedGripId}
              onChange={(e) => onGripChange(e.target.value)}
              className="rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-2.5 py-1.5 text-xs text-[var(--ink-chalk)]"
            >
              {grips.map((grip) => (
                <option key={grip.id} value={grip.id}>
                  {grip.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
            <span>Mão:</span>
            <select
              value={selectedHand}
              onChange={(e) => onHandChange(e.target.value as HandSide)}
              className="rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-2.5 py-1.5 text-xs text-[var(--ink-chalk)]"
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
            className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Limpar
          </button>

          <button
            type="button"
            disabled={pulls.length === 0 || saving || !selectedGripId}
            onClick={() => void onSaveSession()}
            className="cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? 'Salvando...' : 'Salvar Sessão Livre'}
          </button>
        </div>
      </div>

      <div className="space-y-3 p-5">
        {saveMessage && (
          <div
            role="status"
            className="rounded border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200"
          >
            {saveMessage}
          </div>
        )}

        {pulls.length === 0 ? (
          <div className="rounded-md border border-dashed border-[var(--border-hairline)] bg-[var(--bg-well)] p-6 text-center text-xs text-[var(--ink-muted)]">
            Nenhuma puxada detectada ainda. Puxe acima de 3,0 kg por pelo menos 0,4s para registrar automaticamente.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-control)] text-[var(--ink-secondary)]">
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">Horário</th>
                  <th className="px-3 py-2 font-medium">Pico (kg)</th>
                  <th className="px-3 py-2 font-medium">Média (kg)</th>
                  <th className="px-3 py-2 font-medium">RFD (kg/s)</th>
                  <th className="px-3 py-2 font-medium">TUT (s)</th>
                  <th className="px-3 py-2 text-right font-medium">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {pulls.map((pull, idx) => (
                  <tr key={pull.id} className="hover:bg-[var(--bg-instrument)]">
                    <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--ink-muted)]">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--ink-secondary)]">
                      {new Date(pull.startedAt).toLocaleTimeString()}
                    </td>
                    <td className="px-3 py-2.5 font-mono font-semibold tabular-nums text-[var(--dsp-emerald)]">
                      {pull.peakKg.toFixed(1)}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--ink-chalk)]">
                      {pull.avgKg.toFixed(1)}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--telemetry-amber)]">
                      {pull.rfdKgPerSec.toFixed(1)}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--ink-chalk)]">
                      {(pull.durationMs / 1000).toFixed(2)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onDiscardPull(pull.id)}
                        className="cursor-pointer rounded border border-rose-500/40 bg-rose-500/12 px-2.5 py-1 text-[11px] font-medium text-rose-200 transition hover:bg-rose-500/20"
                      >
                        Descartar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

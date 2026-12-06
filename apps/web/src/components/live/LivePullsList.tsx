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
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-100">
            Puxadas Detectadas na Sessão
          </h3>
          <p className="text-xs text-slate-400">
            Descarte falsos positivos ou salve a sessão livre no IndexedDB local.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-1.5 text-xs text-slate-300">
            <span>Pega:</span>
            <select
              value={selectedGripId}
              onChange={(e) => onGripChange(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
            >
              {grips.map((grip) => (
                <option key={grip.id} value={grip.id}>
                  {grip.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-xs text-slate-300">
            <span>Mão:</span>
            <select
              value={selectedHand}
              onChange={(e) => onHandChange(e.target.value as HandSide)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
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
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
          >
            Limpar
          </button>

          <button
            type="button"
            disabled={pulls.length === 0 || saving || !selectedGripId}
            onClick={() => void onSaveSession()}
            className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
          >
            {saving ? 'Salvando...' : 'Salvar Sessão Livre'}
          </button>
        </div>
      </div>

      {saveMessage && (
        <div
          role="status"
          className="rounded-lg border border-emerald-800/70 bg-emerald-950/40 px-3.5 py-2 text-xs text-emerald-200"
        >
          {saveMessage}
        </div>
      )}

      {pulls.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-6 text-center text-xs text-slate-400">
          Nenhuma puxada detectada ainda. Puxe acima de 3,0 kg por pelo menos 0,4s para registrar automaticamente.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3 font-medium">#</th>
                <th className="py-2 pr-3 font-medium">Horário</th>
                <th className="py-2 pr-3 font-medium">Pico (kg)</th>
                <th className="py-2 pr-3 font-medium">Média (kg)</th>
                <th className="py-2 pr-3 font-medium">RFD (kg/s)</th>
                <th className="py-2 pr-3 font-medium">TUT (s)</th>
                <th className="py-2 text-right font-medium">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {pulls.map((pull, idx) => (
                <tr key={pull.id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-3 font-mono text-slate-400">{idx + 1}</td>
                  <td className="py-2.5 pr-3 font-mono text-slate-300">
                    {new Date(pull.startedAt).toLocaleTimeString()}
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-semibold text-emerald-300 tabular-nums">
                    {pull.peakKg.toFixed(1)}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-200 tabular-nums">
                    {pull.avgKg.toFixed(1)}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-amber-300 tabular-nums">
                    {pull.rfdKgPerSec.toFixed(1)}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-200 tabular-nums">
                    {(pull.durationMs / 1000).toFixed(2)}
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => onDiscardPull(pull.id)}
                      className="rounded-md border border-rose-800/70 bg-rose-950/50 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-900/60"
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
    </section>
  );
}

import { useRef, useState } from 'react';
import {
  type BackupPayload,
  exportBackupJson,
  importBackupJson,
  validateBackupPayload,
} from '../db/index.js';

interface BackupPanelProps {
  onRestored: () => Promise<void> | void;
}

export function BackupPanel({ onRestored }: BackupPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);

  async function handleExport() {
    setBusy(true);
    setValidationErrors([]);
    setStatusMessage(null);
    try {
      const payload = await exportBackupJson();
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStamp = payload.exportedAt.slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `fingerboard-backup-${dateStamp}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setStatusMessage(
        `Backup exportado: ${payload.data.grips.length} grips, ${payload.data.workoutTemplates.length} treinos, ${payload.data.sessions.length} sessões, ${payload.data.pulls.length} pulls.`,
      );
    } catch (err) {
      setValidationErrors([
        err instanceof Error ? err.message : 'Falha ao exportar backup JSON.',
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setValidationErrors([]);
    setStatusMessage(null);

    try {
      const text = await file.text();
      const result = validateBackupPayload(text);
      if (!result.ok) {
        setValidationErrors(result.errors);
        return;
      }
      setPendingRestore(result.payload);
    } catch (err) {
      setValidationErrors([
        err instanceof Error ? err.message : 'Não foi possível ler o arquivo selecionado.',
      ]);
    }
  }

  async function handleConfirmRestore() {
    if (!pendingRestore) return;
    setBusy(true);
    setValidationErrors([]);
    setStatusMessage(null);

    try {
      const { importedCounts } = await importBackupJson(undefined, pendingRestore);
      setPendingRestore(null);
      await onRestored();
      setStatusMessage(
        `Backup restaurado: ${importedCounts.grips} grips, ${importedCounts.workoutTemplates} treinos, ${importedCounts.sessions} sessões, ${importedCounts.sets} séries, ${importedCounts.pulls} pulls.`,
      );
    } catch (err) {
      setValidationErrors([
        err instanceof Error ? err.message : 'Falha ao restaurar backup.',
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Backup Local (JSON)</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Exporte ou restaure todos os dados do IndexedDB (`fingerboard-db`) em formato JSON versionado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExport()}
            className="rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-50"
          >
            Exportar Backup (.json)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleFileSelected(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700 disabled:opacity-50"
          >
            Importar Backup (.json)
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-lg border border-emerald-800/70 bg-emerald-950/40 px-3.5 py-2 text-xs text-emerald-200"
        >
          {statusMessage}
        </div>
      )}

      {validationErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-lg border border-rose-800/80 bg-rose-950/50 p-3.5 text-xs text-rose-200 space-y-1"
        >
          <p className="font-semibold">Arquivo de backup inválido:</p>
          <ul className="list-disc pl-4 space-y-0.5">
            {validationErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {pendingRestore && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl space-y-4">
            <h3 id="restore-modal-title" className="text-base font-semibold text-slate-100">
              Confirmar restauração de backup
            </h3>
            <p className="text-xs leading-relaxed text-slate-300">
              Esta ação substituirá todos os dados locais atuais no IndexedDB pelos registros deste arquivo exportado em{' '}
              <span className="font-mono text-slate-100">{pendingRestore.exportedAt}</span>:
            </p>
            <ul className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
              <li>Grips: {pendingRestore.data.grips.length}</li>
              <li>Treinos: {pendingRestore.data.workoutTemplates.length}</li>
              <li>Sessões: {pendingRestore.data.sessions.length}</li>
              <li>Séries: {pendingRestore.data.sets.length}</li>
              <li>Pulls: {pendingRestore.data.pulls.length}</li>
            </ul>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingRestore(null)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmRestore()}
                className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {busy ? 'Restaurando...' : 'Confirmar Restauração'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

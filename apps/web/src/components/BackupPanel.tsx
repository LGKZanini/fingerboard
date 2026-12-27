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
      const dateStamp = payload.exportedAt.slice(0, 10);
      const fileName = `fingerboard-backup-${dateStamp}.json`;

      const nav = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean;
        share?: (data: { files?: File[]; title?: string }) => Promise<void>;
      };
      const file =
        typeof File !== 'undefined' ? new File([json], fileName, { type: 'application/json' }) : null;

      if (file && nav.canShare?.({ files: [file] }) && nav.share) {
        await nav.share({ files: [file], title: fileName });
      } else {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      }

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

  async function handleCopyJson() {
    setBusy(true);
    setValidationErrors([]);
    setStatusMessage(null);
    try {
      const payload = await exportBackupJson();
      const json = JSON.stringify(payload, null, 2);
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard indisponível neste navegador.');
      }
      await navigator.clipboard.writeText(json);
      setStatusMessage(
        `Backup JSON copiado (${payload.data.sessions.length} sessões, ${payload.data.pulls.length} pulls).`,
      );
    } catch (err) {
      setValidationErrors([
        err instanceof Error ? err.message : 'Falha ao copiar backup JSON.',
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
    <section className="overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)]">
      <div className="flex flex-col gap-3 border-b border-[var(--border-hairline)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[var(--ink-chalk)]">
            Backup Local (JSON)
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            Exporte ou restaure todos os dados do IndexedDB (<span className="font-mono text-[var(--ble-violet)]">fingerboard-db</span>) em formato JSON versionado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExport()}
            className="cursor-pointer rounded border border-cyan-500/45 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
          >
            Exportar Backup (.json)
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCopyJson()}
            className="cursor-pointer rounded border border-[var(--border-bezel)] bg-[var(--bg-control)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-chalk)] transition hover:border-[var(--ink-muted)] disabled:opacity-50"
          >
            Copiar JSON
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
            className="cursor-pointer rounded border border-[var(--border-bezel)] bg-[var(--bg-control)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-chalk)] transition hover:border-[var(--ink-muted)] disabled:opacity-50"
          >
            Importar Backup (.json)
          </button>
        </div>
      </div>

      {(statusMessage || validationErrors.length > 0) && (
        <div className="space-y-3 p-5">
          {statusMessage && (
            <div
              role="status"
              className="rounded border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200"
            >
              {statusMessage}
            </div>
          )}

          {validationErrors.length > 0 && (
            <div
              role="alert"
              className="space-y-1 rounded border border-rose-500/45 bg-rose-500/10 p-3.5 text-xs text-rose-200"
            >
              <p className="font-semibold">Arquivo de backup inválido:</p>
              <ul className="list-disc space-y-0.5 pl-4">
                {validationErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {pendingRestore && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-lg border border-[var(--border-bezel)] bg-[var(--bg-instrument)] p-6 shadow-2xl">
            <h3 id="restore-modal-title" className="text-base font-semibold text-[var(--ink-chalk)]">
              Confirmar restauração de backup
            </h3>
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              Esta ação substituirá todos os dados locais atuais no IndexedDB pelos registros deste arquivo exportado em{' '}
              <span className="font-mono tabular-nums text-[var(--ink-chalk)]">{pendingRestore.exportedAt}</span>:
            </p>
            <ul className="grid grid-cols-2 gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] p-3 font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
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
                className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-3.5 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmRestore()}
                className="cursor-pointer rounded border border-rose-500/45 bg-rose-500/20 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 disabled:opacity-50"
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

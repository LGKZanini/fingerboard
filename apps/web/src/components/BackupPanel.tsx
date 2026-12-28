import { useRef, useState } from 'react';
import {
  type BackupPayload,
  exportBackupJson,
  importBackupJson,
  validateBackupPayload,
} from '../db/index.js';
import { CopyIcon, DownloadIcon, UploadIcon } from './Icons.js';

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
        `Backup exportado: ${payload.data.grips.length} pegas, ${payload.data.workoutTemplates.length} treinos, ${payload.data.sessions.length} sessões e ${payload.data.pulls.length} puxadas.`,
      );
    } catch (err) {
      setValidationErrors([
        err instanceof Error ? err.message : 'Falha ao exportar backup.',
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
        throw new Error('Área de transferência indisponível neste navegador.');
      }
      await navigator.clipboard.writeText(json);
      setStatusMessage(
        `Backup copiado (${payload.data.sessions.length} sessões e ${payload.data.pulls.length} puxadas).`,
      );
    } catch (err) {
      setValidationErrors([
        err instanceof Error ? err.message : 'Falha ao copiar backup.',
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
        `Backup restaurado: ${importedCounts.grips} pegas, ${importedCounts.workoutTemplates} treinos, ${importedCounts.sessions} sessões e ${importedCounts.pulls} puxadas.`,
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
    <section className="space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4">
        <h2 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
          Dados e Backup
        </h2>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--ink-secondary)]">
          Todos os seus treinos, pegas e recordes ficam salvos localmente neste aparelho. Exporte
          um backup periodicamente para guardar no iCloud ou transferir para outro dispositivo.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExport()}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-sm bg-[var(--accent-vermilion)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-vermilion-hover)] disabled:opacity-50"
        >
          <DownloadIcon width={15} height={15} />
          <span>Exportar Backup (.json)</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleCopyJson()}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-control-hover)] disabled:opacity-50"
        >
          <CopyIcon width={15} height={15} />
          <span>Copiar JSON</span>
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
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-control-hover)] disabled:opacity-50"
        >
          <UploadIcon width={15} height={15} />
          <span>Importar Backup (.json)</span>
        </button>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-sm border border-[var(--status-ready)]/45 bg-[var(--status-ready-soft)] px-4 py-3 text-xs font-medium text-[var(--ink-primary)]"
        >
          {statusMessage}
        </div>
      )}

      {validationErrors.length > 0 && (
        <div
          role="alert"
          className="space-y-1 rounded-sm border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] p-4 text-xs text-[var(--ink-primary)]"
        >
          <p className="font-semibold">Arquivo de backup inválido:</p>
          <ul className="list-disc space-y-0.5 pl-4 text-[var(--ink-secondary)]">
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14171d]/55 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl">
            <h3 id="restore-modal-title" className="text-base font-bold text-[var(--ink-primary)]">
              Confirmar restauração
            </h3>
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              Esta ação substituirá todos os dados salvos neste aparelho pelos registros exportados em{' '}
              <span className="tabular-readout font-semibold text-[var(--ink-primary)]">
                {pendingRestore.exportedAt.slice(0, 10)}
              </span>
              :
            </p>
            <ul className="grid grid-cols-2 gap-2 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-3 text-xs tabular-readout text-[var(--ink-secondary)]">
              <li>Pegas: {pendingRestore.data.grips.length}</li>
              <li>Treinos: {pendingRestore.data.workoutTemplates.length}</li>
              <li>Sessões: {pendingRestore.data.sessions.length}</li>
              <li>Séries: {pendingRestore.data.sets.length}</li>
              <li>Puxadas: {pendingRestore.data.pulls.length}</li>
            </ul>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingRestore(null)}
                className="min-h-[40px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmRestore()}
                className="min-h-[40px] cursor-pointer rounded-sm bg-[var(--status-danger)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {busy ? 'Restaurando…' : 'Confirmar Restauração'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

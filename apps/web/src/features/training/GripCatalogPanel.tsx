import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { type BaseRepository, type Grip, type GripCategory, gripsRepo } from '../../db/index.js';
import { getGripVisualMeta, GripIllustration } from '../../components/GripVisual.js';
import { CameraIcon, PlusIcon } from '../../components/Icons.js';
import { resizeHoldPhotoToDataUrl } from '../../lib/gripImage.js';
import {
  inferGripMode,
  isGripArchived,
  matchesGripFilter,
  saveGrip,
  setGripArchived,
} from './trainingService.js';
import {
  GRIP_CATEGORY_LABELS,
  GRIP_FILTER_OPTIONS,
  type GripArchiveFilter,
  type GripFilterCategory,
  type GripMode,
  type TrainingGrip,
} from './types.js';

export interface GripCatalogPanelProps {
  grips: Grip[];
  onGripsChanged: () => Promise<void> | void;
  repo?: BaseRepository<Grip>;
}

interface GripFormState {
  id?: string;
  name: string;
  description: string;
  category: GripCategory;
  edgeMm: string;
  defaultTargetKg: string;
  imageDataUrl?: string;
  mode: GripMode;
  isDefault: boolean;
  createdAt?: string;
  archived: boolean;
  archivedAt?: string;
}

const EMPTY_FORM: GripFormState = {
  name: '',
  description: '',
  category: 'crimp',
  edgeMm: '20',
  defaultTargetKg: '25',
  mode: 'unilateral',
  isDefault: false,
  archived: false,
};

function toFormState(grip: Grip): GripFormState {
  const extended = grip as TrainingGrip;
  return {
    id: grip.id,
    name: grip.name,
    description: grip.description,
    category: grip.category,
    edgeMm: grip.edgeMm !== undefined ? String(grip.edgeMm) : '',
    defaultTargetKg: grip.defaultTargetKg !== undefined ? String(grip.defaultTargetKg) : '',
    imageDataUrl: grip.imageDataUrl,
    mode: inferGripMode(grip),
    isDefault: grip.isDefault,
    createdAt: grip.createdAt,
    archived: isGripArchived(grip),
    archivedAt: extended.archivedAt,
  };
}

export function GripCatalogPanel({
  grips,
  onGripsChanged,
  repo = gripsRepo,
}: GripCatalogPanelProps) {
  const [categoryFilter, setCategoryFilter] = useState<GripFilterCategory>('all');
  const [archiveFilter, setArchiveFilter] = useState<GripArchiveFilter>('active');
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [form, setForm] = useState<GripFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const counts = useMemo(() => {
    let active = 0;
    let archived = 0;
    for (const grip of grips) {
      if (isGripArchived(grip)) archived += 1;
      else active += 1;
    }
    return { active, archived, total: grips.length };
  }, [grips]);

  const filteredGrips = useMemo(() => {
    return grips
      .filter((grip) => {
        const archived = isGripArchived(grip);
        if (archiveFilter === 'active' && archived) return false;
        if (archiveFilter === 'archived' && !archived) return false;
        return matchesGripFilter(grip, categoryFilter);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [grips, archiveFilter, categoryFilter]);

  function openCreate() {
    setForm(EMPTY_FORM);
    setError(null);
    setIsEditorOpen(true);
  }

  function openEdit(grip: Grip) {
    setForm(toFormState(grip));
    setError(null);
    setIsEditorOpen(true);
  }

  function closeEditor() {
    setIsEditorOpen(false);
    setError(null);
  }

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setProcessingPhoto(true);
    setError(null);
    try {
      const dataUrl = await resizeHoldPhotoToDataUrl(file);
      setForm((prev) => ({ ...prev, imageDataUrl: dataUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao processar foto da agarra.');
    } finally {
      setProcessingPhoto(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await saveGrip(
        {
          id: form.id,
          name: form.name,
          description: form.description,
          category: form.category,
          edgeMm: form.edgeMm.trim() ? Number(form.edgeMm) : undefined,
          defaultTargetKg: form.defaultTargetKg.trim() ? Number(form.defaultTargetKg) : undefined,
          imageDataUrl: form.imageDataUrl,
          mode: form.mode,
          isDefault: form.isDefault,
          createdAt: form.createdAt,
          archived: form.archived,
          archivedAt: form.archivedAt,
        },
        repo,
      );
      await onGripsChanged();
      setIsEditorOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar pega.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleArchive(grip: Grip) {
    setError(null);
    try {
      await setGripArchived(grip, !isGripArchived(grip), repo);
      await onGripsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar pega.');
    }
  }

  const inputClass =
    'min-h-[40px] w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg-recessed)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]';

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
            Catálogo de Pegas e Agarras
          </h2>
          <p className="mt-0.5 text-xs tabular-readout text-[var(--ink-secondary)]">
            {counts.active} ativas · {counts.archived} arquivadas
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-sm bg-[var(--accent-vermilion)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-vermilion-hover)]"
        >
          <PlusIcon width={15} height={15} />
          <span>Nova Pega</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[var(--border-hairline)] py-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por categoria">
          {GRIP_FILTER_OPTIONS.map((option) => {
            const active = categoryFilter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setCategoryFilter(option.value)}
                className={`min-h-[36px] cursor-pointer rounded-sm border px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-arena)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-control)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="inline-flex rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-0.5 text-xs">
          {(
            [
              { value: 'active', label: `Ativas (${counts.active})` },
              { value: 'archived', label: `Arquivadas (${counts.archived})` },
              { value: 'all', label: `Todas (${counts.total})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setArchiveFilter(tab.value)}
              className={`min-h-[32px] cursor-pointer rounded-sm px-2.5 font-semibold tabular-readout transition-colors ${
                archiveFilter === tab.value
                  ? 'bg-[var(--bg-control)] text-[var(--ink-primary)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-sm border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] px-4 py-3 text-xs text-[var(--ink-primary)]"
        >
          {error}
        </div>
      )}

      {isEditorOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
            <h3 className="text-sm font-bold text-[var(--ink-primary)]">
              {form.id ? 'Editar Pega' : 'Cadastrar Nova Pega'}
            </h3>
            <button
              type="button"
              onClick={closeEditor}
              className="cursor-pointer text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              Cancelar
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-[180px_1fr] sm:items-start">
            <div className="space-y-2">
              <GripIllustration
                category={form.category}
                imageDataUrl={form.imageDataUrl}
                name={form.name || GRIP_CATEGORY_LABELS[form.category]}
                size="banner"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="inline-flex min-h-[36px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-control-hover)]">
                  <CameraIcon width={14} height={14} />
                  <span>{processingPhoto ? 'Processando…' : form.imageDataUrl ? 'Trocar foto' : 'Foto da agarra'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={processingPhoto}
                    onChange={(e) => void handlePhotoChange(e)}
                    className="sr-only"
                  />
                </label>
                {form.imageDataUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, imageDataUrl: undefined }))}
                    className="min-h-[36px] cursor-pointer rounded-sm border border-[var(--border-hairline)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                  >
                    Usar padrão
                  </button>
                )}
              </div>
              <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                {getGripVisualMeta(form.category).cue}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="grip-name" className="block text-xs font-medium text-[var(--ink-secondary)]">
                Nome da pega *
              </label>
              <input
                id="grip-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Ex: Reglete 15 mm Half Crimp"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="grip-category" className="block text-xs font-medium text-[var(--ink-secondary)]">
                Categoria
              </label>
              <select
                id="grip-category"
                value={form.category}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, category: e.target.value as GripCategory }))
                }
                className={inputClass}
              >
                {(Object.keys(GRIP_CATEGORY_LABELS) as GripCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {GRIP_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="grip-mode" className="block text-xs font-medium text-[var(--ink-secondary)]">
                Execução padrão
              </label>
              <select
                id="grip-mode"
                value={form.mode}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, mode: e.target.value as GripMode }))
                }
                className={inputClass}
              >
                <option value="unilateral">Unilateral (cada lado)</option>
                <option value="bilateral">Bilateral (duas mãos)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="grip-edge-mm" className="block text-xs font-medium text-[var(--ink-secondary)]">
                  Borda (mm)
                </label>
                <input
                  id="grip-edge-mm"
                  type="number"
                  min={1}
                  step="0.5"
                  value={form.edgeMm}
                  onChange={(e) => setForm((prev) => ({ ...prev, edgeMm: e.target.value }))}
                  placeholder="20"
                  className={`${inputClass} tabular-readout`}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="grip-target-kg" className="block text-xs font-medium text-[var(--ink-secondary)]">
                  Meta padrão (kg)
                </label>
                <input
                  id="grip-target-kg"
                  type="number"
                  min={0}
                  step="0.5"
                  value={form.defaultTargetKg}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, defaultTargetKg: e.target.value }))
                  }
                  placeholder="25"
                  className={`${inputClass} tabular-readout`}
                />
              </div>
            </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="grip-description" className="block text-xs font-medium text-[var(--ink-secondary)]">
              Descrição
            </label>
            <textarea
              id="grip-description"
              rows={2}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Tipo de agarra, profundidade, inclinação ou posicionamento dos dedos..."
              className={inputClass}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeEditor}
              className="min-h-[40px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] cursor-pointer rounded-sm bg-[var(--accent-vermilion)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-vermilion-hover)] disabled:opacity-50"
            >
              {saving ? 'Salvando…' : form.id ? 'Salvar Alterações' : 'Criar Pega'}
            </button>
          </div>
        </form>
      )}

      {filteredGrips.length === 0 ? (
        <div className="rounded-sm border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
          Nenhuma pega encontrada para os filtros selecionados.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredGrips.map((grip) => {
            const archived = isGripArchived(grip);
            const mode = inferGripMode(grip);
            const visualMeta = getGripVisualMeta(grip.category);
            return (
              <article
                key={grip.id}
                className={`flex flex-col justify-between overflow-hidden rounded-sm border transition-colors ${
                  archived
                    ? 'border-[var(--border-hairline)] bg-[var(--bg-recessed)] opacity-70'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div>
                  <div className="relative border-b border-[var(--border-hairline)] bg-[var(--bg-recessed)]">
                    <GripIllustration
                      grip={grip}
                      size="banner"
                      className="rounded-none border-0"
                    />
                    <span className="absolute right-2.5 top-2.5 rounded-xs border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                      {GRIP_CATEGORY_LABELS[grip.category]}
                    </span>
                  </div>

                  <div className="p-4">
                    <h3 className="text-sm font-bold text-[var(--ink-primary)]">{grip.name}</h3>
                    <p className="mt-1 text-xs font-medium text-[var(--ink-secondary)]">
                      {visualMeta.cue}
                    </p>
                    {grip.description && (
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                        {grip.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-3 border-t border-[var(--border-hairline)] px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs tabular-readout text-[var(--ink-secondary)]">
                    <span>{mode === 'unilateral' ? 'Unilateral' : 'Bilateral'}</span>
                    {grip.edgeMm !== undefined && (
                      <>
                        <span className="text-[var(--border-strong)]">·</span>
                        <span>{grip.edgeMm} mm</span>
                      </>
                    )}
                    {grip.defaultTargetKg !== undefined && (
                      <>
                        <span className="text-[var(--border-strong)]">·</span>
                        <span className="font-semibold text-[var(--zone-gold-text)]">
                          Meta {grip.defaultTargetKg} kg
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(grip)}
                      className="min-h-[36px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3 py-1 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-control-hover)]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleArchive(grip)}
                      className="min-h-[36px] cursor-pointer rounded-sm border border-[var(--border-hairline)] px-3 py-1 text-xs font-semibold text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                    >
                      {archived ? 'Restaurar' : 'Arquivar'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

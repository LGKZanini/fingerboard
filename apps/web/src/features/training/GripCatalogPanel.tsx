import { useMemo, useState, type FormEvent } from 'react';
import { type BaseRepository, type Grip, type GripCategory, gripsRepo } from '../../db/index.js';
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
  defaultTargetKg: '',
  mode: 'bilateral',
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
      setError(err instanceof Error ? err.message : 'Erro ao atualizar arquivo da pega.');
    }
  }

  const inputClass =
    'w-full rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-3 py-2 text-sm text-[var(--ink-chalk)] placeholder:text-[var(--ink-muted)] focus:border-[var(--dsp-emerald)] focus:outline-none';

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[var(--ink-chalk)]">
            Catálogo de Pegas
          </h2>
          <p className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
            {counts.active} ativas · {counts.archived} arquivadas
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30"
        >
          + Nova Pega
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)] p-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por categoria">
          {GRIP_FILTER_OPTIONS.map((option) => {
            const active = categoryFilter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setCategoryFilter(option.value)}
                className={`cursor-pointer rounded border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-[var(--signal-cyan)] bg-cyan-500/15 text-[var(--signal-cyan)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-control)] text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] p-0.5 text-xs">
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
              className={`cursor-pointer rounded px-2.5 py-1 font-mono tabular-nums font-medium transition ${
                archiveFilter === tab.value
                  ? 'bg-[var(--bg-control)] text-[var(--ink-chalk)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-chalk)]'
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
          className="rounded-lg border border-rose-500/45 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {isEditorOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 rounded-lg border border-[var(--border-bezel)] bg-[var(--bg-instrument)] p-5"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
            <h3 className="text-sm font-semibold text-[var(--ink-chalk)]">
              {form.id ? 'Editar Pega' : 'Nova Pega'}
            </h3>
            <button
              type="button"
              onClick={closeEditor}
              className="cursor-pointer text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-chalk)]"
            >
              Cancelar
            </button>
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
                placeholder="Ex: 15mm Half Crimp"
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
                Modo
              </label>
              <select
                id="grip-mode"
                value={form.mode}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, mode: e.target.value as GripMode }))
                }
                className={inputClass}
              >
                <option value="bilateral">Bilateral</option>
                <option value="unilateral">Unilateral</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="grip-edge-mm" className="block text-xs font-medium text-[var(--ink-secondary)]">
                  Profundidade (mm)
                </label>
                <input
                  id="grip-edge-mm"
                  type="number"
                  min={1}
                  step="0.5"
                  value={form.edgeMm}
                  onChange={(e) => setForm((prev) => ({ ...prev, edgeMm: e.target.value }))}
                  placeholder="20"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="grip-target-kg" className="block text-xs font-medium text-[var(--ink-secondary)]">
                  Carga alvo (kg)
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
                  placeholder="40"
                  className={`${inputClass} font-mono tabular-nums`}
                />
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
              placeholder="Detalhes de posicionamento dos dedos, ângulo ou equipamento..."
              className={inputClass}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--border-hairline)] pt-3">
            <button
              type="button"
              onClick={closeEditor}
              className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-3.5 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              {saving ? 'Salvando...' : form.id ? 'Salvar Alterações' : 'Criar Pega'}
            </button>
          </div>
        </form>
      )}

      {filteredGrips.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-instrument)] p-8 text-center text-xs text-[var(--ink-muted)]">
          Nenhuma pega encontrada para os filtros selecionados.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredGrips.map((grip) => {
            const archived = isGripArchived(grip);
            const mode = inferGripMode(grip);
            return (
              <article
                key={grip.id}
                className={`flex flex-col justify-between rounded-lg border p-4 transition ${
                  archived
                    ? 'border-[var(--border-hairline)] bg-[var(--bg-well)] opacity-75'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-instrument)] hover:border-[var(--border-bezel)]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-[var(--ink-chalk)]">{grip.name}</h3>
                    <span className="shrink-0 rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                      {GRIP_CATEGORY_LABELS[grip.category]}
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {grip.description || 'Sem descrição.'}
                  </p>
                </div>

                <div className="mt-4 space-y-3 border-t border-[var(--border-hairline)] pt-3">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                    <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2 py-0.5">
                      {mode === 'unilateral' ? 'Unilateral' : 'Bilateral'}
                    </span>
                    {grip.edgeMm !== undefined && (
                      <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2 py-0.5">
                        {grip.edgeMm} mm
                      </span>
                    )}
                    {grip.defaultTargetKg !== undefined && (
                      <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                        Alvo: {grip.defaultTargetKg} kg
                      </span>
                    )}
                    {archived && (
                      <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-amber-300">
                        Arquivada
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(grip)}
                      className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2.5 py-1 text-xs text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleArchive(grip)}
                      className={`cursor-pointer rounded border px-2.5 py-1 text-xs ${
                        archived
                          ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                          : 'border-amber-500/45 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                      }`}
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

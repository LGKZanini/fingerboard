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

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Catálogo de Pegas</h2>
          <p className="text-xs text-slate-400">
            {counts.active} ativas · {counts.archived} arquivadas
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
        >
          + Nova Pega
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/50 p-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por categoria">
          {GRIP_FILTER_OPTIONS.map((option) => {
            const active = categoryFilter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setCategoryFilter(option.value)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-950/70 p-1 text-xs">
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
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                archiveFilter === tab.value
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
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
          className="rounded-xl border border-rose-800 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {isEditorOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 rounded-xl border border-slate-700 bg-slate-900/90 p-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">
              {form.id ? 'Editar Pega' : 'Nova Pega'}
            </h3>
            <button
              type="button"
              onClick={closeEditor}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              Cancelar
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="grip-name" className="block text-xs font-medium text-slate-300">
                Nome da pega *
              </label>
              <input
                id="grip-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Ex: 15mm Half Crimp"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="grip-category" className="block text-xs font-medium text-slate-300">
                Categoria
              </label>
              <select
                id="grip-category"
                value={form.category}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, category: e.target.value as GripCategory }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                {(Object.keys(GRIP_CATEGORY_LABELS) as GripCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {GRIP_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="grip-mode" className="block text-xs font-medium text-slate-300">
                Modo
              </label>
              <select
                id="grip-mode"
                value={form.mode}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, mode: e.target.value as GripMode }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="bilateral">Bilateral</option>
                <option value="unilateral">Unilateral</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="grip-edge-mm" className="block text-xs font-medium text-slate-300">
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
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="grip-target-kg" className="block text-xs font-medium text-slate-300">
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
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="grip-description" className="block text-xs font-medium text-slate-300">
              Descrição
            </label>
            <textarea
              id="grip-description"
              rows={2}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Detalhes de posicionamento dos dedos, ângulo ou equipamento..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={closeEditor}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {saving ? 'Salvando...' : form.id ? 'Salvar Alterações' : 'Criar Pega'}
            </button>
          </div>
        </form>
      )}

      {filteredGrips.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/30 p-8 text-center text-xs text-slate-400">
          Nenhuma pega encontrada para os filtros selecionados.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredGrips.map((grip) => {
            const archived = isGripArchived(grip);
            const mode = inferGripMode(grip);
            return (
              <article
                key={grip.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                  archived
                    ? 'border-slate-800/60 bg-slate-900/30 opacity-75'
                    : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-medium text-slate-100">{grip.name}</h3>
                    <span className="shrink-0 rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-slate-300">
                      {GRIP_CATEGORY_LABELS[grip.category]}
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    {grip.description || 'Sem descrição.'}
                  </p>
                </div>

                <div className="mt-4 space-y-3 border-t border-slate-800/80 pt-3">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                    <span className="rounded bg-slate-800/80 px-2 py-0.5">
                      {mode === 'unilateral' ? 'Unilateral' : 'Bilateral'}
                    </span>
                    {grip.edgeMm !== undefined && (
                      <span className="rounded bg-slate-800/80 px-2 py-0.5">{grip.edgeMm} mm</span>
                    )}
                    {grip.defaultTargetKg !== undefined && (
                      <span className="rounded bg-slate-800/80 px-2 py-0.5">
                        Alvo: {grip.defaultTargetKg} kg
                      </span>
                    )}
                    {archived && (
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 text-amber-300">
                        Arquivada
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(grip)}
                      className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleArchive(grip)}
                      className={`rounded-md border px-2.5 py-1 text-xs ${
                        archived
                          ? 'border-emerald-700/60 text-emerald-300 hover:bg-emerald-950/50'
                          : 'border-amber-700/60 text-amber-300 hover:bg-amber-950/40'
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

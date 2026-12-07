import { useMemo, useState, type FormEvent } from 'react';
import {
  type BaseRepository,
  type Grip,
  type HandSide,
  templatesRepo,
  type WorkoutMode,
  type WorkoutTemplate,
} from '../../db/index.js';
import {
  createEmptyExercise,
  deleteTemplate,
  duplicateTemplate,
  isGripArchived,
  moveExercise,
  saveTemplate,
} from './trainingService.js';
import {
  HAND_LABELS,
  PROTOCOL_LABELS,
  type TargetLoadMode,
  type TrainingExercise,
} from './types.js';

export interface WorkoutBuilderPanelProps {
  templates: WorkoutTemplate[];
  grips: Grip[];
  onTemplatesChanged: () => Promise<void> | void;
  onStartWorkout?: (template: WorkoutTemplate) => void;
  repo?: BaseRepository<WorkoutTemplate>;
}

interface TemplateFormState {
  id?: string;
  name: string;
  description: string;
  exercises: TrainingExercise[];
  isDefault: boolean;
  createdAt?: string;
}

function toTemplateFormState(template: WorkoutTemplate): TemplateFormState {
  return {
    id: template.id,
    name: template.name,
    description: template.description,
    exercises: (template.exercises as TrainingExercise[]).map((ex) => ({
      ...ex,
      hand: ex.hand ?? 'both',
      targetMode: ex.targetMode ?? (ex.targetPercentPr !== undefined ? 'percent-pr' : 'fixed-kg'),
    })),
    isDefault: template.isDefault,
    createdAt: template.createdAt,
  };
}

export function WorkoutBuilderPanel({
  templates,
  grips,
  onTemplatesChanged,
  onStartWorkout,
  repo = templatesRepo,
}: WorkoutBuilderPanelProps) {
  const [editing, setEditing] = useState<TemplateFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const gripMap = useMemo(() => new Map(grips.map((g) => [g.id, g])), [grips]);
  const activeGrips = useMemo(() => grips.filter((g) => !isGripArchived(g)), [grips]);
  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => a.name.localeCompare(b.name)),
    [templates],
  );

  function startNewTemplate() {
    const defaultGripId = activeGrips[0]?.id ?? grips[0]?.id ?? '';
    setEditing({
      name: '',
      description: '',
      exercises: defaultGripId ? [createEmptyExercise(defaultGripId, 1)] : [],
      isDefault: false,
    });
    setError(null);
  }

  function startEditTemplate(template: WorkoutTemplate) {
    setEditing(toTemplateFormState(template));
    setError(null);
  }

  function updateExercise(index: number, patch: Partial<TrainingExercise>) {
    setEditing((prev) => {
      if (!prev) return prev;
      const next = prev.exercises.map((ex, idx) => (idx === index ? { ...ex, ...patch } : ex));
      return { ...prev, exercises: next };
    });
  }

  function handleMoveExercise(index: number, direction: 'up' | 'down') {
    setEditing((prev) => {
      if (!prev) return prev;
      return { ...prev, exercises: moveExercise(prev.exercises, index, direction) };
    });
  }

  function handleRemoveExercise(index: number) {
    setEditing((prev) => {
      if (!prev) return prev;
      const next = prev.exercises
        .filter((_, idx) => idx !== index)
        .map((ex, idx) => ({ ...ex, order: idx + 1 }));
      return { ...prev, exercises: next };
    });
  }

  function handleAddExercise() {
    const defaultGripId = activeGrips[0]?.id ?? grips[0]?.id ?? '';
    if (!defaultGripId) {
      setError('Cadastre ao menos uma pega antes de adicionar exercícios.');
      return;
    }
    setEditing((prev) => {
      if (!prev) return prev;
      const nextOrder = prev.exercises.length + 1;
      return {
        ...prev,
        exercises: [...prev.exercises, createEmptyExercise(defaultGripId, nextOrder)],
      };
    });
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      await saveTemplate(editing, repo);
      await onTemplatesChanged();
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar treino.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicate(template: WorkoutTemplate) {
    setError(null);
    try {
      await duplicateTemplate(template, repo);
      await onTemplatesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao duplicar treino.');
    }
  }

  async function handleDelete(templateId: string) {
    setError(null);
    try {
      await deleteTemplate(templateId, repo);
      await onTemplatesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir treino.');
    }
  }

  const inputClass =
    'w-full rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-2.5 py-1.5 text-xs text-[var(--ink-chalk)] focus:border-[var(--dsp-emerald)] focus:outline-none';

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[var(--ink-chalk)]">
            Treinos (Treino A / B)
          </h2>
          <p className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
            {templates.length} modelos salvos localmente
          </p>
        </div>

        {!editing && (
          <button
            type="button"
            onClick={startNewTemplate}
            className="cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30"
          >
            + Novo Treino
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/45 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {editing ? (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="space-y-5 rounded-lg border border-[var(--border-bezel)] bg-[var(--bg-instrument)] p-5"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
            <h3 className="text-sm font-semibold text-[var(--ink-chalk)]">
              {editing.id ? 'Editar Treino' : 'Novo Treino'}
            </h3>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="cursor-pointer text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-chalk)]"
            >
              Cancelar
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="template-name" className="block text-xs font-medium text-[var(--ink-secondary)]">
                Nome do treino *
              </label>
              <input
                id="template-name"
                type="text"
                required
                value={editing.name}
                onChange={(e) =>
                  setEditing((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                }
                placeholder="Ex: Treino C — Unilateral"
                className="w-full rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-3 py-2 text-sm text-[var(--ink-chalk)] placeholder:text-[var(--ink-muted)] focus:border-[var(--dsp-emerald)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="template-description"
                className="block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Descrição
              </label>
              <input
                id="template-description"
                type="text"
                value={editing.description}
                onChange={(e) =>
                  setEditing((prev) => (prev ? { ...prev, description: e.target.value } : prev))
                }
                placeholder="Objetivo da sessão..."
                className="w-full rounded border border-[var(--border-bezel)] bg-[var(--bg-well)] px-3 py-2 text-sm text-[var(--ink-chalk)] placeholder:text-[var(--ink-muted)] focus:border-[var(--dsp-emerald)] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                Exercícios ({editing.exercises.length})
              </h4>
              <button
                type="button"
                onClick={handleAddExercise}
                className="cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/12 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                + Adicionar Exercício
              </button>
            </div>

            {editing.exercises.length === 0 ? (
              <div className="rounded-md border border-dashed border-[var(--border-hairline)] bg-[var(--bg-well)] p-6 text-center text-xs text-[var(--ink-muted)]">
                Nenhum exercício adicionado. Clique em &quot;+ Adicionar Exercício&quot;.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)]">
                {editing.exercises.map((ex, index) => {
                  const targetMode: TargetLoadMode = ex.targetMode ?? 'fixed-kg';
                  const gripOptions = activeGrips.some((g) => g.id === ex.gripId)
                    ? activeGrips
                    : grips;
                  return (
                    <div key={ex.id} className="space-y-3 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold tabular-nums text-[var(--signal-cyan)]">
                          Exercício #{index + 1}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Mover exercício ${index + 1} para cima`}
                            disabled={index === 0}
                            onClick={() => handleMoveExercise(index, 'up')}
                            className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2 py-0.5 text-xs text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] disabled:opacity-40"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            aria-label={`Mover exercício ${index + 1} para baixo`}
                            disabled={index === editing.exercises.length - 1}
                            onClick={() => handleMoveExercise(index, 'down')}
                            className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2 py-0.5 text-xs text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] disabled:opacity-40"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveExercise(index)}
                            className="cursor-pointer rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-xs text-rose-300 hover:bg-rose-500/20"
                          >
                            Remover
                          </button>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="space-y-1">
                          <label htmlFor={`ex-grip-${ex.id}`} className="block text-[11px] text-[var(--ink-secondary)]">
                            Pega
                          </label>
                          <select
                            id={`ex-grip-${ex.id}`}
                            value={ex.gripId}
                            onChange={(e) => updateExercise(index, { gripId: e.target.value })}
                            className={inputClass}
                          >
                            {gripOptions.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-mode-${ex.id}`} className="block text-[11px] text-[var(--ink-secondary)]">
                            Protocolo
                          </label>
                          <select
                            id={`ex-mode-${ex.id}`}
                            value={ex.mode}
                            onChange={(e) =>
                              updateExercise(index, { mode: e.target.value as WorkoutMode })
                            }
                            className={inputClass}
                          >
                            <option value="max-pull">Max Pull</option>
                            <option value="repeaters">Repeaters</option>
                            <option value="free">Livre</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-hand-${ex.id}`} className="block text-[11px] text-[var(--ink-secondary)]">
                            Mão
                          </label>
                          <select
                            id={`ex-hand-${ex.id}`}
                            value={ex.hand ?? 'both'}
                            onChange={(e) =>
                              updateExercise(index, { hand: e.target.value as HandSide })
                            }
                            className={inputClass}
                          >
                            <option value="both">Ambas</option>
                            <option value="left">Esquerda (E)</option>
                            <option value="right">Direita (D)</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                        <div className="space-y-1">
                          <label htmlFor={`ex-sets-${ex.id}`} className="block text-[11px] text-[var(--ink-secondary)]">
                            Séries
                          </label>
                          <input
                            id={`ex-sets-${ex.id}`}
                            type="number"
                            min={1}
                            value={ex.sets}
                            onChange={(e) =>
                              updateExercise(index, { sets: Math.max(1, Number(e.target.value)) })
                            }
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-reps-${ex.id}`} className="block text-[11px] text-[var(--ink-secondary)]">
                            Reps / série
                          </label>
                          <input
                            id={`ex-reps-${ex.id}`}
                            type="number"
                            min={1}
                            value={ex.repsPerSet}
                            onChange={(e) =>
                              updateExercise(index, {
                                repsPerSet: Math.max(1, Number(e.target.value)),
                              })
                            }
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-work-${ex.id}`} className="block text-[11px] text-[var(--ink-secondary)]">
                            Pull (s)
                          </label>
                          <input
                            id={`ex-work-${ex.id}`}
                            type="number"
                            min={1}
                            value={ex.workSeconds}
                            onChange={(e) =>
                              updateExercise(index, {
                                workSeconds: Math.max(1, Number(e.target.value)),
                              })
                            }
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-rest-rep-${ex.id}`} className="block text-[11px] text-[var(--ink-secondary)]">
                            Desc. rep (s)
                          </label>
                          <input
                            id={`ex-rest-rep-${ex.id}`}
                            type="number"
                            min={0}
                            value={ex.restRepSeconds}
                            onChange={(e) =>
                              updateExercise(index, {
                                restRepSeconds: Math.max(0, Number(e.target.value)),
                              })
                            }
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-rest-set-${ex.id}`} className="block text-[11px] text-[var(--ink-secondary)]">
                            Desc. série (s)
                          </label>
                          <input
                            id={`ex-rest-set-${ex.id}`}
                            type="number"
                            min={0}
                            value={ex.restSetSeconds}
                            onChange={(e) =>
                              updateExercise(index, {
                                restSetSeconds: Math.max(0, Number(e.target.value)),
                              })
                            }
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="space-y-1">
                          <label htmlFor={`ex-target-mode-${ex.id}`} className="block text-[11px] text-[var(--ink-secondary)]">
                            Tipo de carga alvo
                          </label>
                          <select
                            id={`ex-target-mode-${ex.id}`}
                            value={targetMode}
                            onChange={(e) =>
                              updateExercise(index, {
                                targetMode: e.target.value as TargetLoadMode,
                              })
                            }
                            className={inputClass}
                          >
                            <option value="fixed-kg">Carga fixa (kg)</option>
                            <option value="percent-pr">% do PR</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-target-val-${ex.id}`} className="block text-[11px] text-[var(--ink-secondary)]">
                            {targetMode === 'percent-pr' ? 'Alvo (% PR)' : 'Alvo (kg)'}
                          </label>
                          <input
                            id={`ex-target-val-${ex.id}`}
                            type="number"
                            min={0}
                            step="0.5"
                            value={
                              targetMode === 'percent-pr'
                                ? (ex.targetPercentPr ?? '')
                                : (ex.targetKg ?? '')
                            }
                            onChange={(e) => {
                              const val = e.target.value.trim() ? Number(e.target.value) : undefined;
                              updateExercise(
                                index,
                                targetMode === 'percent-pr'
                                  ? { targetPercentPr: val }
                                  : { targetKg: val },
                              );
                            }}
                            placeholder={targetMode === 'percent-pr' ? '80' : '35'}
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-notes-${ex.id}`} className="block text-[11px] text-[var(--ink-secondary)]">
                            Notas
                          </label>
                          <input
                            id={`ex-notes-${ex.id}`}
                            type="text"
                            value={ex.notes ?? ''}
                            onChange={(e) => updateExercise(index, { notes: e.target.value })}
                            placeholder="Observações..."
                            className={inputClass}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--border-hairline)] pt-3">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-3.5 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              {saving ? 'Salvando...' : 'Salvar Treino'}
            </button>
          </div>
        </form>
      ) : sortedTemplates.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-instrument)] p-8 text-center text-xs text-[var(--ink-muted)]">
          Nenhum treino cadastrado ainda. Clique em &quot;+ Novo Treino&quot; para começar.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {sortedTemplates.map((template) => {
            const exercises = [...(template.exercises as TrainingExercise[])].sort(
              (a, b) => a.order - b.order,
            );
            return (
              <article
                key={template.id}
                className="flex flex-col justify-between overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)]"
              >
                <div className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-[var(--ink-chalk)]">{template.name}</h3>
                    <span className="shrink-0 rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                      {exercises.length} {exercises.length === 1 ? 'exercício' : 'exercícios'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[var(--ink-secondary)]">
                    {template.description || 'Sem descrição.'}
                  </p>

                  <ol className="mt-4 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)]">
                    {exercises.map((ex) => {
                      const gripName = gripMap.get(ex.gripId)?.name ?? ex.gripId;
                      const handLabel = HAND_LABELS[ex.hand ?? 'both'];
                      const targetText =
                        ex.targetMode === 'percent-pr' && ex.targetPercentPr !== undefined
                          ? `${ex.targetPercentPr}% PR`
                          : ex.targetKg !== undefined
                            ? `${ex.targetKg} kg`
                            : 'Livre';
                      return (
                        <li
                          key={ex.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-[var(--ink-chalk)]">
                              {ex.order}. {gripName}
                            </span>
                            <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-instrument)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-secondary)]">
                              {PROTOCOL_LABELS[ex.mode]}
                            </span>
                            <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                              {handLabel}
                            </span>
                          </div>
                          <span className="font-mono tabular-nums text-[var(--ink-secondary)]">
                            {ex.sets}×{ex.repsPerSet} ({ex.workSeconds}s/{ex.restRepSeconds}s) ·{' '}
                            {targetText}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-well)] px-5 py-3">
                  <button
                    type="button"
                    onClick={() => onStartWorkout?.(template)}
                    disabled={!onStartWorkout}
                    className="cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/20 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Iniciar Treino
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startEditTemplate(template)}
                      className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2.5 py-1 text-xs text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDuplicate(template)}
                      className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-control)] px-2.5 py-1 text-xs text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]"
                    >
                      Duplicar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(template.id)}
                      className="cursor-pointer rounded border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/20"
                    >
                      Excluir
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

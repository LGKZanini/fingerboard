import { useMemo, useState, type FormEvent } from 'react';
import {
  type BaseRepository,
  type Grip,
  type HandSide,
  templatesRepo,
  type WorkoutMode,
  type WorkoutTemplate,
} from '../../db/index.js';
import { getGripVisualMeta, GripIllustration } from '../../components/GripVisual.js';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  PlayIcon,
  PlusIcon,
} from '../../components/Icons.js';
import { HALF_CRIMP_25KG_20S_TEMPLATE } from './presets.js';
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
  const hasSavedUnilateralPreset = useMemo(
    () => templates.some((t) => t.id === HALF_CRIMP_25KG_20S_TEMPLATE.id),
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

  async function handleSaveQuickPreset() {
    setSaving(true);
    setError(null);
    try {
      await saveTemplate(
        {
          id: HALF_CRIMP_25KG_20S_TEMPLATE.id,
          name: HALF_CRIMP_25KG_20S_TEMPLATE.name,
          description: HALF_CRIMP_25KG_20S_TEMPLATE.description,
          exercises: HALF_CRIMP_25KG_20S_TEMPLATE.exercises,
          isDefault: false,
        },
        repo,
      );
      await onTemplatesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar protocolo.');
    } finally {
      setSaving(false);
    }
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
    'min-h-[40px] w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg-recessed)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]';

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
            Protocolos de Treino
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            {templates.length} {templates.length === 1 ? 'treino salvo' : 'treinos salvos'} neste aparelho
          </p>
        </div>

        {!editing && (
          <button
            type="button"
            onClick={startNewTemplate}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-sm bg-[var(--accent-vermilion)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-vermilion-hover)]"
          >
            <PlusIcon width={15} height={15} />
            <span>Novo Treino</span>
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-sm border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] px-4 py-3 text-xs text-[var(--ink-primary)]"
        >
          {error}
        </div>
      )}

      {/* Featured Unilateral Half Crimp 25kg x 20s quick protocol */}
      {!editing && !hasSavedUnilateralPreset && (
        <article className="flex flex-col justify-between gap-4 rounded-sm border border-[var(--zone-gold)]/55 bg-[var(--bg-surface)] p-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <GripIllustration
              grip={gripMap.get('grip-20mm-half-crimp')}
              category="crimp"
              size="md"
              active
            />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-[var(--ink-primary)]">
                  {HALF_CRIMP_25KG_20S_TEMPLATE.name}
                </h3>
                <span className="rounded-xs bg-[var(--zone-gold)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--zone-gold-ink)]">
                  Unilateral E/D
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)]">
                3 séries · 20s esquerda + 10s troca + 20s direita · meta 25 kg · 2 min descanso.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onStartWorkout?.(HALF_CRIMP_25KG_20S_TEMPLATE)}
              disabled={!onStartWorkout}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-sm bg-[var(--accent-vermilion)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-vermilion-hover)] disabled:opacity-40"
            >
              <PlayIcon width={12} height={12} />
              <span>Iniciar Agora</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveQuickPreset()}
              className="min-h-[44px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-control-hover)] disabled:opacity-40"
            >
              Salvar para Editar
            </button>
          </div>
        </article>
      )}

      {editing ? (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="space-y-5 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
            <h3 className="text-sm font-bold text-[var(--ink-primary)]">
              {editing.id ? 'Editar Treino' : 'Novo Treino'}
            </h3>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="cursor-pointer text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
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
                placeholder="Ex: Half Crimp 25 kg × 20s"
                className={inputClass}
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
                className={inputClass}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                Exercícios ({editing.exercises.length})
              </h4>
              <button
                type="button"
                onClick={handleAddExercise}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-control-hover)]"
              >
                <PlusIcon width={14} height={14} />
                <span>Adicionar Exercício</span>
              </button>
            </div>

            {editing.exercises.length === 0 ? (
              <div className="rounded-sm border border-dashed border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-6 text-center text-xs text-[var(--ink-muted)]">
                Nenhum exercício adicionado ainda.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
                {editing.exercises.map((ex, index) => {
                  const targetMode: TargetLoadMode = ex.targetMode ?? 'fixed-kg';
                  const gripOptions = activeGrips.some((g) => g.id === ex.gripId)
                    ? activeGrips
                    : grips;
                  const selectedGrip = gripMap.get(ex.gripId);
                  return (
                    <div key={ex.id} className="space-y-3 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <GripIllustration
                            grip={selectedGrip}
                            category={selectedGrip?.category ?? 'custom'}
                            hand={ex.unilateral ? undefined : ex.hand}
                            size="xs"
                          />
                          <div>
                            <span className="font-scoreboard text-sm font-bold uppercase tracking-wider text-[var(--zone-gold-text)]">
                              Bloco {index + 1}
                            </span>
                            {selectedGrip && (
                              <p className="text-[11px] text-[var(--ink-secondary)]">
                                {getGripVisualMeta(selectedGrip.category).cue}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Mover exercício ${index + 1} para cima`}
                            disabled={index === 0}
                            onClick={() => handleMoveExercise(index, 'up')}
                            className="flex min-h-[32px] w-8 cursor-pointer items-center justify-center rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-40"
                          >
                            <ChevronUpIcon width={14} height={14} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Mover exercício ${index + 1} para baixo`}
                            disabled={index === editing.exercises.length - 1}
                            onClick={() => handleMoveExercise(index, 'down')}
                            className="flex min-h-[32px] w-8 cursor-pointer items-center justify-center rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-40"
                          >
                            <ChevronDownIcon width={14} height={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveExercise(index)}
                            className="min-h-[32px] cursor-pointer rounded-sm border border-[var(--status-danger)]/45 bg-[var(--status-danger-soft)] px-2.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--status-danger)]/25"
                          >
                            Remover
                          </button>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="space-y-1">
                          <label htmlFor={`ex-grip-${ex.id}`} className="block text-[11px] font-medium text-[var(--ink-secondary)]">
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
                          <label htmlFor={`ex-mode-${ex.id}`} className="block text-[11px] font-medium text-[var(--ink-secondary)]">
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
                            <option value="repeaters">Timer / Isometria / Repeaters</option>
                            <option value="max-pull">Força Máxima (Max Pull)</option>
                            <option value="free">Livre</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-hand-${ex.id}`} className="block text-[11px] font-medium text-[var(--ink-secondary)]">
                            Execução das mãos
                          </label>
                          <select
                            id={`ex-hand-${ex.id}`}
                            value={ex.unilateral ? 'unilateral-both' : (ex.hand ?? 'both')}
                            onChange={(e) => {
                              if (e.target.value === 'unilateral-both') {
                                updateExercise(index, { hand: 'both', unilateral: true });
                              } else {
                                updateExercise(index, {
                                  hand: e.target.value as HandSide,
                                  unilateral: false,
                                });
                              }
                            }}
                            className={inputClass}
                          >
                            <option value="unilateral-both">Alternar E/D (Unilateral)</option>
                            <option value="both">Ambas juntas (Bilateral)</option>
                            <option value="left">Somente Esquerda</option>
                            <option value="right">Somente Direita</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                        <div className="space-y-1">
                          <label htmlFor={`ex-sets-${ex.id}`} className="block text-[11px] font-medium text-[var(--ink-secondary)]">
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
                            className={`${inputClass} tabular-readout`}
                          />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-reps-${ex.id}`} className="block text-[11px] font-medium text-[var(--ink-secondary)]">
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
                            className={`${inputClass} tabular-readout`}
                          />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-work-${ex.id}`} className="block text-[11px] font-medium text-[var(--ink-secondary)]">
                            Tempo pull (s)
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
                            className={`${inputClass} tabular-readout`}
                          />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-rest-rep-${ex.id}`} className="block text-[11px] font-medium text-[var(--ink-secondary)]">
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
                            className={`${inputClass} tabular-readout`}
                          />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-rest-set-${ex.id}`} className="block text-[11px] font-medium text-[var(--ink-secondary)]">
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
                            className={`${inputClass} tabular-readout`}
                          />
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="space-y-1">
                          <label htmlFor={`ex-target-mode-${ex.id}`} className="block text-[11px] font-medium text-[var(--ink-secondary)]">
                            Tipo de meta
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
                          <label htmlFor={`ex-target-val-${ex.id}`} className="block text-[11px] font-medium text-[var(--ink-secondary)]">
                            {targetMode === 'percent-pr' ? 'Meta (% PR)' : 'Meta (kg)'}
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
                            placeholder={targetMode === 'percent-pr' ? '80' : '25'}
                            className={`${inputClass} tabular-readout`}
                          />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={`ex-notes-${ex.id}`} className="block text-[11px] font-medium text-[var(--ink-secondary)]">
                            Notas
                          </label>
                          <input
                            id={`ex-notes-${ex.id}`}
                            type="text"
                            value={ex.notes ?? ''}
                            onChange={(e) => updateExercise(index, { notes: e.target.value })}
                            placeholder="Observações da pega..."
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

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="min-h-[42px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] cursor-pointer rounded-sm bg-[var(--accent-vermilion)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-vermilion-hover)] disabled:opacity-50"
            >
              {saving ? 'Salvando…' : 'Salvar Treino'}
            </button>
          </div>
        </form>
      ) : sortedTemplates.length === 0 ? (
        <div className="rounded-sm border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
          Nenhum treino cadastrado ainda. Crie seu primeiro protocolo acima.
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
                className="flex flex-col justify-between rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
              >
                <div className="space-y-4 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-[var(--ink-primary)]">
                        {template.name}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {template.description || 'Sem descrição.'}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-xs bg-[var(--bg-recessed)] px-2 py-0.5 text-[11px] font-semibold tabular-readout text-[var(--ink-secondary)]">
                      {exercises.length} {exercises.length === 1 ? 'bloco' : 'blocos'}
                    </span>
                  </div>

                  <ol className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
                    {exercises.map((ex) => {
                      const grip = gripMap.get(ex.gripId);
                      const gripName = grip?.name ?? ex.gripId;
                      const handLabel = ex.unilateral
                        ? 'Alternado E/D'
                        : HAND_LABELS[ex.hand ?? 'both'];
                      const targetText =
                        ex.targetMode === 'percent-pr' && ex.targetPercentPr !== undefined
                          ? `${ex.targetPercentPr}% PR`
                          : ex.targetKg !== undefined
                            ? `${ex.targetKg} kg`
                            : 'Livre';
                      return (
                        <li
                          key={ex.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <GripIllustration
                              grip={grip}
                              category={grip?.category ?? 'custom'}
                              hand={ex.unilateral ? undefined : ex.hand}
                              size="xs"
                            />
                            <div className="min-w-0">
                              <span className="block truncate font-semibold text-[var(--ink-primary)]">
                                {gripName}
                              </span>
                              <span className="text-[11px] text-[var(--ink-muted)]">
                                {PROTOCOL_LABELS[ex.mode]} · {handLabel}
                              </span>
                            </div>
                          </div>
                          <span className="tabular-readout font-semibold text-[var(--zone-gold-text)]">
                            {ex.sets}×{ex.repsPerSet} · {ex.workSeconds}s · {targetText}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-recessed)]/60 px-5 py-3">
                  <button
                    type="button"
                    onClick={() => onStartWorkout?.(template)}
                    disabled={!onStartWorkout}
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-sm bg-[var(--accent-vermilion)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-vermilion-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <PlayIcon width={12} height={12} />
                    <span>Iniciar Treino</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startEditTemplate(template)}
                      className="min-h-[36px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDuplicate(template)}
                      className="min-h-[36px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    >
                      Duplicar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(template.id)}
                      className="min-h-[36px] cursor-pointer rounded-sm border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink-muted)] hover:border-[var(--status-danger)]/50 hover:text-[var(--status-danger)]"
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

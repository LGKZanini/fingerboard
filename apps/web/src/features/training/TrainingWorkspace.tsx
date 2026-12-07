import { useCallback, useEffect, useState } from 'react';
import {
  type BaseRepository,
  type Grip,
  gripsRepo,
  seedInitialDataIfEmpty,
  templatesRepo,
  type WorkoutTemplate,
} from '../../db/index.js';
import { GripCatalogPanel } from './GripCatalogPanel.js';
import { WorkoutBuilderPanel } from './WorkoutBuilderPanel.js';

export type TrainingTab = 'workouts' | 'grips';

export interface TrainingWorkspaceProps {
  initialTab?: TrainingTab;
  onStartWorkout?: (template: WorkoutTemplate) => void;
  gripsRepository?: BaseRepository<Grip>;
  templatesRepository?: BaseRepository<WorkoutTemplate>;
}

export function TrainingWorkspace({
  initialTab = 'workouts',
  onStartWorkout,
  gripsRepository = gripsRepo,
  templatesRepository = templatesRepo,
}: TrainingWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<TrainingTab>(initialTab);
  const [grips, setGrips] = useState<Grip[]>([]);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reloadAll = useCallback(async () => {
    try {
      await seedInitialDataIfEmpty({
        gripsRepo: gripsRepository,
        templatesRepo: templatesRepository,
      });
      const [loadedGrips, loadedTemplates] = await Promise.all([
        gripsRepository.getAll(),
        templatesRepository.getAll(),
      ]);
      setGrips(loadedGrips);
      setTemplates(loadedTemplates);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados de treino.');
    } finally {
      setLoading(false);
    }
  }, [gripsRepository, templatesRepository]);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Planejamento de treino">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'workouts'}
            onClick={() => setActiveTab('workouts')}
            className={`cursor-pointer rounded border px-3.5 py-1.5 text-xs font-semibold transition ${
              activeTab === 'workouts'
                ? 'border-[var(--dsp-emerald)] bg-emerald-500/15 text-[var(--dsp-emerald)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-control)] text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]'
            }`}
          >
            Treinos (Treino A/B)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'grips'}
            onClick={() => setActiveTab('grips')}
            className={`cursor-pointer rounded border px-3.5 py-1.5 text-xs font-semibold transition ${
              activeTab === 'grips'
                ? 'border-[var(--dsp-emerald)] bg-emerald-500/15 text-[var(--dsp-emerald)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-control)] text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]'
            }`}
          >
            Catálogo de Pegas
          </button>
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

      {loading ? (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)] p-8 text-center text-xs text-[var(--ink-secondary)]">
          Carregando treinos e pegas...
        </div>
      ) : activeTab === 'workouts' ? (
        <WorkoutBuilderPanel
          templates={templates}
          grips={grips}
          onTemplatesChanged={reloadAll}
          onStartWorkout={onStartWorkout}
          repo={templatesRepository}
        />
      ) : (
        <GripCatalogPanel
          grips={grips}
          onGripsChanged={reloadAll}
          repo={gripsRepository}
        />
      )}
    </div>
  );
}

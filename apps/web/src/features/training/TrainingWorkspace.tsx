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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2" role="tablist" aria-label="Planejamento de treino">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'workouts'}
            onClick={() => setActiveTab('workouts')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'workouts'
                ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
            }`}
          >
            Treinos (Treino A/B)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'grips'}
            onClick={() => setActiveTab('grips')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'grips'
                ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
            }`}
          >
            Catálogo de Pegas
          </button>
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

      {loading ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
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

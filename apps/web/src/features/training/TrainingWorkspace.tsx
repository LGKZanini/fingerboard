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
  onDataChanged?: () => Promise<void> | void;
  gripsRepository?: BaseRepository<Grip>;
  templatesRepository?: BaseRepository<WorkoutTemplate>;
}

export function TrainingWorkspace({
  initialTab = 'workouts',
  onStartWorkout,
  onDataChanged,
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
      await onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados de treino.');
    } finally {
      setLoading(false);
    }
  }, [gripsRepository, templatesRepository, onDataChanged]);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  return (
    <div className="space-y-6">
      <div
        className="flex items-center gap-1 border-b border-[var(--border-hairline)]"
        role="tablist"
        aria-label="Seções de treino"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'workouts'}
          onClick={() => setActiveTab('workouts')}
          className={`relative min-h-[42px] cursor-pointer px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === 'workouts'
              ? 'text-[var(--ink-primary)]'
              : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          Protocolos de Treino
          {activeTab === 'workouts' && (
            <span
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--accent-vermilion)]"
            />
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'grips'}
          onClick={() => setActiveTab('grips')}
          className={`relative min-h-[42px] cursor-pointer px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === 'grips'
              ? 'text-[var(--ink-primary)]'
              : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          Minhas Pegas
          {activeTab === 'grips' && (
            <span
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--accent-vermilion)]"
            />
          )}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-sm border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] px-4 py-3 text-xs text-[var(--ink-primary)]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-44 animate-pulse rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
          <div className="h-44 animate-pulse rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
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

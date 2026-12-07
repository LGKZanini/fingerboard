import { useCallback, useEffect, useState } from 'react';
import { BackupPanel } from './components/BackupPanel.js';
import { ConnectionHeader } from './components/ConnectionHeader.js';
import { LiveSessionView } from './components/live/LiveSessionView.js';
import {
  type Grip,
  gripsRepo,
  seedInitialDataIfEmpty,
  templatesRepo,
  type WorkoutTemplate,
} from './db/index.js';
import { ProgressWorkspace } from './features/progress/index.js';
import {
  MaxPullRunner,
  RepeatersRunner,
  TrainingWorkspace,
} from './features/training/index.js';

type AppTab = 'live' | 'training' | 'progress' | 'backup';

interface DbState {
  status: 'loading' | 'ready' | 'error';
  grips: Grip[];
  templates: WorkoutTemplate[];
  errorMessage?: string;
}

function isRepeatersWorkout(template: WorkoutTemplate): boolean {
  if (template.exercises.length === 0) return false;
  return template.exercises[0].mode === 'repeaters';
}

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('live');
  const [activeWorkout, setActiveWorkout] = useState<WorkoutTemplate | null>(null);
  const [dbState, setDbState] = useState<DbState>({
    status: 'loading',
    grips: [],
    templates: [],
  });

  const loadLocalData = useCallback(async () => {
    try {
      await seedInitialDataIfEmpty();
      const [grips, templates] = await Promise.all([
        gripsRepo.getAll(),
        templatesRepo.getAll(),
      ]);
      setDbState({
        status: 'ready',
        grips,
        templates,
      });
    } catch (err) {
      setDbState({
        status: 'error',
        grips: [],
        templates: [],
        errorMessage: err instanceof Error ? err.message : 'Failed to initialize IndexedDB.',
      });
    }
  }, []);

  useEffect(() => {
    void loadLocalData();
  }, [loadLocalData]);

  const tabs: Array<{ id: AppTab; label: string }> = [
    { id: 'live', label: 'Ao Vivo' },
    { id: 'training', label: 'Treinos' },
    { id: 'progress', label: 'Progresso' },
    { id: 'backup', label: 'Backup / Dados' },
  ];

  function handleSelectTab(tabId: AppTab) {
    setActiveTab(tabId);
    if (tabId !== 'training') {
      setActiveWorkout(null);
    }
  }

  function handleStartWorkout(template: WorkoutTemplate) {
    setActiveWorkout(template);
    setActiveTab('training');
  }

  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-chalk)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-4 sm:px-6 sm:py-6">
        <ConnectionHeader />

        <nav
          aria-label="Navegação principal"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)] px-3 py-2"
        >
          <div className="flex flex-wrap gap-1.5">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectTab(tab.id)}
                  className={`cursor-pointer rounded border px-3.5 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? 'border-[var(--signal-cyan)] bg-cyan-500/15 text-[var(--signal-cyan)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-control)] text-[var(--ink-secondary)] hover:border-[var(--border-bezel)] hover:text-[var(--ink-chalk)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 px-1.5 font-mono text-[11px] font-medium tabular-nums">
            <span
              className={`h-2 w-2 rounded-full ${
                dbState.status === 'ready'
                  ? 'bg-[var(--ble-violet)]'
                  : dbState.status === 'error'
                    ? 'bg-[var(--fault-coral)]'
                    : 'bg-[var(--telemetry-amber)] animate-pulse'
              }`}
            />
            <span className="text-[var(--ink-secondary)]">
              {dbState.status === 'ready' && 'IndexedDB: fingerboard-db'}
              {dbState.status === 'loading' && 'Initializing IndexedDB…'}
              {dbState.status === 'error' && 'IndexedDB Error'}
            </span>
          </div>
        </nav>

        {dbState.status === 'error' && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/45 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            {dbState.errorMessage}
          </div>
        )}

        {activeTab === 'live' && <LiveSessionView grips={dbState.grips} />}

        {activeTab === 'training' &&
          (activeWorkout ? (
            isRepeatersWorkout(activeWorkout) ? (
              <RepeatersRunner
                template={activeWorkout}
                grips={dbState.grips}
                onExit={() => setActiveWorkout(null)}
                onSessionSaved={loadLocalData}
              />
            ) : (
              <MaxPullRunner
                template={activeWorkout}
                grips={dbState.grips}
                onExit={() => setActiveWorkout(null)}
                onSessionSaved={loadLocalData}
              />
            )
          ) : (
            <TrainingWorkspace onStartWorkout={handleStartWorkout} />
          ))}

        {activeTab === 'progress' && <ProgressWorkspace onDataChanged={loadLocalData} />}

        {activeTab === 'backup' && <BackupPanel onRestored={loadLocalData} />}
      </div>
    </main>
  );
}

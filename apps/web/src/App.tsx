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
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <ConnectionHeader />

        <nav
          aria-label="Navegação principal"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/60 p-2"
        >
          <div className="flex flex-wrap gap-1.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                  activeTab === tab.id
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 px-2 text-xs font-medium">
            <span
              className={`h-2 w-2 rounded-full ${
                dbState.status === 'ready'
                  ? 'bg-emerald-400'
                  : dbState.status === 'error'
                    ? 'bg-rose-400'
                    : 'bg-amber-400 animate-pulse'
              }`}
            />
            <span className="text-slate-300">
              {dbState.status === 'ready' && 'IndexedDB Ready (fingerboard-db)'}
              {dbState.status === 'loading' && 'Initializing IndexedDB…'}
              {dbState.status === 'error' && 'IndexedDB Error'}
            </span>
          </div>
        </nav>

        {dbState.status === 'error' && (
          <div
            role="alert"
            className="rounded-xl border border-rose-800 bg-rose-950/50 p-4 text-sm text-rose-200"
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

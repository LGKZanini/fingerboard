import { useCallback, useEffect, useState } from 'react';
import { BackupPanel } from './components/BackupPanel.js';
import { ConnectionHeader, type NavTabId } from './components/ConnectionHeader.js';
import {
  ArchiveDataIcon,
  ChartTrendIcon,
  PulseIcon,
  TimerIcon,
} from './components/Icons.js';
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
  HALF_CRIMP_25KG_20S_TEMPLATE,
  MaxPullRunner,
  RepeatersRunner,
  TrainingWorkspace,
} from './features/training/index.js';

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

const MOBILE_TABS: Array<{
  id: NavTabId;
  label: string;
  Icon: typeof PulseIcon;
}> = [
  { id: 'live', label: 'Ao Vivo', Icon: PulseIcon },
  { id: 'training', label: 'Treinos', Icon: TimerIcon },
  { id: 'progress', label: 'Progresso', Icon: ChartTrendIcon },
  { id: 'backup', label: 'Backup', Icon: ArchiveDataIcon },
];

export function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>('live');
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
        errorMessage:
          err instanceof Error ? err.message : 'Não foi possível abrir o armazenamento local.',
      });
    }
  }, []);

  useEffect(() => {
    void loadLocalData();
  }, [loadLocalData]);

  function handleSelectTab(tabId: NavTabId) {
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
    <div className="flex min-h-screen flex-col bg-[var(--bg-arena)] text-[var(--ink-primary)]">
      <ConnectionHeader activeTab={activeTab} onSelectTab={handleSelectTab} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-8 pt-3 sm:px-6 md:pb-10 md:pt-6">
        {dbState.status === 'error' && (
          <div
            role="alert"
            className="mb-5 rounded-sm border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] px-4 py-3 text-sm text-[var(--ink-primary)]"
          >
            {dbState.errorMessage}
          </div>
        )}

        {activeTab === 'live' && (
          <LiveSessionView
            grips={dbState.grips}
            onStartQuickUnilateral={() => handleStartWorkout(HALF_CRIMP_25KG_20S_TEMPLATE)}
          />
        )}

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
            <TrainingWorkspace
              onStartWorkout={handleStartWorkout}
              onDataChanged={loadLocalData}
            />
          ))}

        {activeTab === 'progress' && <ProgressWorkspace onDataChanged={loadLocalData} />}

        {activeTab === 'backup' && <BackupPanel onRestored={loadLocalData} />}
      </main>

      <nav
        aria-label="Navegação inferior"
        className="sticky bottom-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-bar)] pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="grid grid-cols-4">
          {MOBILE_TABS.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectTab(id)}
                className={`relative flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-1 px-2 py-2 text-[11px] font-semibold transition-colors ${
                  isActive
                    ? 'text-[var(--ink-primary)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-4 top-0 h-[2px] bg-[var(--accent-vermilion)]"
                  />
                )}
                <Icon
                  width={19}
                  height={19}
                  className={isActive ? 'text-[var(--accent-vermilion)]' : undefined}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

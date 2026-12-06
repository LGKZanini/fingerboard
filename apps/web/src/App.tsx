import { useCallback, useEffect, useState } from 'react';
import { BackupPanel } from './components/BackupPanel.js';
import { ConnectionHeader } from './components/ConnectionHeader.js';
import {
  type Grip,
  gripsRepo,
  seedInitialDataIfEmpty,
  templatesRepo,
  type WorkoutTemplate,
} from './db/index.js';

interface DbState {
  status: 'loading' | 'ready' | 'error';
  grips: Grip[];
  templates: WorkoutTemplate[];
  errorMessage?: string;
}

export function App() {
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

  const gripNameById = new Map(dbState.grips.map((grip) => [grip.id, grip.name]));

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10">
      <div className="mx-auto max-w-5xl space-y-8">
        <ConnectionHeader />

        <div className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-900/50 px-4 py-2.5 text-xs">
          <span className="text-slate-400">Persistência 100% local no navegador</span>
          <div className="flex items-center gap-2 font-medium">
            <span
              className={`h-2 w-2 rounded-full ${
                dbState.status === 'ready'
                  ? 'bg-emerald-400'
                  : dbState.status === 'error'
                    ? 'bg-rose-400'
                    : 'bg-amber-400 animate-pulse'
              }`}
            />
            <span>
              {dbState.status === 'ready' && 'IndexedDB Ready (fingerboard-db)'}
              {dbState.status === 'loading' && 'Initializing IndexedDB…'}
              {dbState.status === 'error' && 'IndexedDB Error'}
            </span>
          </div>
        </div>

        {dbState.status === 'error' && (
          <div
            role="alert"
            className="rounded-xl border border-rose-800 bg-rose-950/50 p-4 text-sm text-rose-200"
          >
            {dbState.errorMessage}
          </div>
        )}

        <section className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold text-slate-100">Grips Catalog</h2>
            <span className="text-xs text-slate-400">{dbState.grips.length} saved locally</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {dbState.grips.map((grip) => (
              <article
                key={grip.id}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-4 transition-colors hover:border-slate-700"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-medium text-slate-100">{grip.name}</h3>
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-slate-300">
                      {grip.category}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">{grip.description}</p>
                </div>

                <div className="mt-4 flex items-center gap-3 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
                  {grip.edgeMm !== undefined && <span>Edge: {grip.edgeMm} mm</span>}
                  {grip.defaultTargetKg !== undefined && (
                    <span>Target: {grip.defaultTargetKg} kg</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold text-slate-100">Workout Templates</h2>
            <span className="text-xs text-slate-400">{dbState.templates.length} templates</span>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {dbState.templates.map((template) => (
              <article
                key={template.id}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-5"
              >
                <h3 className="font-medium text-slate-100">{template.name}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {template.description}
                </p>

                <ul className="mt-4 space-y-2">
                  {template.exercises.map((exercise) => (
                    <li
                      key={exercise.id}
                      className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-slate-200">
                        {gripNameById.get(exercise.gripId) ?? exercise.gripId}
                      </span>
                      <span className="font-mono text-slate-400">
                        {exercise.sets}×{exercise.repsPerSet} · {exercise.workSeconds}s
                        {exercise.restRepSeconds > 0 ? `/${exercise.restRepSeconds}s` : ''}
                        {exercise.targetKg !== undefined ? ` · ${exercise.targetKg}kg` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <BackupPanel onRestored={loadLocalData} />
      </div>
    </main>
  );
}

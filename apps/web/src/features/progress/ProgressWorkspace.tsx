import { useCallback, useEffect, useState } from 'react';
import {
  type Grip,
  gripsRepo,
  type Pull,
  pullsRepo,
  seedInitialDataIfEmpty,
  type Session,
  sessionsRepo,
  setsRepo,
  templatesRepo,
  type WorkoutSet,
  type WorkoutTemplate,
} from '../../db/index.js';
import {
  clearDemoHistory,
  countDemoSessions,
  generateDemoHistory,
} from './demoGenerator.js';
import { GymRatsCalendar } from './GymRatsCalendar.js';
import { ProgressionCharts } from './ProgressionCharts.js';
import { PrSymmetryPanel } from './PrSymmetryPanel.js';

export interface ProgressWorkspaceProps {
  onDataChanged?: () => void;
}

interface ProgressDataState {
  status: 'loading' | 'ready' | 'error';
  grips: Grip[];
  templates: WorkoutTemplate[];
  sessions: Session[];
  sets: WorkoutSet[];
  pulls: Pull[];
  demoSessionCount: number;
  errorMessage?: string;
}

export function ProgressWorkspace({ onDataChanged }: ProgressWorkspaceProps) {
  const [state, setState] = useState<ProgressDataState>({
    status: 'loading',
    grips: [],
    templates: [],
    sessions: [],
    sets: [],
    pulls: [],
    demoSessionCount: 0,
  });
  const [busyAction, setBusyAction] = useState<'generate' | 'clear' | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      await seedInitialDataIfEmpty();
      const [grips, templates, sessions, sets, pulls, demoSessionCount] = await Promise.all([
        gripsRepo.getAll(),
        templatesRepo.getAll(),
        sessionsRepo.getAll(),
        setsRepo.getAll(),
        pullsRepo.getAll(),
        countDemoSessions(),
      ]);
      setState({
        status: 'ready',
        grips,
        templates,
        sessions,
        sets,
        pulls,
        demoSessionCount,
      });
    } catch (err) {
      setState((prev) => ({
        ...prev,
        status: 'error',
        errorMessage:
          err instanceof Error ? err.message : 'Falha ao carregar histórico de progresso.',
      }));
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleGenerateDemo = async () => {
    setBusyAction('generate');
    setBannerMessage(null);
    try {
      const result = await generateDemoHistory();
      await loadAll();
      onDataChanged?.();
      setBannerMessage(
        `Histórico demo gerado: ${result.sessionsCreated} sessões, ${result.setsCreated} séries e ${result.pullsCreated} puxadas em 5 semanas.`,
      );
    } catch (err) {
      setBannerMessage(
        err instanceof Error ? err.message : 'Erro ao gerar dados demo.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleClearDemo = async () => {
    setBusyAction('clear');
    setBannerMessage(null);
    try {
      const result = await clearDemoHistory();
      await loadAll();
      onDataChanged?.();
      setBannerMessage(
        `Dados demo removidos (${result.sessionsRemoved} sessões). Seus treinos reais foram preservados.`,
      );
    } catch (err) {
      setBannerMessage(
        err instanceof Error ? err.message : 'Erro ao limpar dados demo.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Demo Controls */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Progresso & Consistência
          </h2>
          <p className="text-xs text-slate-400">
            Calendário estilo GymRats, evolução por pega/treino, PRs e simetria E/D — 100% local no IndexedDB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null || state.status === 'loading'}
            onClick={handleGenerateDemo}
            className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busyAction === 'generate'
              ? 'Gerando…'
              : 'Gerar Dados Demo (5 semanas)'}
          </button>

          {state.demoSessionCount > 0 && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleClearDemo}
              className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-900/50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyAction === 'clear'
                ? 'Limpando…'
                : `Limpar Dados Demo (${state.demoSessionCount})`}
            </button>
          )}
        </div>
      </header>

      {bannerMessage && (
        <div
          role="status"
          className="rounded-xl border border-sky-500/30 bg-sky-950/40 px-4 py-2.5 text-xs text-sky-200"
        >
          {bannerMessage}
        </div>
      )}

      {state.status === 'loading' && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
          Carregando histórico local…
        </div>
      )}

      {state.status === 'error' && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-800 bg-rose-950/50 p-5 text-sm text-rose-200"
        >
          {state.errorMessage}
        </div>
      )}

      {state.status === 'ready' && state.sessions.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-8 text-center">
          <h3 className="text-base font-semibold text-slate-100">
            Nenhuma sessão registrada ainda
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
            Complete um treino na aba de sessão ou gere 5 semanas de histórico simulado
            (Treino A e Treino B com sobrecarga progressiva) para explorar o calendário,
            gráficos e simetria E/D.
          </p>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleGenerateDemo}
            className="mt-4 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            Gerar Dados Demo (5 semanas)
          </button>
        </div>
      )}

      {state.status === 'ready' && state.sessions.length > 0 && (
        <>
          <GymRatsCalendar
            sessions={state.sessions}
            sets={state.sets}
            pulls={state.pulls}
            grips={state.grips}
            templates={state.templates}
          />

          <ProgressionCharts
            sessions={state.sessions}
            pulls={state.pulls}
            grips={state.grips}
            templates={state.templates}
          />

          <PrSymmetryPanel grips={state.grips} pulls={state.pulls} />
        </>
      )}
    </div>
  );
}

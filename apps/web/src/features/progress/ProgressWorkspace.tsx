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
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)] px-5 py-4">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[var(--ink-chalk)]">
            Progresso &amp; Consistência
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            Calendário estilo GymRats, evolução por pega/treino, PRs e simetria E/D — 100% local no IndexedDB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null || state.status === 'loading'}
            onClick={handleGenerateDemo}
            className="cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-50"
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
              className="cursor-pointer rounded border border-rose-500/45 bg-rose-500/12 px-3.5 py-2 font-mono text-xs font-semibold tabular-nums text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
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
          className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-xs text-cyan-200"
        >
          {bannerMessage}
        </div>
      )}

      {state.status === 'loading' && (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-instrument)] p-8 text-center text-sm text-[var(--ink-secondary)]">
          Carregando histórico local…
        </div>
      )}

      {state.status === 'error' && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/45 bg-rose-500/10 p-5 text-sm text-rose-200"
        >
          {state.errorMessage}
        </div>
      )}

      {state.status === 'ready' && state.sessions.length === 0 && (
        <div className="rounded-lg border border-dashed border-[var(--border-bezel)] bg-[var(--bg-instrument)] p-8 text-center">
          <h3 className="text-base font-semibold text-[var(--ink-chalk)]">
            Nenhuma sessão registrada ainda
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--ink-secondary)]">
            Complete um treino na aba de sessão ou gere 5 semanas de histórico simulado
            (Treino A e Treino B com sobrecarga progressiva) para explorar o calendário,
            gráficos e simetria E/D.
          </p>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleGenerateDemo}
            className="mt-4 cursor-pointer rounded border border-emerald-500/45 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30"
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

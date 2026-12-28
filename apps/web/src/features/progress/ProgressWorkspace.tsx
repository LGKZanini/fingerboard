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
        `Histórico de exemplo gerado: ${result.sessionsCreated} sessões e ${result.pullsCreated} puxadas em 5 semanas.`,
      );
    } catch (err) {
      setBannerMessage(
        err instanceof Error ? err.message : 'Erro ao gerar dados de exemplo.',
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
        `Dados de exemplo removidos (${result.sessionsRemoved} sessões). Seus treinos reais foram mantidos.`,
      );
    } catch (err) {
      setBannerMessage(
        err instanceof Error ? err.message : 'Erro ao remover dados de exemplo.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
            Progresso e Consistência
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            Frequência mensal, evolução de força por pega, recordes pessoais e simetria entre mãos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null || state.status === 'loading'}
            onClick={handleGenerateDemo}
            className="min-h-[40px] cursor-pointer rounded-sm border border-[var(--border-strong)] bg-[var(--bg-control)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-control-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busyAction === 'generate' ? 'Gerando…' : 'Popular Exemplo (5 sem)'}
          </button>

          {state.demoSessionCount > 0 && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleClearDemo}
              className="min-h-[40px] cursor-pointer rounded-sm border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] px-3.5 py-2 text-xs font-semibold tabular-readout text-[var(--ink-primary)] transition-colors hover:bg-[var(--status-danger)]/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busyAction === 'clear'
                ? 'Limpando…'
                : `Limpar Exemplo (${state.demoSessionCount})`}
            </button>
          )}
        </div>
      </div>

      {bannerMessage && (
        <div
          role="status"
          className="rounded-sm border border-[var(--status-ready)]/45 bg-[var(--status-ready-soft)] px-4 py-2.5 text-xs font-medium text-[var(--ink-primary)]"
        >
          {bannerMessage}
        </div>
      )}

      {state.status === 'loading' && (
        <div className="space-y-4">
          <div className="h-56 animate-pulse rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
          <div className="h-56 animate-pulse rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
        </div>
      )}

      {state.status === 'error' && (
        <div
          role="alert"
          className="rounded-sm border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] p-5 text-sm text-[var(--ink-primary)]"
        >
          {state.errorMessage}
        </div>
      )}

      {state.status === 'ready' && state.sessions.length === 0 && (
        <div className="rounded-sm border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center">
          <h3 className="text-base font-bold text-[var(--ink-primary)]">
            Nenhuma sessão registrada ainda
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--ink-secondary)]">
            Salve sua primeira sessão na aba Ao Vivo ou em Treinos — ou gere 5 semanas de exemplo
            para visualizar o calendário, curvas de força e simetria entre esquerda e direita.
          </p>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleGenerateDemo}
            className="mt-4 min-h-[42px] cursor-pointer rounded-sm bg-[var(--accent-vermilion)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-vermilion-hover)]"
          >
            Gerar Histórico de Exemplo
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

import { useState } from 'react';
import type { RealismConfig, SampleRateHz } from '../lib/realism';
import { AutoProfilesPanel } from './AutoProfilesPanel';
import { MousePullPad } from './MousePullPad';
import { SignalRealismPanel } from './SignalRealismPanel';
import { StepLoadControls } from './StepLoadControls';

export type SimulatorTabId = 'mouse-pad' | 'step-controls' | 'auto-profiles' | 'realism';

interface TabDefinition {
  id: SimulatorTabId;
  label: string;
  issue: string;
}

const TABS: TabDefinition[] = [
  { id: 'mouse-pad', label: 'Mouse Pull Pad', issue: 'Issue #6' },
  { id: 'step-controls', label: 'Step Controls', issue: 'Issue #7' },
  { id: 'auto-profiles', label: 'Auto Profiles', issue: 'Issue #8' },
  { id: 'realism', label: 'Noise & Realism', issue: 'Issue #9' },
];

interface SimulatorWorkspaceTabsProps {
  rawKg: number;
  onRawKgChange: (kg: number) => void;
  realism: RealismConfig;
  driftKg: number;
  framesDropped: number;
  onSampleRateChange: (hz: SampleRateHz) => void;
  onRealismChange: (
    updater: RealismConfig | ((prev: RealismConfig) => RealismConfig),
  ) => void;
  onResetDrift: () => void;
  onDropBurst: (count?: number) => void;
}

export function SimulatorWorkspaceTabs({
  rawKg,
  onRawKgChange,
  realism,
  driftKg,
  framesDropped,
  onSampleRateChange,
  onRealismChange,
  onResetDrift,
  onDropBurst,
}: SimulatorWorkspaceTabsProps) {
  const [activeTab, setActiveTab] = useState<SimulatorTabId>('mouse-pad');
  const currentTab = TABS.find((tab) => tab.id === activeTab) ?? TABS[0];

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Simulator controls">
          {TABS.map((tab) => {
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  isActive
                    ? 'bg-slate-100 text-slate-950 shadow-sm'
                    : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <span className="rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 text-[11px] font-mono text-slate-400">
          {currentTab.issue}
        </span>
      </div>

      <div role="tabpanel" className="mt-4">
        {activeTab === 'mouse-pad' && (
          <MousePullPad rawKg={rawKg} onRawKgChange={onRawKgChange} />
        )}

        {activeTab === 'step-controls' && (
          <StepLoadControls rawKg={rawKg} onRawKgChange={onRawKgChange} />
        )}

        {activeTab === 'auto-profiles' && (
          <AutoProfilesPanel onRawKgChange={onRawKgChange} />
        )}

        {activeTab === 'realism' && (
          <SignalRealismPanel
            realism={realism}
            driftKg={driftKg}
            framesDropped={framesDropped}
            onSampleRateChange={onSampleRateChange}
            onRealismChange={onRealismChange}
            onResetDrift={onResetDrift}
            onDropBurst={onDropBurst}
          />
        )}
      </div>
    </section>
  );
}

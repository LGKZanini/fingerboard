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
}

const TABS: TabDefinition[] = [
  { id: 'mouse-pad', label: 'Mouse Pull Pad' },
  { id: 'step-controls', label: 'Step Controls' },
  { id: 'auto-profiles', label: 'Auto Profiles' },
  { id: 'realism', label: 'Noise & Realism' },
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

  return (
    <section className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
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
                className={`cursor-pointer rounded border px-3 py-1.5 text-xs font-semibold transition ${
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

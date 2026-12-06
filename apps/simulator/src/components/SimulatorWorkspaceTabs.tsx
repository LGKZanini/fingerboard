import { useState } from 'react';
import { MousePullPad } from './MousePullPad';
import { StepLoadControls } from './StepLoadControls';

export type SimulatorTabId = 'mouse-pad' | 'step-controls' | 'auto-profiles' | 'realism';

interface TabDefinition {
  id: SimulatorTabId;
  label: string;
  issue: string;
  description: string;
}

const TABS: TabDefinition[] = [
  {
    id: 'mouse-pad',
    label: 'Mouse Pull Pad',
    issue: 'Issue #6',
    description:
      'Interactive click/hold/drag pull pad with smooth release decay back to 0 kg.',
  },
  {
    id: 'step-controls',
    label: 'Step Controls',
    issue: 'Issue #7',
    description:
      'Progressive load step buttons (+1, +5, +10, -5, -10 kg), 0–150 kg slider, and quick zero.',
  },
  {
    id: 'auto-profiles',
    label: 'Auto Profiles',
    issue: 'Issue #8',
    description:
      'Automated force curves: Peak Pull, Linear Ramp, and Repeaters (7s/3s) with optional fatigue.',
  },
  {
    id: 'realism',
    label: 'Noise & Realism',
    issue: 'Issue #9',
    description:
      'Signal realism controls: 40/80 Hz sampling, Gaussian noise, zero drift, and packet drop simulation.',
  },
];

interface SimulatorWorkspaceTabsProps {
  rawKg: number;
  onRawKgChange: (kg: number) => void;
}

export function SimulatorWorkspaceTabs({
  rawKg,
  onRawKgChange,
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

        {(activeTab === 'auto-profiles' || activeTab === 'realism') && (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/60 p-5">
            <h3 className="text-sm font-semibold text-slate-200">
              {currentTab.label}
            </h3>
            <p className="mt-1 text-xs text-slate-400">{currentTab.description}</p>
          </div>
        )}
      </div>
    </section>
  );
}

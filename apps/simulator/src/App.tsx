import { CommandLogPanel } from './components/CommandLogPanel';
import { LoadReadoutCard } from './components/LoadReadoutCard';
import { SimulatorWorkspaceTabs } from './components/SimulatorWorkspaceTabs';
import { StatusBar } from './components/StatusBar';
import { useSimulatorTransport } from './lib/simulatorTransport';

export function App() {
  const {
    connectionStatus,
    statusMessage,
    streaming,
    sleeping,
    sampleRateHz,
    rawKg,
    driftKg,
    tareOffsetKg,
    netKg,
    framesSent,
    framesDropped,
    realism,
    commandLog,
    connect,
    disconnect,
    sendLocalCommand,
    clearCommandLog,
    setRawKg,
    setSampleRateHz,
    setRealism,
    resetDrift,
    triggerDropBurst,
  } = useSimulatorTransport();

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <StatusBar
          connectionStatus={connectionStatus}
          statusMessage={statusMessage}
          streaming={streaming}
          sleeping={sleeping}
          sampleRateHz={sampleRateHz}
          framesSent={framesSent}
          onConnect={connect}
          onDisconnect={disconnect}
        />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-7">
            <LoadReadoutCard
              netKg={netKg}
              rawKg={rawKg}
              tareOffsetKg={tareOffsetKg}
              streaming={streaming}
              sleeping={sleeping}
              onCommand={sendLocalCommand}
            />

            <SimulatorWorkspaceTabs
              rawKg={rawKg}
              onRawKgChange={setRawKg}
              realism={realism}
              driftKg={driftKg}
              framesDropped={framesDropped}
              onSampleRateChange={setSampleRateHz}
              onRealismChange={setRealism}
              onResetDrift={resetDrift}
              onDropBurst={triggerDropBurst}
            />
          </div>

          <div className="lg:col-span-5">
            <CommandLogPanel
              entries={commandLog}
              onClear={clearCommandLog}
            />
          </div>
        </div>
      </div>
    </main>
  );
}

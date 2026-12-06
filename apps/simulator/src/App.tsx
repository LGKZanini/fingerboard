import { BLE_DEVICE_NAME, BLE_SERVICE_UUID, PROTOCOL_VERSION } from '@fingerboard/protocol';

export function App() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-lg">
        <h1 className="text-xl font-semibold tracking-tight">Fingerboard Simulator</h1>
        <p className="mt-2 text-sm text-slate-400">
          Protocol v{PROTOCOL_VERSION} · Emulating: {BLE_DEVICE_NAME}
        </p>
        <p className="mt-1 text-xs font-mono text-slate-500 break-all">
          Service UUID: {BLE_SERVICE_UUID}
        </p>
      </div>
    </main>
  );
}

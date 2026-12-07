# Fingerboard Architecture

> Interactive dark telemetry diagrams: [`architecture-diagram.html`](./architecture-diagram.html)

**Flow Color Key:**
- **Cyan (`#22d3ee`)** — 10B Force Data (`40/80 Hz`)
- **Amber (`#f59e0b`)** — Control Opcodes (`0x64`–`0x6E`)
- **Emerald (`#10b981`)** — DSP Pipeline (`SignalFilter → PullDetector`)
- **Violet (`#a78bfa`)** — Direct BLE (`Progressor_300kg`) & `IndexedDB` (`fingerboard-db v1`)

---

## 1. 3-Service System Map

```mermaid
flowchart LR
  classDef dataNode fill:#0b0f15,stroke:#22d3ee,stroke-width:2px,color:#f1f5f9
  classDef dspNode fill:#0b0f15,stroke:#10b981,stroke-width:2px,color:#f1f5f9
  classDef bleNode fill:#0b0f15,stroke:#a78bfa,stroke-width:2px,color:#f1f5f9

  SIM["apps/simulator :5174<br/>40/80 Hz · Noise · Drift · Drop"]:::dataNode
  ESP["ESP32-C3 + HX711<br/>Progressor_300kg · 7e4e1701-..."]:::bleNode
  SS["services/signal-service :8787<br/>GET /health · /ws/source · /ws/client"]:::dspNode
  DSP["@fingerboard/dsp<br/>SignalFilter -> PullDetector"]:::dspNode
  WEB["apps/web :5173<br/>signalClient · WebBluetooth"]:::dataNode
  IDB[("IndexedDB<br/>fingerboard-db v1")]:::bleNode

  SIM -- "WS /ws/source (10B @ 40/80Hz)" --> SS
  SS -. "WS /ws/source (1B 0x64-0x6E)" .-> SIM
  SS --- DSP
  SS -- "WS /ws/client (JSON sample)" --> WEB
  SS -- "WS /ws/client (PullEvents)" --> WEB
  WEB -. "WS /ws/client (JSON cmd/cfg)" .-> SS
  ESP -- "BLE NOTIFY 7e4e1702 (10B)" --> WEB
  WEB -. "BLE WRITE 7e4e1703 (0x64-0x6E)" .-> ESP
  WEB --> IDB

  linkStyle 0,3 stroke:#22d3ee,stroke-width:2.5px
  linkStyle 1,5,7 stroke:#f59e0b,stroke-width:2px,stroke-dasharray:5 4
  linkStyle 2,4 stroke:#10b981,stroke-width:2.5px
  linkStyle 6,8 stroke:#a78bfa,stroke-width:2.5px
```

- `apps/simulator` (`:5174`) → `ws://localhost:8787/ws/source` (`10B` binary frames)
- `services/signal-service` (`127.0.0.1:8787`) → `GET /health`, `/ws/source`, `/ws/client` (`64 KB` max)
- `apps/web` (`:5173`) → `/ws/client` or `WebBluetoothForceSource` → `IndexedDB` (`grips`, `workoutTemplates`, `sessions`, `sets`, `pulls`)

---

## 2. DSP & Pull Detection Pipeline

```mermaid
flowchart LR
  classDef dataNode fill:#0b0f15,stroke:#22d3ee,stroke-width:2px,color:#f1f5f9
  classDef dspNode fill:#0b0f15,stroke:#10b981,stroke-width:2px,color:#f1f5f9

  RAW["10B Raw Frame<br/>tryDecodeForceSample()"]:::dataNode
  FLT["SignalFilter<br/>EMA α=0.3 / MA-5"]:::dspNode
  DET["PullDetector<br/>Start >2kg · End <1kg · 150ms · Min 300ms"]:::dspNode
  MET["Peak & Seq<br/>activePeakKg · seq"]:::dspNode
  OUT["/ws/client JSON<br/>ProcessedForceSample + PullDetectorEvent"]:::dataNode

  RAW --> FLT --> DET --> MET --> OUT

  linkStyle 0,3 stroke:#22d3ee,stroke-width:2.5px
  linkStyle 1,2 stroke:#10b981,stroke-width:2.5px
```

---

## 3. 10-Byte Little-Endian Frame & Opcodes

```mermaid
flowchart LR
  classDef hdr fill:#0b0f15,stroke:#f59e0b,stroke-width:2px,color:#f1f5f9
  classDef len fill:#0b0f15,stroke:#10b981,stroke-width:2px,color:#f1f5f9
  classDef kg fill:#0b0f15,stroke:#22d3ee,stroke-width:2px,color:#f1f5f9
  classDef ts fill:#0b0f15,stroke:#a78bfa,stroke-width:2px,color:#f1f5f9

  B0["[0] uint8<br/>0x01 HDR"]:::hdr --- B1["[1] uint8<br/>0x08 LEN"]:::len --- B2["[2..5] float32 LE<br/>kg"]:::kg --- B6["[6..9] uint32 LE<br/>timestampUs"]:::ts
```

- `0x64` **TARE**: `scale.tare(10)` / `tareOffsetKg = rawKg + driftKg`
- `0x65` **START**: `streaming = true`, resets `measurementStartUs`
- `0x66` **STOP**: `streaming = false`
- `0x6E` **SLEEP**: `GPIO3` HIGH hold, `GPIO1` LOW wake → Deep Sleep

---

## 4. Connection & DSP Reset State Machine

```mermaid
stateDiagram-v2
  [*] --> disconnected
  disconnected --> connecting: connect() / requestDevice()
  connecting --> connected: WS open / GATT notify
  connecting --> disconnected: error / cancel
  connected --> streaming: 0x65 START / first 10B frame
  streaming --> connected: 0x66 STOP
  connected --> disconnected: disconnect() / close
  streaming --> disconnected: 0x6E SLEEP / close -> resetSourceSessionState()
```

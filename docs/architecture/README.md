# Fingerboard Platform Architecture

Technical architecture of the 3-service Fingerboard climbing dynamometer platform and its Tindeq Progressor-compatible BLE binary protocol.

> **Interactive Visual Diagrams:** Open [`architecture-diagram.html`](./architecture-diagram.html) in any modern browser for an interactive dark sports-telemetry diagram suite with a live 10-byte little-endian BLE packet inspector and path highlighter.

---

## 1. 3-Service Platform Topology

The platform separates hardware/simulation ingestion (`apps/simulator` or ESP32-C3 BLE), real-time DSP processing (`services/signal-service`), and athlete training UI + local persistence (`apps/web`).

```mermaid
flowchart LR
  subgraph HW["Hardware / Source Layer"]
    ESP["ESP32-C3 + HX711<br/>BLE: Progressor_300kg<br/>Service 7e4e1701-..."]
    SIM["apps/simulator :5174<br/>40/80 Hz Noise, Drift, Drop<br/>simulatorTransport.ts"]
  end

  subgraph SVC["Signal Processing Layer"]
    SS["services/signal-service :8787<br/>GET /health<br/>WS /ws/source & /ws/client"]
    DSP["@fingerboard/dsp<br/>SignalFilter -> PullDetector"]
    SS --- DSP
  end

  subgraph WEB["Client & Persistence Layer"]
    APP["apps/web :5173<br/>signalClient.ts<br/>WebBluetoothForceSource"]
    IDB[("IndexedDB<br/>fingerboard-db v1<br/>grips, workoutTemplates,<br/>sessions, sets, pulls")]
    APP --> IDB
  end

  SIM -- "WS /ws/source<br/>10B binary frames (40/80 Hz)<br/>JSON hello/state" --> SS
  SS -. "WS /ws/source<br/>1B binary cmd (0x64-0x6E)" .-> SIM
  SS -- "WS /ws/client<br/>JSON status, sample, pull events" --> APP
  APP -. "WS /ws/client<br/>JSON command, config, ping" .-> SS
  ESP -- "BLE GATT NOTIFY<br/>7e4e1702-... (10B frames)" --> APP
  APP -. "BLE GATT WRITE<br/>7e4e1703-... (0x64-0x6E)" .-> ESP
```

### Service & Endpoint Reference

| Component | Port / Transport | Endpoints / UUIDs | Primary Role |
|---|---|---|---|
| **ESP32-C3 Firmware** | BLE GATT (`Progressor_300kg`) | Service `7e4e1701-1ea6-40c9-9dcc-13d34ffead57` | Samples HX711 (`GPIO4`/`GPIO3`) at ~40 Hz (`25 ms`), notifies 10B frames |
| **Simulator** (`apps/simulator`) | Vite `:5174` → WS client | Connects to `ws://localhost:8787/ws/source` | Generates 40/80 Hz synthetic load with Gaussian noise, drift, and packet drops |
| **Signal Service** (`services/signal-service`) | HTTP + WS `127.0.0.1:8787` | `GET /health`, `/ws/source`, `/ws/client` | Decodes 10B frames, runs `SignalFilter` + `PullDetector`, fans out to clients |
| **Web App** (`apps/web`) | Vite `:5173` + Browser | `ws://localhost:8787/ws/client` or Web Bluetooth | Live telemetry HUD, workout runner, and offline `IndexedDB` (`fingerboard-db` v1) |

---

## 2. Real-Time Telemetry & Reverse Control Sequence

Force samples stream at 40 Hz or 80 Hz from the active source into `signal-service`, pass through `SignalFilter` and `PullDetector`, and fan out as JSON `ProcessedForceSample` and pull lifecycle events to all connected `/ws/client` subscribers. Control commands (`0x64`–`0x6E`) travel in reverse from the web client through `signal-service` as 1-byte binary WebSocket frames.

```mermaid
sequenceDiagram
  autonumber
  participant Sim as apps/simulator (:5174)
  participant WS as signal-service (:8787)
  participant Filter as SignalFilter
  participant Pull as PullDetector
  participant Web as apps/web (:5173)

  Web->>WS: Connect WS /ws/client
  WS-->>Web: JSON { type: "status", state, source, protocolVersion, dspVersion }

  Sim->>WS: Connect WS /ws/source (binaryType: arraybuffer)
  WS-->>Web: Broadcast JSON { type: "status", state: "connected" }

  Web->>WS: JSON { type: "command", cmd: 0x65 } (START)
  WS->>Sim: Binary 1B frame [0x65]
  Note over Sim: streaming = true

  loop Every 25 ms (40 Hz) or 12.5 ms (80 Hz)
    Sim->>WS: Binary 10B frame [0x01, 0x08, float32 kg, uint32 timestampUs]
    WS->>Filter: process({ kg, timestampUs })
    Filter-->>WS: { rawKg, filteredKg, timestampUs }
    WS->>Pull: process(filtered)
    Pull-->>WS: PullDetectorEvent[] (start / update / end / discarded)
    WS-->>Web: JSON { type: "sample", sample: ProcessedForceSample }
    opt Pull event emitted
      WS-->>Web: JSON PullDetectorEvent
    end
  end

  Web->>WS: JSON { type: "command", cmd: 0x64 } (TARE)
  WS->>Sim: Binary 1B frame [0x64]
  Note over Sim: tareOffsetKg = rawKg + driftKg

  Web->>WS: JSON { type: "command", cmd: 0x66 } (STOP)
  WS->>Sim: Binary 1B frame [0x66]
```

---

## 3. 10-Byte Little-Endian Binary Frame & BLE Opcodes

Both the ESP32-C3 firmware (`sendForceSample` in `src/main.cpp`) and `@fingerboard/protocol` (`encodeForceSample` / `decodeForceSample` in `packages/protocol/src/codec.ts`) use the same fixed 10-byte little-endian wire format:

```mermaid
flowchart LR
  B0["Byte 0<br/>uint8<br/>0x01<br/>FRAME_HEADER_WEIGHT"]
  B1["Byte 1<br/>uint8<br/>0x08<br/>FRAME_PAYLOAD_LENGTH"]
  B25["Bytes 2..5<br/>float32 LE<br/>kg<br/>Force in kilograms"]
  B69["Bytes 6..9<br/>uint32 LE<br/>timestampUs<br/>Microseconds since START"]

  B0 --- B1 --- B25 --- B69
```

### Wire Format Breakdown

| Byte Offset | Size | Type (Endianness) | Constant / Field | Value / Description |
|---|---|---|---|---|
| `0` | 1 B | `uint8` | `FRAME_HEADER_WEIGHT` | `0x01` (Weight sample frame identifier) |
| `1` | 1 B | `uint8` | `FRAME_PAYLOAD_LENGTH` | `0x08` (Payload length = 8 bytes) |
| `2..5` | 4 B | `float32` (Little-Endian) | `kg` | Measured force in kilograms (`Number.isFinite(kg)` required) |
| `6..9` | 4 B | `uint32` (Little-Endian) | `timestampUs` | Elapsed microseconds (`micros() - measurementStartUs` on ESP32-C3) |

### BLE Control Opcodes (`7e4e1703-1ea6-40c9-9dcc-13d34ffead57`)

| Opcode | Name | Payload | Firmware Behavior (`src/main.cpp`) | Simulator Behavior (`simulatorTransport.ts`) |
|---|---|---|---|---|
| `0x64` | `TARE` | 1 byte `[0x64]` | Runs `scale.tare(10)` on HX711 | Sets `tareOffsetKg = rawKg + driftKg`, wakes from sleep |
| `0x65` | `START` | 1 byte `[0x65]` | Sets `streamingEnabled = true`, resets `measurementStartUs = micros()` | Sets `streaming = true`, `sleeping = false` |
| `0x66` | `STOP` | 1 byte `[0x66]` | Sets `streamingEnabled = false` | Sets `streaming = false` |
| `0x6E` | `SLEEP` | 1 byte `[0x6E]` | Holds `GPIO3` (`PD_SCK`) HIGH, enables `GPIO1` LOW wake, enters Deep Sleep | Sets `streaming = false`, `sleeping = true` |

---

## 4. Source Switching & Disconnect / Reset State Transitions

The web application supports two independent telemetry paths—**Signal Service WebSocket** (`apps/web/src/lib/signalClient.ts`) and direct **Web Bluetooth** (`packages/protocol/src/webBluetooth.ts`)—while `signal-service` enforces a single active `/ws/source` session and resets DSP state on disconnect or replacement.

```mermaid
stateDiagram-v2
  [*] --> Disconnected

  state "ConnectionState (Protocol)" as Conn {
    Disconnected --> Connecting: connect() / requestDevice()
    Connecting --> Connected: WS open or GATT startNotifications()
    Connecting --> Disconnected: Error / user cancel
    Connected --> Streaming: 0x65 START or first 10B sample
    Streaming --> Connected: 0x66 STOP
    Connected --> Disconnected: disconnect() / gattserverdisconnected
    Streaming --> Disconnected: disconnect() / WS close / 0x6E SLEEP
  }

  state "Source Switch & DSP Reset (signal-service)" as Reset {
    [*] --> NoSource
    NoSource --> ActiveSource: /ws/source connect
    ActiveSource --> ActiveSource: New /ws/source replaces prior (close 1000) + resetSourceSessionState()
    ActiveSource --> NoSource: /ws/source close -> flush PullDetector, reset SignalFilter, broadcast status
  }
```

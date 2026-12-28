# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

A climber training finger strength with a DIY 300 kg BLE dynamometer (`Progressor_300kg`, Tindeq Progressor protocol) and physical climbing holds (e.g., 20mm half crimp, pinch block, open hand). Primary usage happens on an iPhone inside the Bluefy Web BLE Browser propped 1–2 meters away on the gym floor or bench with chalky hands, plus occasional desktop review and simulator use on macOS Chrome.

## Product Purpose

Deliver real-time force telemetry, structured unilateral and bilateral finger-strength workouts, and local progression tracking directly in the browser—without requiring any backend server or paid mobile developer license. Success means glancing at the phone from 1–2 meters away mid-pull to hit and hold a target load (such as 25 kg for 20s per hand in Half Crimp), operating controls effortlessly with chalky fingers, and trusting that every pull and session is saved locally.

## Positioning

A standalone, zero-backend climbing dynamometer trainer that runs BLE acquisition, signal filtering, pull detection (`@fingerboard/dsp`), guided protocols, and IndexedDB persistence entirely on-device—working offline after load on iOS (via Bluefy) and desktop/Android Chrome while preserving compatibility with a future remote signal/sync backend.

## Operating Context

- Real training floor: iPhone propped 1–2 meters away under bright gym lighting or daylight; hands covered in climbing chalk; short rest intervals between unilateral Left/Right hangs.
- Real protocols in active use: unilateral isometric holds (e.g., Half Crimp at 25 kg for 20s per side), Max Pull strength tests, and Repeaters (e.g., 7s work / 3s rest), alongside free live monitoring.
- Local-first persistence: IndexedDB (`fingerboard-db`) with JSON Export/Share/Copy and Import backup for transferring or safeguarding history across devices.
- Future evolution: Gateway/Simulator WebSocket mode stays available on `localhost` for development and future cloud service sync, without cluttering the climber-facing mobile experience.

## Capabilities and Constraints

- Existing stack: React 19, Vite 6, TypeScript, Tailwind CSS v4, Canvas 2D 60 fps live force chart, IndexedDB repositories, `@fingerboard/protocol` (Web Bluetooth + Bluefy fallbacks), `@fingerboard/dsp` (`SignalFilter` + `PullDetector`).
- Hosted statically on GitHub Pages (`https://lgkzanini.github.io/fingerboard/`).
- Copy and terminology: clean Portuguese climbing terminology for all user-facing controls and labels—no raw BLE hex opcodes (`0x64`, `0x65`, `0x66`), DSP internal names (`Signal Service DSP`), or database plumbing (`IndexedDB: fingerboard-db`) exposed as primary UI chrome.
- Presets: preserve existing default grips and workout templates while incorporating the user's active unilateral Half Crimp protocol (25 kg × 20s per hand).
- All existing unit tests (104+ tests across protocol, DSP, DB, backup, runners, progress, and local signal bus) and TypeScript checks must continue to pass.

## Brand Commitments

- Name: Fingerboard Monitor (Portuguese UI).
- Explicit user direction: replace the current "vibe-coded" dark neon prototype aesthetic with an elegant, cohesive, genuinely crafted climbing training interface.

## Evidence on Hand

- Live firmware and calibrated hardware (`Progressor_300kg`, 10–80 Hz BLE stream) in `src/main.cpp`.
- Complete working frontend in `apps/web/src/` covering four sections: Ao Vivo (Live Monitor + 60 fps force curve + detected pulls), Treinos (Max Pull & Repeaters runners, Workout Builder, Grip Catalog), Progresso (Calendar, Progression Charts, PR & L/R Symmetry, Demo History generator), and Backup / Dados (JSON export/share/copy/import).
- No marketing testimonials, external cloud accounts, or third-party integrations exist—do not fabricate any.

## Product Principles

1. **Glanceable from the floor:** The active force reading, target zone status, and hold timer must be legible from 1–2 meters away without squinting.
2. **Chalk-proof ergonomics:** Primary actions (Connect, Tare, Start/Pause, Switch Hand, Save) must be large, unmistakable, and reachable with one thumb on mobile.
3. **Climber language, not firmware logs:** Translate hardware/protocol details into calm climbing feedback; keep technical diagnostics quiet or tucked away.
4. **Live and guided workflows as equals:** Moving between free live pulling and a structured unilateral timer should take one tap without losing BLE connection.
5. **Trustworthy local data:** Make session saving, backup, and left/right progression clarity feel solid and permanent even without a cloud backend.

## Accessibility & Inclusion

- High contrast under gym overhead lighting and daylight glare; tabular numerals for all changing force, timer, and rate values; touch targets >= 44px for mobile controls; respect `prefers-reduced-motion`.

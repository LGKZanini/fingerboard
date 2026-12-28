---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: []
---

# Surface Brief — Fingerboard Monitor (`apps/web/src/App.tsx`)

- **Mode:** Operate
- **Scope:** Full web application shell and all four workspaces (Ao Vivo, Treinos + Max Pull/Repeaters runners, Progresso, Backup / Dados), mobile-first for iPhone (Bluefy, 390px) propped 1–2 m away with chalky hands, scaling cleanly to desktop (1440px).
- **Audience & Task:** Climber connecting directly via BLE to `Progressor_300kg` to monitor live force, execute unilateral/bilateral isometric holds (including Half Crimp 25 kg × 20s per side), and track session consistency and L/R symmetry locally.
- **Constraints:** Clean Portuguese climbing copy (zero hex opcodes or DB/DSP plumbing in primary UI); preserve all existing IndexedDB repositories, BLE/WS logic, and 104+ tests.

## Direction contract

THESIS: An IFSC World Cup climbing competition board brought to personal finger-strength training—monumental 1.5m-readable tabular force and hold timing on matte obsidian-slate, refusing the incumbent cyber-neon dark dashboard of rainbow translucent pills, hex opcodes, and nested cards.

OWN-WORLD: Matte arena obsidian (`#111317`) ground, structural broadcast bar (`#191C22`), hairline graphite dividers (`#282D37`), titanium-chalk primary ink (`#F3F4F6`), muted ash secondary (`#9CA3AF`), competition vermilion (`#E04826`) reserved strictly for primary Start/Active effort, and IFSC Zone gold (`#E5A91A`) strictly for target reached/hold confirmation. Typography: self-hosted `Barlow` (UI) and `Barlow Semi Condensed` (monumental tabular kg/timer), zero monospace costume on prose or labels.

STORY: The climber opens the app on the gym floor, connects the scale with one thumb tap, reads live kg against the 25 kg target from 1.5 m away, launches their unilateral Half Crimp 25 kg × 20s timer or free pulls, and immediately sees every completed pull stamped on a clean Zone/Top attempt strip before saving locally.

FIRST VIEWPORT: Flush structural top broadcast bar (wordmark + BLE status + single primary Conectar/Tarar action + clean 4-tab nav; mobile bottom tab bar for thumb reach). Immediately below, full-bleed Live Arena Stage: left/top monumental live force readout (`kg`, target delta, active TUT timer) paired with a crisp quick-launch strip for Half Crimp 25 kg × 20s, above the full-width 60 fps force chart with a bold Zone-gold 25 kg datum line, followed by the IFSC-style Zone/Top horizontal attempt strip of session pulls.

FORM: IFSC Competition Wall Board (candidate 3 of 7 grounded operate directions, code-led), `seed:9540050028804b96`.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

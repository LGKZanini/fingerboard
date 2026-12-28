---
name: Fingerboard Monitor
description: Daylight matte chalk-and-graphite IFSC competition wall board brought to personal BLE finger-strength training — monumental 1.5m-readable tabular telemetry on warm limestone-chalk surfaces with editorial studio climbing grip photography.
colors:
  accent-vermilion: "#c93b1b"
  accent-vermilion-hover: "#a82e12"
  accent-vermilion-soft: "rgba(201, 59, 27, 0.12)"
  trace-vermilion: "#c93b1b"
  zone-gold: "#e5a91a"
  zone-gold-text: "#8c5a00"
  zone-gold-soft: "rgba(229, 169, 26, 0.16)"
  zone-gold-ink: "#14171d"
  status-ready: "#167042"
  status-ready-soft: "rgba(22, 112, 66, 0.12)"
  status-danger: "#b92c2c"
  status-danger-soft: "rgba(185, 44, 44, 0.11)"
  bg-arena: "#f3f2ee"
  bg-bar: "#ffffff"
  bg-surface: "#ffffff"
  bg-recessed: "#e8e5dd"
  bg-control: "#ffffff"
  bg-control-hover: "#f3f2ee"
  bg-track: "#d4d0c6"
  border-hairline: "#dad7ce"
  border-strong: "#beb9ae"
  ink-primary: "#14171d"
  ink-secondary: "#49505f"
  ink-muted: "#5d6576"
  ink-on-accent: "#ffffff"
typography:
  display:
    fontFamily: "Barlow Semi Condensed, Barlow, system-ui, sans-serif"
    fontSize: "6rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.025em"
    fontFeature: '"tnum"'
  headline:
    fontFamily: "Barlow Semi Condensed, Barlow, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "0em"
    fontFeature: '"tnum"'
  title:
    fontFamily: "Barlow, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Barlow, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Barlow, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.05em"
rounded:
  xs: "2px"
  sm: "4px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  3xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent-vermilion}"
    textColor: "{colors.ink-on-accent}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.accent-vermilion-hover}"
    textColor: "{colors.ink-on-accent}"
  button-zone:
    backgroundColor: "{colors.zone-gold}"
    textColor: "{colors.zone-gold-ink}"
    rounded: "{rounded.sm}"
    padding: "10px 20px"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.bg-control}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.sm}"
    padding: "8px 14px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.bg-control-hover}"
    textColor: "{colors.ink-primary}"
  button-danger:
    backgroundColor: "{colors.status-danger-soft}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.sm}"
    padding: "8px 14px"
    height: "44px"
  card-board:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.sm}"
    padding: "20px"
  input-field:
    backgroundColor: "{colors.bg-recessed}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
    height: "44px"
  badge-zone:
    backgroundColor: "{colors.zone-gold}"
    textColor: "{colors.zone-gold-ink}"
    rounded: "{rounded.xs}"
    padding: "2px 8px"
  badge-neutral:
    backgroundColor: "{colors.bg-control}"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.xs}"
    padding: "2px 8px"
  nav-bar:
    backgroundColor: "{colors.bg-bar}"
    textColor: "{colors.ink-primary}"
    padding: "8px 24px"
  attempt-slot:
    backgroundColor: "{colors.bg-recessed}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.sm}"
    padding: "12px"
    height: "104px"
---

# Design System: Fingerboard Monitor

## Overview

**Creative North Star: "The IFSC Competition Wall Board"**

Fingerboard Monitor treats personal BLE finger-strength training like an international climbing World Cup scoreboard mounted above the mats. Every surface is built for a climber glancing at an iPhone propped 1.5–2 meters away on a chalky gym floor under overhead lighting: monumental tabular force and time-under-tension numerals occupy the foreground on calm, low-glare matte obsidian-slate, while hardware connectivity and local data persistence stay quiet and deterministic.

The aesthetic deliberately rejects the generic dark-neon fitness dashboard—no rainbow translucent pills, no blurred glassmorphism, no glowing card borders, no raw BLE hex opcodes or database plumbing, and no monospace font costume. Structure comes from razor-crisp 1px graphite hairlines, tightly stepped dark slate tones, and two disciplined competition accents: vermilion for live effort and commit actions, and IFSC Zone gold strictly for target confirmation, datum lines, and personal-record stamps.

**Key Characteristics:**
- **1.5m-Legible Broadcast Scale:** Live force (`kg`) and hold/countdown timers (`s`) render up to 96px in extra-bold condensed tabular numerals so target hits register from across the hangboard mat.
- **Chalk-Proof Ergonomics:** Primary workflow actions (Connect, Tare, Start/Pause, Save, Quick Unilateral Timer) present generous 44px–48px touch targets and a thumb-reachable mobile bottom tab bar.
- **Strict Two-Accent Discipline:** Vermilion drives active effort and primary commits; IFSC Zone gold signals target lock, datum thresholds, PRs, and keyboard focus—never competing for the same signal.
- **Matte Architectural Flatness:** Four close obsidian-slate strata and 1px hairline partitions replace drop shadows and decorative cards, keeping visual noise near zero during 60 fps force plotting.
- **Native Climber Voice:** All UI copy speaks concise Portuguese climbing terminology with custom 24px stroke SVG glyphs and zero firmware or storage jargon.

## Colors

A disciplined matte obsidian-slate palette anchored by two high-legibility competition accents and two quiet functional status tones, calibrated for overhead gym glare and WCAG AA contrast.

### Primary
- **Competition Vermilion** (`#c93b1b`): Primary commit and active-action CTA background (`Conectar`, `Iniciar Treino`, `Salvar Sessão`, `Iniciar Timer` in guided runners, `Novo Treino`, `Nova Pega`, `Exportar Backup`), text selection highlight, and active mobile bottom-tab indicator bar. Deepened from the direction brief's `#E04826` during implementation to hold WCAG AA (>= 4.5:1) contrast under pure white button text.
- **Competition Vermilion Deep** (`#b33215`): Hover state for solid vermilion CTAs.
- **Live Trace Vermilion** (`#e44e2b`): High-visibility signal vermilion reserved for live telemetry elements that do not carry white body text—the 60 fps force curve stroke, active pulling time-under-tension readout and dot, load-zone bar fill prior to target, desktop active navigation underline, and text caret.
- **Vermilion Wash** (`rgba(201, 59, 27, 0.16)`): Subtle status-badge tint shown while actively pulling below the target load.

### Secondary
- **IFSC Zone Gold** (`#e5a91a`): Dedicated target-reached and competition-stamp signal—live force numeral shift when load crosses the target (`>= targetKg`), 25 kg dashed datum line and peak marker on the 60 fps chart, load-zone bar datum notch and locked fill, `Na meta` / `Meta` / `PR` stamps, trained calendar day checkmarks, active unilateral quick-launch CTA on the Live Arena stage, and global `:focus-visible` keyboard ring.
- **Zone Gold Wash** (`rgba(229, 169, 26, 0.14)`): Quiet translucent gold backdrop for the unilateral timer launcher icon well and the above-target region of the load-zone bar.
- **Obsidian on Gold** (`#111317`): High-contrast dark ink paired unconditionally with solid Zone Gold surfaces (`Meta` badges, `PR` chips, Zone Gold quick-launch CTA).

### Tertiary
- **Arena Ready Green** (`#2eae6b`): Calm confirmation accent for live BLE connection indicator dot, balanced left/right symmetry (>= 95%), positive progression deltas, and "Pronto" rest completion.
- **Ready Green Wash** (`rgba(46, 174, 107, 0.14)`): Tinted fill for saved-session and backup-export confirmation banners and positive delta badges.
- **Fault Crimson** (`#c93c3c`): Destructive and warning signal for disconnect action borders, irreversible backup restore confirmation CTA, low L/R symmetry (< 88%), negative progression deltas, and validation alerts.
- **Fault Crimson Wash** (`rgba(201, 60, 60, 0.16)`): Background fill for error banners, active disconnect button, and destructive remove/clear controls.

### Neutral
- **Recessed Track Charcoal** (`#0d0f13`): Deepest matte recess for the 60 fps force canvas, SVG progression chart plot, numeric/text inputs and selects, segmented control wells, waiting attempt slots, and scrollbar track.
- **Arena Obsidian** (`#111317`): Primary full-bleed application ground.
- **Board Panel Slate** (`#161920`): Elevated board surface for the 3-bay live scoreboard, workout protocol cards, PR symmetry cards, runner boards, and modal panel.
- **Broadcast Bar Slate** (`#191c22`): Structural chrome ground for the sticky top broadcast bar, mobile sticky bottom navigation bar, and browser `theme-color`.
- **Control Graphite** (`#21252e`): Secondary interactive button fill, active segmented-control option, neutral status/category chips, and unfilled load-zone progress track.
- **Control Graphite Hover** (`#2a303c`): Hover state for secondary graphite controls.
- **Hairline Graphite** (`#252a34`): Universal 1px structural divider across scoreboard bays, section boundaries, card borders, and table rows (tuned slightly tighter than the brief's `#282D37` to stay crisp against `#161920`).
- **Strong Graphite** (`#373f4e`): 1px interactive border for secondary buttons, form fields, hovered cards, active stepper group, and scrollbar thumb.
- **Titanium Chalk** (`#f3f4f6`): Primary ink for headings, monumental idle numerals, active tabs, and primary control labels.
- **Chalk Ash** (`#a6aebc`): Secondary ink for field labels, descriptions, inactive tabs, and telemetry subtitles (lightened from the brief's `#9CA3AF` for daylight glare legibility).
- **Muted Slate Ink** (`#8b95a7`): Quiet ink for unit suffixes (`kg`, `s`, `kg/s`), chart axis ticks, timestamps, placeholders, and disabled button text.
- **Pure White** (`#ffffff`): Crisp high-contrast text reserved exclusively for solid Competition Vermilion and Fault Crimson buttons and text selection.

### Named Rules
**The Two-Voice Arena Rule.** Competition Vermilion owns active effort and primary commits; IFSC Zone Gold owns target confirmation, datum lines, and personal records. Never mix them in the same badge or assign gold to generic secondary buttons.

**The Obsidian-on-Gold Rule.** Solid IFSC Zone Gold (`#e5a91a`) always carries Obsidian ink (`#111317`) and never pure white text; solid Competition Vermilion (`#c93b1b`) always carries pure white (`#ffffff`) text to preserve WCAG AA contrast under gym glare.

**The Dual-Vermilion Split Rule.** Use deeper Competition Vermilion (`#c93b1b`) whenever vermilion fills a button behind white text, and use brighter Live Trace Vermilion (`#e44e2b`) for 2.5px chart strokes, active timer numerals, and hairline nav indicators where contrast is measured against matte obsidian.

## Typography

**Display Font:** `Barlow Semi Condensed` (self-hosted WOFF2 weights 600, 700, 800; `latin` + `latin-ext`), falling back to `Barlow`, `system-ui`, `sans-serif`.
**Body Font:** `Barlow` (self-hosted WOFF2 weights 400, 500, 600, 700; `latin` + `latin-ext`), falling back to `system-ui`, `-apple-system`, `BlinkMacSystemFont`, `Segoe UI`, `sans-serif`.
**Label/Mono Font:** None distinct—no monospace font is loaded or used anywhere. Tabular figure alignment is achieved natively through `font-variant-numeric: tabular-nums`.

**Character:** Industrial competition broadcast typography engineered for zero horizontal jitter at 60 Hz. Condensed extra-bold numerals pack monumental legibility into narrow mobile viewports, while standard-width `Barlow` keeps Portuguese UI copy, workout descriptions, and control labels calm and compact.

### Hierarchy
- **Display** (800, `6rem` / `96px` on `lg`, `4.5rem` / `72px` on mobile–tablet, `3rem` / `48px` compact mobile timer bay, `line-height: 1`, `letter-spacing: -0.025em`, `tabular-nums`): Monumental live force (`kg`), active hold timer (`s`), and guided runner countdowns engineered to be read from 1.5–2 meters away.
- **Headline** (700–800, `1.875rem` / `30px` KPI counters & uppercase runner phase banners down to `1.5rem` / `24px` secondary telemetry & attempt peak kg, `line-height: 1.1`, `tabular-nums`): Secondary scoreboard metrics (Peak, RFD, Attempts, Calendar streak KPIs), unit suffixes, and active protocol phase callouts (`PUXAR`, `TROCAR MÃO`).
- **Title** (700, `1.125rem` / `18px` workspace headers & uppercase `Barlow Semi Condensed` header wordmark, `1rem` / `16px` section & card headings, `line-height: 1.25`, `letter-spacing: -0.025em`): Top-level views (`Protocolos de Treino`, `Progresso e Consistência`, `Dados e Backup`), `Faixa de Tentativas`, and card titles.
- **Body** (400–600, `0.875rem` / `14px` desktop nav, primary runner button & grip titles; `0.75rem` / `12px` helper descriptions, form labels, secondary actions & status banners, `line-height: 1.5`, prose constrained with `max-w-2xl` / ~65ch where long): Everyday UI copy, workout block specs, and control labels.
- **Label** (600–700, `0.6875rem` / `11px` mobile bottom nav, BLE status line, chart axes & micro-headers; `0.625rem` / `10px` attempt stamps & bar ticks, `line-height: 1.2`, `letter-spacing: 0.05em`, uppercase on competition stamps and weekday headers): Broadcast tags (`NA META`, `META`, `ZONA`, `AGUARDANDO`), axis numerals, and compact metadata.

### Named Rules
**The Tabular Lock Rule.** Every changing or comparable numeral—live kg, hold duration, RFD, target deltas, session counts, calendar dates, and chart ticks—must set `font-variant-numeric: tabular-nums` so streaming telemetry never jitters horizontally.

**The Zero-Monospace Costume Rule.** Never substitute a monospace font for technical credibility on labels, metadata, or prose; rely on `Barlow Semi Condensed` for scoreboard numbers and `Barlow` with `tabular-nums` for structured UI data.

## Layout

Full-bleed structural chrome frames a centered single-column working canvas (`max-width: 1152px` / `max-w-6xl`) with `16px` horizontal padding on mobile (`< 640px`) and `24px` on tablet and desktop (`>= 640px`), `20px`–`24px` top spacing, and `32px`–`40px` bottom breathing room. Spacing strictly follows a 4px rhythm (`4px`, `8px`, `12px`, `16px`, `20px`, `24px`, `32px`) with `16px`–`20px` vertical spacing inside workspaces and `24px`–`32px` separating major bands via `1px` top hairline borders rather than floating outer card wrappers.

- **Broadcast Shell:** A sticky top bar (`#191c22`) spans full viewport width (`z-30`) holding the brand mark, live BLE status line, desktop 4-tab navigation (visible from `md` / `768px`), and chalk-proof `Tarar` + `Conectar` controls. Below `768px`, a sticky 4-column bottom tab bar (`min-height: 56px`, respecting `env(safe-area-inset-bottom)`) moves primary navigation into one-thumb range.
- **Live Arena Stage:** Opens immediately without a hero banner or marketing chrome. The 3-bay broadcast scoreboard stacks as `2 columns` on mobile (full-width live Force bay on top, Hold Timer + secondary telemetry stack below) and locks into an asymmetric 3-bay broadcast grid (`1.35fr / 1fr / 0.95fr`) divided by `1px` internal hairlines at `lg` (`1024px`). Directly beneath sit the co-equal unilateral protocol quick-launcher, a single compact chart control strip, the full-width 60 fps canvas chart (`192px` tall mobile, `256px` at `>= 640px`), and the always-present 6-slot IFSC attempt strip (`2 columns` mobile, `3` at `sm`, `6` at `lg`).
- **Secondary Workspaces:** Training protocols and PR symmetry grids shift from 1 column on mobile to 2 columns at `md` (`768px`); the Grip catalog shifts 1 → 2 (`sm`) → 3 (`lg`); Max Pull splits into a 2:1 board-and-history layout at `lg` (`1024px`); the Progress calendar maintains a strict 7-column week grid with an inline expandable day detail drawer directly below the calendar instead of a blocking modal.

## Elevation & Depth

Fingerboard Monitor is **flat by default**. Depth is built through stepped matte dark-slate tonal contrast (`#0d0f13` recessed tracks → `#111317` arena ground → `#161920` board surfaces → `#191c22` broadcast bars → `#21252e` interactive controls) and razor-thin `1px` graphite hairline borders (`#252a34` structural, `#373f4e` interactive). Surfaces do not float on ambient shadows, and translucent glass backdrops (`backdrop-filter`) are not used.

### Shadow Vocabulary
- **Zone Lock Pulse** (`box-shadow: 0 2px 12px 0 rgba(229, 169, 26, 0.28)` peaking at 55% and returning to `0`, inside the `260ms cubic-bezier(0.16, 1, 0.3, 1)` `ifsc-zone-lock` keyframe): Transient kinetic confirmation pulse fired when live force locks onto target or a target-hitting pull stamps into the attempt strip.
- **Destructive Modal Elevation** (`box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25)` over an `80%` black viewport scrim): Sole persistent drop shadow in the application, isolating the irreversible local-backup restoration confirmation dialog (`z-50`).

### Named Rules
**The Flat-By-Default Board Rule.** Board panels, telemetry bays, buttons, and cards carry zero drop shadow at rest; communicate surface hierarchy through matte slate tonal stepping and 1px graphite hairlines, reserving shadow strictly for the blocking destructive restore modal and the transient 260ms Zone-lock pulse.

**The Respect-Reduced-Motion Rule.** Real-time telemetry updates remain crisp (`75ms`–`100ms` bar fills, `1px` active button detent), while all keyframe animations and transitions collapse to `0.01ms` under `prefers-reduced-motion: reduce`.

## Shapes

The system speaks an industrial, precision-machined scoreboard geometry built from **tight rectangular radii** and **continuous hairline grids**:

- **Standard Surfaces & Controls (`4px` / `rounded-sm`):** Universal corner radius for board containers, scoreboard shells, buttons, text/number inputs, selects, segmented control wells, alert banners, workout/grip/PR cards, attempt slots, brand mark badge, and modal dialogs.
- **Competition Stamps & Linear Tracks (`2px` / `rounded-xs`):** Razor-crisp radius reserved for IFSC `Meta`/`Zona`/`PR` badges, load-zone and symmetry progress bars, canvas peak callout chips, bar-chart rectangles, inline icon buttons, and scrollbar thumbs.
- **Live Indicator Dots (`9999px` / `rounded-full`):** Used exclusively for `6px` (`h-1.5 w-1.5`) BLE connection and active-pulling telemetry dots—never for pill buttons, rounded tags, or chips.
- **Iconography:** Bespoke `24×24` inline SVG icons rendered at `15px`–`20px` with consistent `1.75px` round-capped strokes (`2.25px` on the header brand mark) and solid `currentColor` fills exclusively on media transport glyphs (`Play`, `Pause`, `Stop`).

### Named Rules
**The No-Pill-Soup Rule.** Buttons, chips, badges, and filter controls stay crisp at `4px` or `2px` corners; `9999px` rounding is restricted solely to `6px` live telemetry/connection status dots.

## Components

Tactile, chalk-ready instrumentation controls engineered for one-thumb certainty and instant peripheral legibility.

### Buttons
- **Shape:** Crisp machined rectangle (`4px` radius), bold/semibold `Barlow` (`12px`–`14px`), inline `12px`–`15px` SVG icon with `6px`–`8px` gap.
- **Primary (Commit / Effort):** Competition Vermilion (`#c93b1b`) fill with pure white (`#ffffff`) text, `min-height: 44px` (`48px` on runner Start/Pause), `8px 16px` to `10px 24px` padding. Hover darkens to `#b33215`; active applies a `1px` downward detent (`translateY(1px)`); disabled drops to recessed surface `#161920` with `#252a34` border and `#8b95a7` ink (or `40%`–`50%` opacity in form/runner contexts).
- **Zone Action (Target Protocol Launcher):** Solid IFSC Zone Gold (`#e5a91a`) fill with Obsidian (`#111317`) uppercase bold label (`12px`, `0.05em` tracking), `min-height: 48px`, `10px 20px` padding, `hover: opacity 0.9`, `1px` press detent. Reserved exclusively for launching the featured target protocol on the Live Arena stage.
- **Secondary (Graphite Control):** Control Graphite (`#21252e`) fill, `1px solid #373f4e` border, Titanium Chalk (`#f3f4f6`) or Chalk Ash (`#a6aebc`) text, `min-height: 44px` on primary floor actions (`Tarar`, `Limpar`, `Copiar JSON`, `Avançar`, `Reiniciar`). Hover shifts fill to `#2a303c` and text to `#f3f4f6`.
- **Danger / Disconnect:** Fault Crimson Wash (`rgba(201, 60, 60, 0.16)`) with `1px solid rgba(201, 60, 60, 0.5–0.6)` border and `#f3f4f6` text for reversible disconnect/clear actions; solid Fault Crimson (`#c93c3c`) with pure white text strictly for the final irreversible restore confirmation button.
- **Focus:** Universal `2px solid #e5a91a` (`--zone-gold`) outline with `2px` offset on `:focus-visible`.

### Chips & Stamps
- **Style:** Compact architectural rectangles (`2px` radius), `2px 8px` padding, uppercase `10px`–`11px` bold `Barlow` with `0.05em` tracking (or `Barlow Semi Condensed` `14px` bold on `PR` stamps).
- **Target / PR Stamp:** Solid `#e5a91a` fill with `#111317` ink (`Na meta`, `Meta`, `PR 42 kg`, `Unilateral E/D`), firing `ifsc-zone-lock` animation upon live threshold crossing.
- **Neutral / Zone Stamp:** `#21252e` fill with `#a6aebc` ink (`Zona`, `Meta 25 kg`, grip category, block count).
- **Filter Chips (Grip Catalog):** `4px` radius, `1px` border; unselected uses `#21252e` fill / `#252a34` border / `#a6aebc` ink; selected inverts starkly to `#f3f4f6` fill with `#111317` ink for unmistakable active state without spending vermilion or gold.

### Cards / Containers
- **Corner Style:** `4px` radius (`rounded-sm`), overflow clipped when containing internal divided bays.
- **Background:** Board Panel Slate (`#161920`) with Recessed Track Charcoal (`#0d0f13`) used for nested footers, recessed sub-grids (L/R/2M hand PR tables), or empty/waiting states.
- **Shadow Strategy:** Completely flat at rest (see Elevation & Depth).
- **Border:** `1px solid #252a34` default; `1px solid rgba(229, 169, 26, 0.55–0.65)` when highlighting an active target-protocol card, target-hit pull slot, trained calendar cell, or selected day detail drawer; `1px dashed #252a34` / `#373f4e` for empty-state placeholders.
- **Internal Padding:** `16px`–`20px` (`p-4`–`p-5`) standard, `24px` (`p-6`) on runners and modal dialog, `12px` (`p-3`) on compact attempt slots.

### Inputs / Fields
- **Style:** Recessed `#0d0f13` fill, `1px solid #373f4e` border, `4px` radius, `min-height: 40px`–`44px`, `8px 12px` padding, `#f3f4f6` text with `#8b95a7` placeholder and `#e44e2b` caret. Numeric inputs use `tabular-nums`, and stepper inputs strip native browser spin buttons (`.no-spinner`).
- **Target Stepper:** Unified `44px` tall `#0d0f13` bar framed by `1px solid #373f4e`, pairing `44px × 44px` `-` / `+` buttons (`2.5 kg` steps) around a centered `16px` bold `Barlow Semi Condensed` Zone Gold input.
- **Segmented Controls:** Recessed `#0d0f13` well with `1px solid #252a34` border and `2px` inner padding; active option lifts to `#21252e` fill with `#f3f4f6` text (`10s / 30s / 60s`, `Linha / Barras`).
- **Focus:** Global `2px solid #e5a91a` focus-visible outline (`2px` offset).

### Navigation
- **Desktop Broadcast Bar (`>= 768px`):** Sticky `#191c22` header with `1px` bottom `#252a34` rule. Left side docks the `32px` vermilion `PulseIcon` badge, condensed uppercase `FINGERBOARD` wordmark, and live BLE status indicator (`6px` green/gold/muted dot + kg readout) beside 4 horizontal tabs (`Ao Vivo`, `Treinos`, `Progresso`, `Backup`, `44px` tall, `14px` semibold). Active tab shows `#f3f4f6` ink and a flush `2px` `#e44e2b` bottom rail; inactive tabs sit in `#a6aebc`.
- **Mobile Bottom Tab Bar (`< 768px`):** Sticky `#191c22` 4-column grid with `1px` top `#252a34` border and safe-area bottom inset. Each `56px` tall tab stacks a `19px` SVG icon above an `11px` semibold label; active tab shifts icon to `#c93b1b`, label to `#f3f4f6`, and anchors a `2px` `#c93b1b` top rail.
- **Sub-Workspace Tabs (`Treinos`):** Horizontal hairline tab bar (`42px` tall, `14px` semibold) with a flush `2px` `#c93b1b` active bottom rule.

### IFSC 3-Bay Live Scoreboard & Load-Zone Bar
- **Anatomy:** A single unified `#161920` board (`1px solid #252a34`, `4px` radius) split internally by `1px` `#252a34` dividers into three bays: (1) Live Force (`kg`, `72px`–`96px` extra-bold condensed tabular, shifting from `#f3f4f6` to `#e5a91a` upon target lock with a `Na meta` badge); (2) Active Hold Timer (`s`, co-equal `48px`–`96px` condensed tabular, shifting to `#e44e2b` with a `6px` live dot while pulling); and (3) a three-row stacked telemetry ledger (`Pico atual`, `RFD`, `Tentativas` in `24px` bold condensed).
- **Load-Zone Bar:** Docked inside a `#0d0f13` footer strip separated by a `1px` hairline. A `10px` (`h-2.5`) `#21252e` horizontal track displays a translucent gold zone past the target, a real-time fill (`75ms` transition, `#e44e2b` below target snapping to `#e5a91a` with `ifsc-zone-lock` at target), and a razor-sharp `2px` vertical `#e5a91a` datum notch aligned with a calibrated `0 kg / Meta X kg / max kg` tick scale.

### 60 fps Live Force Chart & Attempt Strip
- **Force Chart:** Full-width Canvas 2D plot inside a `#0d0f13` frame (`1px solid #252a34`, `4px` radius, `192px` mobile / `256px` desktop). Renders a subtle `rgba(229, 169, 26, 0.05)` upper zone wash above target, a `1.5px` dashed `#e5a91a` target datum line (`[6, 4]`) labeled `META X.X KG`, an optional translucent raw trace (`rgba(166, 174, 188, 0.35)`), a `2.5px` `#e44e2b` filtered force curve with a vertical `24% → 0%` vermilion gradient fill, and a pinned `PICO X.X KG` badge that flips to solid Zone Gold (`#e5a91a` / `#111317`) once peak reaches target.
- **IFSC Attempt Strip:** Always-visible 6-slot minimum horizontal grid (`2` / `3` / `6` columns across breakpoints, `min-height: 104px` per slot). Unfilled slots render as quiet recessed `#0d0f13` placeholders (`#1`–`#6`, `— kg`, `AGUARDANDO`); detected pulls stamp into `#161920` cells showing `#N`, a `META` (gold) or `ZONA` (graphite) stamp, `24px` bold peak `kg`, duration `s`, `Méd` / `RFD` footer, and a discard trigger—adding a `65%` gold rim and `ifsc-zone-lock` pulse when peak meets target.

## Do's and Don'ts

### Do:
- **Do** keep live force (`kg`), hold duration (`s`), and guided runner timers at monumental `Barlow Semi Condensed` 800 scale (`72px`–`96px`) with `tabular-nums` so they stay effortless to read from 1.5–2 meters away.
- **Do** build primary floor controls (`Conectar`, `Tarar`, `Iniciar Timer`, `Salvar Sessão`, `Pausar`) at `>= 44px` height (`48px` for main effort triggers) with solid `#c93b1b` (white ink) or `#e5a91a` (obsidian ink) contrast for chalky-thumb operation.
- **Do** separate telemetry bays, sections, and tabular summaries with `1px` `#252a34` hairlines and matte slate tonal steps (`#0d0f13` → `#111317` → `#161920` → `#191c22` → `#21252e`) instead of nesting cards inside shadows.
- **Do** reserve IFSC Zone Gold (`#e5a91a`) strictly for target-reached lock confirmation, target datum lines, PR/Meta stamps, keyboard focus rings, and the live unilateral target launcher—always paired with `#111317` dark ink on solid gold fills.
- **Do** write all user-facing labels, statuses, and feedback in clean Portuguese climbing terminology using inline `24×24` (`1.75px` stroke) SVGs from `Icons.tsx`.

### Don't:
- **Don't** place white text on IFSC Zone Gold (`#e5a91a`) or use bright `#e44e2b` as a button fill behind white text; keep solid vermilion CTAs on `#c93b1b` for WCAG AA contrast.
- **Don't** add ambient drop shadows, blurred glassmorphism (`backdrop-filter`), rainbow neon glows, or rounded-pill (`9999px`) buttons and chips—preserve the flat `4px`/`2px` competition board silhouette.
- **Don't** apply monospace fonts anywhere in the interface; use `Barlow Semi Condensed` and `tabular-nums` for numeric alignment instead.
- **Don't** expose raw BLE hex opcodes (`0x64`, `0x65`), internal DSP service labels, or IndexedDB plumbing (`fingerboard-db`) in primary UI chrome.
- **Don't** add decorative uppercase eyebrow kickers above section headings or replace bespoke stroke SVG icons with emoji/system glyphs.

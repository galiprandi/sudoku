---
name: Sudoku
description: Quiet minimalist instrument for recurrent players — board-first, low-fatigue, stable geometry, compact chrome, one restrained accent.
colors:
  page: "#eef0f3"
  surface: "#ffffff"
  ink: "#1f2937"
  ink-muted: "#5a6472"
  accent: "#38648f"
  accent-deep: "#2f5a85"
  accent-tint: "#d9e3f0"
  hover-tint: "#e8eef6"
  peer-tint: "#eef2f7"
  same-tint: "#ccd9e8"
  error: "#b3261e"
  error-tint: "#f8ebea"
  conflict-tint: "#f6e3df"
  success: "#226b47"
  line: "#d3d8de"
  line-strong: "#4a5462"
  focus: "#1f5c96"
typography:
  wordmark:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
  body:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  cell-entry:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
  cell-given:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
  note:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "0.7rem"
    fontWeight: 600
  help:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 600
  status:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "0.9rem"
    fontWeight: 600
  timer:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "0.9rem"
    fontWeight: 600
    fontFeature: "tabular-nums"
rounded:
  sm: "6px"
  lg: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
    padding: "0 var(--space-4)"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.accent-deep}"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
    padding: "0 var(--space-4)"
    height: "44px"
  pad-button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "var(--space-1) 0"
    height: "48px"
  notes-toggle:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.accent}"
    rounded: "{rounded.sm}"
    padding: "var(--space-1) var(--space-2)"
    height: "48px"
  notes-toggle-active:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
    padding: "var(--space-1) var(--space-2)"
    height: "48px"
  cell:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "0"
    size: "1/9 of board width"
  cell-selected:
    backgroundColor: "{colors.accent-tint}"
    textColor: "{colors.ink}"
  status-line:
    backgroundColor: "transparent"
    textColor: "{colors.ink-muted}"
    height: "1.5em"
---

# Design System: Sudoku (quiet instrument)

**Status: this document records the resulting system after the 12-pass redesign.** The pre-redesign baseline is preserved in git history (pass 2 commit `558d960`).

## Overview

**Creative North Star: "The Quiet Instrument"**

A quiet, low-fatigue instrument for someone who plays Sudoku daily. The board is the page's dominant object and starts at y=103 on a 390px phone; everything else is compact, muted chrome that never competes with play. One restrained blue accent (#38648f) carries only actions and selection; surfaces are muted neutrals; there are no external fonts, no images, no shadows, no transitions, and no ornament. Geometry is stable by contract: opening any disclosure or dialog moves nothing (the difficulty picker renders as an anchored overlay; the help panel is an absolute popover; the status line reserves its height). Instructions are compressed to 189 characters behind a "How to play" disclosure — a recurrent player is never re-tutored.

## Colors

A restrained neutral system, muted surfaces, one accent for actions and selection, semantic red/green strictly for error/success.

### Primary
- **Accent** (#38648f): New game and Restart fills, active Notes toggle, selected-cell ring, same-value tint edge, current-difficulty mark, help summary text, focus-visible outlines. White on it: 6.2:1.
- **Accent Deep** (#2f5a85): hover/focus fill of primary buttons (pointer only).
- **Accent Tint** (#d9e3f0): selected-cell background.

### Neutral
- **Page** (#eef0f3): page background.
- **Surface** (#ffffff): cells, buttons, pickers, pad.
- **Ink** (#1f2937): primary text, given digits (14.7:1). **Ink Muted** (#5a6472): status copy, pad counts, erase glyph (6.0:1).
- **Line** (#d3d8de): 1px cell separators (decorative). **Line Strong** (#4a5462): 2px board border and 3×3 block separators (7.68:1).
- **Hover Tint** (#e8eef6): pointer-only hover fill for buttons and cells.
- **Peer Tint** (#eef2f7): row/column/box peers of the selected cell.
- **Same Tint** (#ccd9e8): cells sharing the selected cell's value.
- **Focus** (#1f5c96): focus-visible outlines (6.93:1 on white).

### Semantic
- **Error** (#b3261e) on **Error Tint** (#f8ebea): wrong entries — error owns the background in every combination (5.62:1).
- **Conflict Tint** (#f6e3df): duplicated digits in a unit (error text on it: 5.28:1).
- **Success** (#226b47): solved message and completion state (6.44:1).

**The One Accent Rule.** Blue is the only accent; red and green appear only as error/success semantics. Nothing else is saturated.

## Typography

**Fonts:** one system stack — `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` — everywhere. No web fonts.

### Hierarchy (fixed rem scale, no fluid clamps)
- **Wordmark** (600, 1.25rem): "Sudoku" — 23px tall, quiet.
- **Labels** (600, 0.95rem): status message, difficulty options, notes toggle.
- **Status band** (600, 0.9rem): mistakes counter, timer.
- **Help** (400, 0.85rem, 1.45 line-height): the disclosure panel copy, ink-muted.
- **Body/labels** (400–600, 0.7–1rem): status band copy, controls, help text, pad labels.
- **Cell digits** (fixed 1.75rem; entries 600, givens 700): weight alone distinguishes given from entry.
- **Notes** (600, 0.7rem = 11.2px): pencil marks filling the full cell box in a 3×3 grid.
- **Status/timer** (600, 0.9rem; timer `tabular-nums`): mistakes, timer, messages; reserved-height message line.

## Layout

Board-first single column. Zones top→bottom: status band (wordmark left, mistakes + timer right) → controls row (New game, difficulty label, How to play, anchored difficulty picker) → the board → reserved status line → number pad (3×3 digits, erase, notes toggle) → restart (appears only at game over, moves nothing).

Measured geometry (headless Chromium):
- Mobile 390×844: scrollHeight exactly 844 (no scroll). Board 366×366 at y=103 (94% of content width, first interactive surface). Message y=477, pad y=507.8 (all four rows in view), restart y=735.8. Baseline comparison: board previously at y=299.4 with 295px of chrome above.
- Desktop 1440×900: scrollHeight exactly 900. Board 480×480 at y=103; everything on one screen (baseline: 1122 scrollHeight, status offscreen).
- Stable geometry: opening the picker or help overlay leaves every other element's position byte-identical; game over reveals restart in reserved space.
- Safe areas: body padding uses `max(env(safe-area-inset-*), spacing)`; `viewport-fit=cover`; compact mode under 700px viewport height (44px pad/notes, tighter gaps).
- Overlays: difficulty picker and help panel are absolutely positioned inside `.controls-row` (`position: relative`), z-index 5, never modal, never reflow.

## Elevation & Depth

Flat by contract: zero shadows, zero glows. Depth is expressed only by tonal separation (page #eef0f3 vs surface #ffffff vs tints) and the 2px line-strong board frame.

## Shapes

- Radius 6px: buttons, cells' containers (the board frame), pad buttons, notes toggle.
- Radius 8px: the two overlay panels (difficulty picker, help panel).
- The board frame: 2px line-strong border; 3×3 block separators 2px, inner cell lines 1px.

## Components

**Cell** — 1:1 button, surface background, entry digits ink 600 / givens ink 700. States (all AA-verified): selected #d9e3f0 + inset 2px accent ring; peers #eef2f7; same-value #ccd9e8; conflict #f6e3df; wrong entry #b3261e on #f8ebea (error owns the background over conflict); notes render as a full-cell 3×3 grid at 11.2px; focus-visible 2px #1f5c96 outline (offset −2px); disabled at game over (board dims to 0.72 via opacity only on loss); forced-colors mode swaps the selection ring for a `SelectedItem` outline.

**Number pad** — 3-column grid, 8px gaps, keypad order 1-9 top-left. Erase spans two columns ("Erase", labeled); notes toggle fills the final slot, styled as a pad button with an inverted active state. Every button ≥48px. Hover tints are pointer-gated (`@media (hover:hover)`); focus-visible is never gated.

**Primary button** (New game, Restart) — 44px min-height, white on accent, radius 6, hover/focus accent-deep (pointer only).

**Difficulty picker** — anchored overlay under New game: `role="dialog"` + `aria-labelledby`, title "Difficulty", four 44px options with `aria-current` on the active one, Cancel; Escape and outside-click dismiss without moving anything.

**Status band** — wordmark left; "Mistakes n/3" (turns error-red with "— one left" at 2/3) and tabular-nums timer right; `aria-live` message line under the board reserves its height.

**Help disclosure** — `<details>` summary "How to play", absolute panel, 189 characters covering digits, arrows, erase keys, the 3-mistake rule, and notes mode.

## Do's and Don'ts

### Do
- **Do** keep the board the first interactive surface and the dominant object at every viewport.
- **Do** keep all chrome compact and quiet: no element above the board may exceed one line.
- **Do** keep geometry stable: overlays never reflow; every state change happens in reserved space.
- **Do** keep one accent for actions and selection only; red/green are semantics.
- **Do** keep touch targets ≥44px (pad/notes ≥48px) and focus-visible outlines everywhere.
- **Do** gate all hover styles behind `@media (hover:hover)`; never gate focus.
- **Do** use the fixed rem scale — no fluid clamps on text.
- **Do** preserve tabular numerals on the timer and weight-only given/entry distinction.

### Don't
- **Don't** add transitions, animations, shadows, glows, or any motion.
- **Don't** add external fonts, images, or network-loaded assets.
- **Don't** put instructional text above the board.
- **Don't** introduce dark mode, persistence, undo/redo, auto-notes, hints, or statistics.
- **Don't** let any state change move the board or the number pad.

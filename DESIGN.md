---
name: Sudoku
description: Quiet minimalist instrument for expert, recurrent players — board-first, low-fatigue, stable geometry, always-available quiet play-time controls, one restrained accent.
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
  share-status:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 500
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
    backgroundColor: "transparent"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.sm}"
    padding: "var(--space-1) var(--space-2)"
    height: "48px"
  notes-toggle-active:
    backgroundColor: "{colors.accent-tint}"
    textColor: "{colors.accent-deep}"
    rounded: "{rounded.sm}"
    padding: "var(--space-1) var(--space-2)"
    height: "48px"
  endgame-card:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.line-strong}"
    border: "1px"
    rounded: "{rounded.lg}"
    padding: "var(--space-4)"
  share-button:
    backgroundColor: "transparent"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.sm}"
    height: "44px"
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

**Status: this document records the resulting system after the 12-pass redesign, extended by the expert-oriented chrome simplification and the always-available play-time controls pass (how-to-play removed, quiet play-time control row with pause, visibility-gated timer, endgame overlay, quiet notes, Medium default + remembered difficulty, play-time and endgame sharing).** The pre-redesign baseline is preserved in git history (pass 2 commit `558d960`).

## Overview

**Creative North Star: "The Quiet Instrument"**

A quiet, low-fatigue instrument for someone who plays Sudoku daily. The board is the page's dominant object and starts at y=47 on a 390px phone; everything else is compact, muted chrome that never competes with play. One restrained blue accent (#38648f) carries only actions and selection; surfaces are muted neutrals; there are no external fonts, no images, no shadows, no transitions, and no ornament. Geometry is stable by contract: opening any dialog moves nothing (the difficulty picker and the loss overlay render as floating layers; the status line reserves its height).

The product is oriented to expert players: there is no help, rules or onboarding surface anywhere. The play-time chrome is the instruments of play — mistakes, timer, the pad, one passive difficulty word — plus one quiet always-available control row (New game, Restart, Pause, Share) and the undo/redo row beneath it between the board and the pad. New-game configuration is modal to the picker card, reachable from the control row mid-game and from both endgame surfaces: a loss opens a floating decision surface (restart the same puzzle / start a new game), a win keeps a subdued inline surface with the same path. Both endgame surfaces also carry quiet sharing (result, app); the control row's Share offers the in-progress payload mid-game.

## Colors

A restrained neutral system, muted surfaces, one accent for actions and selection, semantic red/green strictly for error/success.

### Primary
- **Accent** (#38648f): endgame primary action fills (Restart, win-surface New game), selected-cell ring, same-value tint edge, current-difficulty mark, focus-visible outlines. White on it: 6.2:1.
- **Accent Deep** (#2f5a85): hover/focus fill of primary buttons (pointer only).
- **Accent Tint** (#d9e3f0): selected-cell background.

### Neutral
- **Page** (#eef0f3): page background.
- **Surface** (#ffffff): cells, buttons, pickers, pad.
- **Ink** (#1f2937): primary text, given digits (14.7:1). **Ink Muted** (#5a6472): status copy, pad counts, erase glyph, the demoted notes control, share affordances, share-status copy (6.0:1).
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
- **Labels** (600, 0.95rem): status message, difficulty options, loss card title.
- **Status band** (600, 0.9rem): mistakes counter, timer.
- **Passive difficulty word** (500, 0.8rem, ink-muted): the only configuration echo during play.
- **Body/labels** (400–600, 0.7–1rem): status band copy, controls, pad labels, share-status copy.
- **Cell digits** (fixed 1.75rem; entries 600, givens 700): weight alone distinguishes given from entry.
- **Notes pencil marks** (600, 0.7rem = 11.2px) fill the full cell box in a 3×3 grid; the **notes control** is deliberately quieter still (500, 0.8rem). Placing a digit in a cell automatically erases that digit from the pencil notes of every empty peer cell (same row, column, or 3×3 box) — bookkeeping only: never a mistake, never a focus or geometry change, given cells untouched. On touch and pen, a **long-press (~450ms) on a pad digit** toggles that digit as a note on the selected empty cell directly — no notes-mode round trip, no focus movement, no geometry change, and the trailing click is suppressed so the press never also places the digit. Mouse and keyboard entry are unchanged.
- **Status/timer** (600, 0.9rem; timer `tabular-nums`): mistakes, timer, messages; reserved-height message line.

## Layout

Board-first single column. Zones top→bottom: status band (wordmark left; passive difficulty word, mistakes + timer right) → the board → reserved status line → win surface (hidden until solved; inline, subdued) → play-time control row (always available, reserved from initial load) → undo/redo row (always available, reserved from initial load) → mid-game share status line (reserved height) → number pad (3×3 digits, erase, demoted notes control). Three floating layers: the loss overlay (fixed, translucent page-tint backdrop, centered card, board visible behind), the pause overlay (same pattern, fixed, non-modal, obscuring the board while paused), and the difficulty picker card (fixed, centered, opened from the control row's New game or an endgame New game action).

Measured geometry (headless Chromium, `test-offline.js`):
- Mobile 390×844: the board starts at y=47 — its position unchanged by any state change. The always-available control row sits between the board's status line and the pad; it is in the layout from initial load, so board geometry is stable across all states (active, paused, picker open, endgame). Scroll-free single-screen fit is preserved on compact viewports via the existing under-700px-height compaction.
- Desktop 1440×900: scrollHeight exactly 900. Board 480×480 at y=47; pad bottom y=782; everything on one screen.
- Stable geometry: during play nothing ever reflows. The loss overlay and picker are floating layers that move nothing. The one insertion in flow is the win surface, which appears in the solved state — the reserved status line (empty by then) collapses into it, so the surface grows only into already-reserved space; the board and everything above it never move (measured: board top y=47 in both states, whole page still one 844px screen). Toggling notes changes no geometry (measured byte-identical rect before/after).
- Safe areas: body padding uses `max(env(safe-area-inset-*), spacing)`; `viewport-fit=cover`; compact mode under 700px viewport height (44px pad/notes, tighter gaps).
- Overlays: loss overlay `position: fixed`, z-index 20, non-modal (never a focus trap); picker `position: fixed`, z-index 30, centered card, Escape/outside-click dismiss with focus returned to its trigger.

## Elevation & Depth

Flat by contract: zero shadows, zero glows. Depth is expressed only by tonal separation (page #eef0f3 vs surface #ffffff vs tints) and the 2px line-strong board frame.

## Motion rules

Motion exists only as the earned endgame moment — everything else in the app is still.

- **Compositor-only.** Every animation uses only `opacity` and `transform` keyframes. State highlighting remains class-driven paint as before; inline style manipulation is forbidden, so per-instance effect parameters (stagger delays, particle vectors) are delivered through generated rules in a dedicated dynamic stylesheet, never through element inline styles.
- **One-shot, bounded, self-cleaning.** The solve cascade (a wave tinting solved cells outward from the last placed cell, per-cell stagger computed from grid distance to the origin, total under 900ms) and the loss error sweep (500ms opacity pulse on the fatal cell) run exactly once per game end; their classes and generated rules are removed when they finish or when a restart/new game begins. The micro-confetti burst is one shot of 24 small rectangles in the existing accent (#38648f, #2f5a85) and neutrals (#5a6472, #d3d8de) only — no new hues — spawned around the win surface, animating outward and falling, self-removing within 2 seconds, never looping.
- **Non-blocking.** The win surface, the board lock, input handling, focus handoff, and statistics/persistence writes never wait for any animation; only the loss overlay's opening yields to its 500ms cause-and-effect sweep.
- **Reduced-motion contract.** Under `prefers-reduced-motion: reduce` every endgame effect is fully instant — the cascade, the sweep, and the confetti are never spawned at all (no vestigial animation), so the surfaces and focus behavior are identical to a motionless build.
- **Haptics.** The solve adds a single `vibrate(30)` confirmation buzz, degrading silently where the API is absent, alongside the existing placement tick (10ms) and mistake buzz (20ms).

## Shapes

- Radius 6px: buttons, cells' containers (the board frame), pad buttons, notes toggle.
- Radius 8px: the floating endgame layers (difficulty picker card, loss overlay card).
- The board frame: 2px line-strong border; 3×3 block separators 2px, inner cell lines 1px.

## Components

**Cell** — 1:1 button, surface background, entry digits ink 600 / givens ink 700. States (all AA-verified): selected #d9e3f0 + inset 2px accent ring; peers #eef2f7; same-value #ccd9e8; conflict #f6e3df; wrong entry #b3261e on #f8ebea (error owns the background over conflict); notes render as a full-cell 3×3 grid at 11.2px; focus-visible 2px #1f5c96 outline (offset −2px); disabled at game over (board dims to 0.72 via opacity only on loss); forced-colors mode swaps the selection ring for a `SelectedItem` outline.

**Number pad** — 3-column grid, 8px gaps, keypad order 1-9 top-left. Erase spans two columns ("Erase", labeled); the notes control fills the final slot, demoted to a quiet secondary: borderless, transparent, muted ink, 0.8rem — visually clearly below the digit keys while keeping the same 48px target and the same slot. Its state is a constant word label ("Notes") plus `aria-pressed` plus a quiet tint (accent-deep on accent-tint when on); toggling changes no geometry. Every button ≥48px. Hover tints are pointer-gated (`@media (hover:hover)`); focus-visible is never gated (the notes control gets a real outline since it has no fill).

**Notes power tools** — deliberately invisible in the chrome, composing with the existing notes control exactly as long-press pencilling composes with the pad digits: a tap on the Notes button still only toggles notes mode; a **long-press (~450ms, touch/pen only) or Alt+ArrowDown** on it opens the notes tools menu — a small fixed popover in the picker idiom (`role="menu"`, Escape/outside-click dismissal, focus returned to the notes toggle, no movement of board or pad). The menu offers "Fill all notes", "Clear all notes", and "Clear notes in unit" (the union of the selected cell's row, column, and box, including the cell itself; disabled while nothing is selected). These are deliberately a **candidate scanner, not a solver**: auto-fill writes into every empty non-given cell exactly the digits absent from that cell's row, column, and 3×3 box in the current entries grid — overwriting whatever notes were there. It never looks at the solution, never runs elimination logic, and never judges existing notes: a note that is wrong only through deeper logic (hidden pairs, pointing lines, the eventual solution digit) stays, because removing it would be solving. Given and filled cells are never touched — not even their (irrelevant) notes. Each bulk action composes with the general undo/redo history: the whole bulk mutation is recorded as one atomic change set of note primitives, so the standard Undo/Redo buttons and keyboard shortcuts restore or re-apply it exactly like any other player mutation — no separate notes-only undo exists. Every action reports to the reserved status line ("Notes filled in 37 cells.", "Cleared 41 notes in unit."), which fades back to its steady state after ~2.4s without ever moving layout. Restart and new game clear the history exactly as they do for every other mutation. Bulk note mutations count as solving time exactly like pencilling: they start the timer.

**Touch interaction layer** — invisible by design; nothing in the chrome reveals it.
- **Long-press pencilling:** on touch/pen only, holding a pad digit ~450ms (`LONG_PRESS_MS`, armed on `pointerdown`, cancelled on `pointerup`/`pointercancel`/`pointerleave`) toggles that digit as a pencil note on the selected empty, non-given cell. The gesture never enters notes mode, never moves focus, never changes geometry, and its trailing `click` is swallowed exactly once so the press never double-acts as a placement. A quick tap cancels the timer before it elapses and keeps the exact legacy behavior. Mouse `pointerdown` never arms the timer; keyboard activation emits no pointer events at all — both paths are byte-for-byte unchanged.
- **Haptics:** correct placement → `vibrate(10)` tick; a mistake → `vibrate(20)` buzz. The call is wrapped so browsers without `navigator.vibrate` (most desktops) degrade silently — haptics are a bonus, never a dependency.
- **Zoom discipline:** `touch-action: manipulation` on the board container and every pad button suppresses double-tap zoom during fast play without disabling pinch zoom on the page.

**Primary button** (loss-overlay Restart, win-surface New game) — 44px min-height, white on accent, radius 6, hover/focus accent-deep (pointer only). The loss overlay's New game is the outline variant (accent border on surface) so restart reads as the nearest continuation.

**Endgame surfaces** — the only place configuration and sharing live.
- **Loss overlay** (`#loss-overlay`): fixed full-viewport layer over a translucent page-tint backdrop (rgba(238,240,243,0.84)) — the board stays visible behind it. Centered bordered card: error-ink title "Three mistakes.", muted "3 of 3 mistakes.", a factual summary line carrying difficulty and elapsed time ("<Difficulty> — <mm:ss>"), and a conditional closing line "So close." when the board was nearly complete (fewer than 10 empty cells remaining) — then the two-column action row (Restart this puzzle / New game), quiet share affordances, and the Stats affordance. `role="dialog"` + `aria-labelledby`, non-modal (never a focus trap); focus moves into the card when the game ends. It appears exactly on loss — never on load, never after a new game begins. Before it opens, the fatal cell runs a brief one-time error-tint sweep (500ms, compositor-only opacity pulse) so cause and effect connect visually; the overlay — and its focus handoff — follow when the sweep ends. Under reduced motion the sweep never runs and the overlay is instant.
- **Win surface** (`#win-surface`): quiet but earned — no overlay. A small centered inline surface appears between the board and the control row when the board is solved. It carries, above the unchanged action row (New game, Share result, Share app, Stats), a quiet muted result line echoing the exact share payload (including the per-game hint count) and a compact celebration block: the hero is the elapsed time in large tabular-nums accent type (visually the largest element on the surface), beneath it the factual line "Solved — <Difficulty>", and a short performance-varying note — "Flawless." at zero mistakes, "Solved." otherwise. All copy stays quiet and factual: no exclamation marks, no emoji. In the solved state the reserved status line under the board is empty and collapses; the win surface grows into that reserved zone, so the celebration never moves the board and stays above the fold even on a 390px phone (measured in `test-offline.js`), while every button keeps its ordinary size and behavior.
- **Sharing** (both surfaces): "Share result" — a single quiet em-dash-separated line carrying the full puzzle identity and outcome: `Sudoku — <Difficulty> — <n> givens — <Solved|Lost> — <mm:ss> — <no hints|N hint|N hints> — <yyyy-mm-dd>` (e.g. `Sudoku — Master — 24 givens — Solved — 12:34 — no hints — 2027-01-01`), where the givens count is computed once from the active puzzle grid at game start and cached, the hint field is the per-game hint count ("no hints" honored when zero), and the date is the zero-padded local calendar date of the share moment — and "Share app" (the app URL). Web Share API where available (user cancellation is not a failure), clipboard fallback otherwise — both work offline; if neither is available the tap resolves to a reserved-height status line ("Copied to clipboard." / "Sharing unavailable.") — never an error, never a dead button. During active play the control row's quiet Share offers the progress payload instead: `Sudoku — <Difficulty> — In progress — <elapsed>` plus the app URL in a single share; no share affordance exists on the board itself.

**Play-time control row** — five quiet outline buttons (New game, Restart, Pause, Share, Hint) in a five-column grid between the board's status line and the input cluster: 44px min-height touch targets, accent border on surface, radius 6, no icons, no transitions, 0.85rem semibold labels. The row is in the layout from initial load in every state, so it never moves the board (stable-geometry contract). New game opens the same difficulty picker card mid-game (selecting a difficulty discards the in-progress game immediately, no confirmation; Cancel aborts with no game change). Restart restarts the current puzzle immediately, no confirmation. Pause toggles the pause overlay (the button carries `aria-pressed` and a quiet active tint). Share delivers the in-progress payload (`Sudoku — <Difficulty> — In progress — <elapsed>`) plus the app URL in one share; its copy outcome reports to a reserved-height status line directly under the row. Hint drives the staged hint system described below.

**Undo/redo row** — two quiet outline buttons (Undo, Redo) in a dedicated two-column row directly under the main control row, same button tokens and ≥44px targets, always in the layout from initial load so nothing ever reflows. Undo/redo is unlimited (no depth cap): every player mutation — digit placement, erase, note toggle — is one atomic history entry, and a correct placement batches its automatic peer-note cleanups into the same entry, so undoing a placement restores exactly the pencil notes it erased. The buttons are disabled with `aria-disabled` exactly at the stack boundaries and in end states (a finished game cannot be undone); disabled controls keep their slot and geometry with a quiet muted look. Keyboard: Ctrl+Z / Cmd+Z undo, Ctrl+Y / Cmd+Y and Ctrl+Shift+Z / Cmd+Shift+Z redo, bound globally. The rules: **restart is not undoable** (restart clears the history), **a new game clears the history**, and **undoing a mistake never un-counts it** — mistakes are facts, not states; the mistake counter and a lost game live entirely outside the undoable state, so undo can never rewrite the stakes of a game. The persisted save deliberately does not serialize the history: a restored game always starts with a clean, empty stack, which cannot produce corrupted history. On viewports up to 900px tall the input cluster yields the row's vertical space back (44px pad digits, tighter gaps) — static layout values, so the stable-geometry contract is untouched and the one-screen fit is preserved on both mobile and desktop.

**Pause overlay** (`#pause-overlay`) — same floating pattern as the loss overlay: fixed full-viewport layer over the translucent page-tint backdrop, centered bordered card, `role="dialog"` + `aria-labelledby`, non-modal (never a focus trap). It visually obscures the board so play cannot continue while paused; the timer freezes, mistakes count and board state remain intact, and all pad and board input is ignored. Resume via the Resume button inside the card or the P key (P toggles pause). The timer is visibility-gated independently of pause: elapsed time accrues only while the window is visible AND unpaused — hiding the tab freezes the anchor, returning visible restarts it, and paused + hidden can never double-count or lose time.

**Difficulty picker** — a centered card opened from the control row's New game (mid-game) or an endgame surface's New game action: `role="dialog"` + `aria-labelledby`, title "New game", five 44px options (Easy/Medium/Hard/Expert/Master) with `aria-current` on the remembered difficulty, Cancel. Escape and outside-click dismiss and return focus to the triggering surface. First-time players default to Medium; the difficulty chosen for a new game is remembered in `localStorage` (`sudoku.difficulty`) and preselected the next time — storage failures (private mode, disabled storage, corrupted values) degrade silently to Medium.

**Mistake policy** — a quiet three-option group inside the difficulty picker card ("Classic — 3 strikes", "Counted — unlimited", "Free — unchecked"), smaller and more subdued than the difficulty options (line border, muted ink, 0.85rem) with `aria-current` marking the active game's mode. One `localStorage` string (`sudoku.mistakePolicy`), defaulting to classic; storage failures degrade silently. The mode is a per-game rules contract: choosing one persists the preference and applies it to the active game immediately (the picker echoes the game in front of the player, never a stale preference). Classic is exactly the incumbent behavior — the "Mistakes n/3" counter, the error-red "— one left" at 2/3, the loss overlay at the third. Counter shows a bare "Mistakes n" with no ceiling and never produces a loss or its overlay; the game can only end by solving or abandonment. Free performs no correctness checking during play at all: no mistake increment, no correct/incorrect entry highlighting, no conflicts between free-play entries — conflicts against givens still show because they are deterministic — and the counter reads "Free play"; the peer-note cleanup uses the played digit regardless of correctness, haptics degrade to the neutral tick, and the game ends only by solving. The win line and share text carry the mode suffix when not classic (` — free play` / ` — counted play`). Statistics rule: counter/free solves count as solved but never affect best times.

**Game-state persistence** — the in-progress game is silently and continuously persisted so a page reload, browser refresh, or accidental tab close never loses it. The whole game lives under one `localStorage` key, `sudoku.game`: a single JSON object carrying a schema version, the puzzle and solution grids, the user values grid, the candidates as sorted digit arrays per cell, the mistake count, the mistake policy of the active game, the per-game hints-used count, the elapsed seconds, and the difficulty. Writes are debounced into one writer that fires on every state mutation (digit placed, note toggled, mistake counted, restart, new game), with the timer piggybacking at most once per 5 seconds. On load, before the first render, a save is restored only if it validates completely: matching schema version, 9×9 grids, user values consistent with the puzzle givens, a known difficulty — anything invalid, missing, or corrupted is silently discarded and the fresh-game behavior takes over. End states never restore: solving clears the key outright, and a lost game (mistake count at the limit in classic mode — counter and free games restore at any count, since mistakes can never end them) fails validation, so a reload always lands in live play, never in an outcome. A restart or new game overwrites the save the moment it exists. Persistence is invisible by design: there is no UI for it, no messaging about it, and every storage failure (private mode, quota, disabled storage) degrades silently — the game simply continues in memory exactly as before.

**Statistics card** — a small quiet centered card (`#stats-card`), fixed z-index 40, following the difficulty-picker pattern: opened only from the win surface and the loss overlay via a "Stats" text affordance (same quiet share-button style, 44px target). It can never appear during active play — opening is gated on an endgame surface being visible, and starting a new game force-closes it — and being `position: fixed` it never moves the board geometry. Inside: a compact muted table (tabular-nums, ink-muted numerals, per-difficulty rows plus the Daily row of the daily challenge mode: started, solved, lost, best time, average solve time, streak), one quiet "Clear" action gated by an inline confirm line ("Clear all statistics? Yes, clear") that removes only the `sudoku.stats` key, and a Close affordance. Dismissal follows the picker pattern: Close button, Escape, outside click; focus returns to the triggering Stats button.

**Personal statistics storage** — local-only, zero telemetry. One JSON object under the `localStorage` key `sudoku.stats` holds, per difficulty: `started`, `solved`, `lost`, `bestSeconds` (null until the first solve), `totalSolveSeconds` (solved games only, for the average), `streak` (consecutive solves without a loss), and `hintsUsed` (total hints consumed across all ended games). The update points are exactly the two end-of-game transitions in `render()` — a solve updates started/solved/best/total/streak, a loss updates started/lost and resets the streak, and both accumulate the game's hint count into hintsUsed — never during play. Partially corrupted entries are silently repaired over zeroed defaults; every storage failure degrades silently and statistics simply do not accumulate. The data never leaves the device: no network call, no service-worker involvement, no share payload ever carries it.

**Daily challenge** — the flagship retention mode, fully offline and deterministic. One puzzle per UTC date, identical worldwide: `puzzle.js` derives the seed multiplicatively from the UTC date key (`key * 2654435761` mod 2³² — the odd multiplier makes it a bijection, so no two dates ever share a seed, and a zero result is remapped because the generator treats 0 as unseeded) and maps the ISO weekday to a fixed difficulty in a non-decreasing weekly ramp: Monday easy, Tuesday medium, Wednesday hard, Thursday–Saturday expert, Sunday master. Generation can never throw for any date: the bounded retries inside `generatePuzzle` are backed by one fallback rule (the seed XORed by the golden-ratio constant). The picker's entry is a full-width accent-filled Daily Challenge button above the difficulty grid, labeled with today's difficulty ("Daily Challenge — Expert"); while a daily is active the passive header label reads "Daily — ⟨difficulty⟩". Once per UTC day: solving the daily records the completion in the schema-versioned `sudoku.daily` key (last completed key, streak count, per-date results — every storage failure degrading silently) and the picker affordance is replaced in-place by a quiet bordered panel with today's result line ("Daily Challenge — 2027-01-02 — Solved — 12:34") and the countdown to the next UTC midnight in muted tabular numerals. The countdown is computed from the clock and ticks only while the picker is open and the page visible — closing the picker or hiding the tab stops the interval, exactly the solve timer's visibility-gating philosophy, so no hidden interval ever runs. The streak (consecutive completed dailies; incremented on consecutive-day completion, restarted at 1 after a gap, displayed zero when the chain is broken — the missed-day reset falls out of the calendar, no timers) appears on the win surface as one quiet factual line ("5 day streak") between the difficulty line and the note — no shame UI, just the number — and as the dedicated Daily row of the statistics table, where all daily games report. Daily share payloads use the exact format `Sudoku Daily — 2027-01-02 — Solved — 12:34 — 5 day streak` in all existing share paths; no emoji grid anywhere. The in-progress save carries the daily date key (schema v3) so a reload keeps the daily identity; starting a daily never touches the remembered difficulty preference or the idle pre-generation slot.

**Staged hint system** — hints are a first-class included feature that teaches rather than solves, deliberately reversing the historical no-hints exclusion. The pure deterministic analyzer (`analyzeHint` in `puzzle.js`) classifies the next logical deduction on the current board using only singles-based techniques in fixed priority order: naked single, hidden single, locked candidates (pointing/claiming), then naked pairs; it returns the technique name, the cell it advances, the digit, and a human explanation in the app's quiet voice. The Hint control in the play-time control row is staged and progressive per target cell: the first press highlights the target cell (accent ring plus tint, stronger than selection so both read at once), the second press on the same target additionally highlights the digit in the number pad, the third press briefly explains the technique in the reserved aria-live status line (an 8-second transient, never placed text). Whenever the analyzer's target changes — the board moved on — the staging restarts at the cell stage on the new target: the analyzer always picks the best next cell itself. Hints never place digits and never reveal the solution directly. When no singles-based technique can advance the board (the terminal state), the status line offers "No hint available — try candidates." instead. Hints are counted per game, persisted in the `sudoku.game` save (`hintsUsed`), exposed in the win surface's result line and in the share text, and accumulated at game end into the per-difficulty `hintsUsed` counter of `sudoku.stats`.

**Status band** — wordmark left; passive difficulty word, the mistake display ("Mistakes n/3" in classic, turning error-red with "— one left" at 2/3; bare "Mistakes n" in counter; "Free play" in free mode) and tabular-nums timer right; `aria-live` message line under the board reserves its height and carries only the subdued win notice (the loss outcome lives in the overlay).

## Performance

- **Zero runtime dependencies, zero network.** Everything is system fonts, one stylesheet and two small scripts; after first load the entire app is served from the service worker cache.
- **New-game generation never blocks the flow.** Puzzle generation (expert/master can take a noticeable moment on slow mobile devices) is hoisted off the click path: the next puzzle is pre-generated during browser idle time — `requestIdleCallback` where available, a deferred `setTimeout` fallback where not — for the currently remembered difficulty and held in a single in-memory slot (never persisted). Starting a new game consumes the slot instantly on a hit and falls back to the synchronous generation of old on a miss or a stale (difficulty-changed) slot; after every use the slot is refilled in idle time. Generation failures are silent there and never change the error behavior of the synchronous path.
- **Pre-generation is invisible to play.** It runs at most one at a time, touches neither the DOM nor game state, is aborted when the page goes hidden, and rescheduled when it becomes visible again — it can never compete with input or rendering.
- **Input handling is allocation-light.** Rendering reuses the 81 cell nodes and pad buttons; state changes toggle classes only (stable-geometry contract above).

## Do's and Don'ts

### Do
- **Do** keep the board the first interactive surface and the dominant object at every viewport.
- **Do** keep all chrome compact and quiet: no element above the board may exceed one line.
- **Do** keep play-time controls quiet: the control row and the undo/redo row are the only action surfaces during play — subdued outline buttons, always in the same place, never reflowing the board.
- **Do** keep new games flowing through the one difficulty picker, whether opened mid-game from the control row or from an endgame surface; keep it reachable from both win and loss.
- **Do** keep geometry stable: overlays never reflow; during play every state change happens in reserved space. The one in-flow insertion is the win surface at endgame, which yields the (inert) pad by a single row and never moves the board.
- **Do** keep one accent for actions and selection only; red/green are semantics.
- **Do** keep touch targets ≥44px (pad/notes ≥48px) and focus-visible outlines everywhere.
- **Do** keep long-press pencilling touch/pen-only and chrome-invisible: no buttons, no icons; mouse and keyboard paths stay identical.
- **Do** keep hints staged and non-committal: cell, then digit, then explanation — never a placement, never a solution reveal; the analyzer stays pure and deterministic.
- **Do** treat haptics as silent enhancement only — never gate gameplay on vibration support.
- **Do** gate all hover styles behind `@media (hover:hover)`; never gate focus.
- **Do** use the fixed rem scale — no fluid clamps on text.
- **Do** preserve tabular numerals on the timer and weight-only given/entry distinction.
- **Do** keep the app fully offline-capable: every runtime asset is precached by the service worker; no code path may require network.

### Don't
- **Don't** add transitions, animations, shadows, glows, or any motion — with exactly one scoped exception: the earned endgame moments described in the Motion rules section (solve cascade, confetti burst, loss error sweep). Nothing else moves.
- **Don't** add external fonts, images, or network-loaded assets.
- **Don't** reintroduce help, rules or onboarding content in any form.
- **Don't** put instructional text above the board.
- **Don't** introduce dark mode or anything beyond the included undo/redo, notes power tools, and hint system. (Undo/redo is now deliberate: the unlimited player-mutation history described above — restart and new game excluded, mistakes never un-counted, never serialized into the save. Hints are now a first-class included feature — the staged-assistance contract documented above. Game-state persistence is now deliberate: the silent single-key `sudoku.game` save described above — invisible, validation-gated, never an end state — together with the remembered difficulty preference. Local-only personal statistics are now deliberate too: the single-key `sudoku.stats` object described above — updated only at game end, silently degrading, never leaving the device — with its quiet endgame-only stats card. The notes power tools are deliberate as well: the historical auto-notes exclusion was consciously reversed — they are a rule-based candidate scanner with scoped clearing whose bulk actions compose with the general undo/redo history, documented above as tools, never a solver or a hint engine.)
- **Don't** let any state change move the board or the number pad.
- **Don't** use overlays for anything but the loss endgame, the pause state, the picker, and the endgame-only statistics card; wins stay inline and subdued.
- **Don't** let statistics reach the network, the service worker, or share payloads — they are local-only by contract, zero telemetry.

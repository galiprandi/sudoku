---
name: Sudoku
description: Clean, light, committed-blue everyday Sudoku app — polished clarity and hierarchy, board-first, stable geometry, big blue touch tiles, minimal motion.
colors:
  page: "#eef2f7"
  surface: "#ffffff"
  ink: "#1f2937"
  ink-muted: "#5b6675"
  accent: "#1a73e8"
  accent-deep: "#1557b8"
  accent-tint: "#d3e3fc"
  hover-tint: "#eaf1fc"
  peer-tint: "#e8f0fe"
  same-tint: "#c9dcfb"
  error: "#c5221f"
  error-tint: "#fce8e6"
  conflict-tint: "#f9e2e0"
  success: "#188038"
  line: "#dde4ec"
  line-strong: "#3c4450"
  focus: "#1a73e8"
  shadow-card: "0 2px 6px rgba(15,23,42,0.08), 0 10px 24px rgba(15,23,42,0.06)"
  shadow-soft: "0 1px 3px rgba(15,23,42,0.07)"
typography:
  wordmark:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
  body:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  cell-entry:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "clamp(1rem, 5.7vw, 1.8rem)"
    fontWeight: 600
  cell-given:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif"
    fontSize: "clamp(1rem, 5.7vw, 1.8rem)"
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
  sm: "10px"
  lg: "12px"
  xl: "16px"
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
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.lg}"
    padding: "var(--space-1) 0"
    height: "56px"
  pad-tile-secondary:
    backgroundColor: "{colors.peer-tint}"
    textColor: "{colors.accent-deep}"
    rounded: "{rounded.lg}"
    height: "56px"
  notes-toggle-active:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.lg}"
    height: "56px"
  control-button:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
    height: "44px"
  endgame-card:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.line}"
    border: "1px"
    rounded: "{rounded.xl}"
    shadow: "{colors.shadow-card}"
    padding: "var(--space-4)"
  board-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    shadow: "{colors.shadow-card}"
  cell:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.accent}"
    rounded: "0"
    size: "1/9 of board width"
  cell-selected:
    backgroundColor: "{colors.accent-tint}"
    textColor: "{colors.accent}"
  status-line:
    backgroundColor: "transparent"
    textColor: "{colors.ink-muted}"
    height: "1.5em"
---

# Design System: Sudoku (committed blue)

**Status: this document records the replacement visual world — a clean, light, committed-blue design language inspired by the clarity and hierarchy of everyday polished Sudoku apps (design principles, not asset copying) — as a full replacement of the previous quiet-slate minimalist look. Product truth and every behavior are unchanged from the earlier world (stable geometry, offline PWA, expert-oriented chrome with no help surface, quiet notes, Medium default + remembered difficulty, endgame sharing and statistics, pause overlay, visibility-gated timer, long-press pencilling, haptics).**

## Overview

**Creative North Star: "The Everyday Blue Board"**

A clean, polished Sudoku app that looks like the ones players already trust: a light gray-blue page, white rounded cards floating on soft shadows, and one committed blue family carrying everything interactive — the filled blue digit tiles of the pad, the bottom action bar, the selection tints on the board. The board is still the page's dominant object and starts at y=47 on a 390px phone; geometry is stable by contract: opening any dialog moves nothing (the difficulty picker, the loss overlay, the pause overlay and the stats card render as floating layers; status lines reserve their height).

The product is oriented to expert players: there is no help, rules or onboarding surface anywhere. The play-time chrome is the instruments of play — mistakes, timer, the pad, one passive difficulty word — plus the bottom action bar (New game, Restart, Pause, Share) sitting in the thumb-reachable zone between the board's status line and the pad. New-game configuration is modal to the picker card, reachable from the action bar mid-game and from both endgame surfaces: a loss opens a floating decision surface (restart the same puzzle / start a new game), a win keeps a subdued inline surface with the same path. Both endgame surfaces also carry quiet sharing (result, app); the action bar's Share offers the in-progress payload mid-game.

## Colors

A committed-blue system: a soft gray-blue page ground, white elevated surfaces, one saturated blue family carrying selection and interaction, semantic red/green strictly for error/success.

### Primary blue family
- **Accent** (#1a73e8): the committed blue. Filled digit tiles and bottom action bar buttons (white on it: 4.51:1, AA for large/bold interactive text), endgame primary action fills, user-entered digits on white cells (4.51:1), selected-cell ring, focus-visible outlines.
- **Accent Deep** (#1557b8): the pressed/hover variant of primary buttons, white-on-blue hover states, small blue-on-tint text (5.24:1 on same-tint, 6.8:1 on white).
- **Accent Tint** (#d3e3fc): selected-cell background — a clearly committed blue fill tint.
- **Peer Tint** (#e8f0fe): light blue wash on row/column/box peers of the selected cell; also the soft surface of the erase/notes tiles.
- **Same Tint** (#c9dcfb): stronger blue tint for cells sharing the selected cell's value, reading as a deeper edge of the same family.
- **Hover Tint** (#eaf1fc): pointer-only hover fill for secondary buttons and options.

### Neutral
- **Page** (#eef2f7): the light gray-blue page ground.
- **Surface** (#ffffff): cells, cards, pickers, overlays — always elevated with a soft shadow when floating.
- **Ink** (#1f2937): dark slate ink — primary text, given digits (14.7:1 on white). **Ink Muted** (#5b6675): status copy, pad counts on soft tiles, share affordances (5.83:1).
- **Line** (#dde4ec): thin light 1px cell separators and card borders. **Line Strong** (#3c4450): thicker dark 2px board border and 3×3 block separators.
- **Focus** (#1a73e8): focus-visible outlines, 2px everywhere interactive.

### Semantic
- **Error** (#c5221f) on **Error Tint** (#fce8e6): wrong entries — soft red, never harsh (4.92:1).
- **Conflict Tint** (#f9e2e0): duplicated digits in a unit, error-ink digits on it (4.69:1).
- **Success** (#188038): solved message and completion state (5.02:1).

**The Committed Blue Rule.** Blue is the one saturated family and it is committed: it fills the pad tiles and action bar buttons, not just thin accents. Red and green appear only as error/success semantics. Nothing else is saturated.

## Typography

**Fonts:** one clean geometric-leaning system sans stack — `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` — everywhere. No web fonts, no downloads (offline PWA preserved).

### Hierarchy
- **Wordmark** (700, 1.25rem): "Sudoku".
- **Card titles** (700, 1rem–1.25rem): pause, loss, picker, stats — heavier weight for headlines.
- **Cell digits** (fluid clamp, ≈55% of the cell: 1rem→5.7vw→1.8rem cap — 1.8rem = 26.5px at a 48px cell = 55%; entries 600, givens 700): weight alone distinguishes given from entry; entries render in the blue accent, givens in dark slate.
- **Notes pencil marks** (600, 0.7rem = 11.2px) fill the full cell box in a 3×3 grid. Placing a digit in a cell automatically erases that digit from the pencil notes of every empty peer cell (same row, column, or 3×3 box) — bookkeeping only: never a mistake, never a focus or geometry change, given cells untouched. On touch and pen, a **long-press (~450ms) on a pad digit** toggles that digit as a note on the selected empty cell directly — no notes-mode round trip, no focus movement, no geometry change, and the trailing click is suppressed so the press never also places the digit. Mouse and keyboard entry are unchanged.
- **Status/timer/stats numerals** (600, 0.8–0.95rem; `tabular-nums` on the timer, mistakes counter, difficulty label and every stats number): mistakes, timer, messages; reserved-height message line.
- **Pad digits** (600, 1.25rem) with the remaining count as a small superscript-style subline (500, 0.7rem, tabular-nums).

## Elevation & Depth

Soft, single-layer shadows, never heavy:
- **Shadow card** (`0 2px 6px rgba(15,23,42,0.08), 0 10px 24px rgba(15,23,42,0.06)`): the board card and every floating card (loss, pause, picker, stats).
- **Shadow soft** (`0 1px 3px rgba(15,23,42,0.07)`): filled blue tiles (pad digits, action bar, primary buttons) so the committed blue reads as a pressed-capable surface.
- Flat fallback: forced-colors mode strips tile shadows; the translucent overlay backdrops stay tonal.

## Shapes

- Radius 12px: the board card, pad tiles (digits, erase, notes).
- Radius 10px: buttons (action bar, primary, secondary, options, quiet text buttons).
- Radius 16px: floating cards (loss, pause, picker, stats).
- The board frame: 2px line-strong border; 3×3 block separators 2px dark, inner cell lines 1px light.

## Layout

Board-first single column. Zones top→bottom: status band (wordmark left; passive difficulty word, mistakes + timer right) → the board card → reserved status line → win surface (hidden until solved; inline, subdued) → **bottom action bar** (always available, reserved from initial load) → mid-game share status line (reserved height) → number pad (3×3 digits, erase, notes tile). Three floating layers: the loss overlay (fixed, translucent page-tint backdrop, centered card, board visible behind), the pause overlay (same pattern), and the difficulty picker card (fixed, centered); plus the endgame-only stats card (fixed).

Measured geometry (headless Chromium, `test-offline.js`):
- Mobile 390×844: the board starts at y=47 — its position unchanged by any state change. The action bar sits between the board's status line and the pad; it is in the layout from initial load, so board geometry is stable across all states (active, paused, picker open, endgame). Compact viewports keep the same rhythm tightened (tighter gaps, smaller body padding); pad tiles never drop below 56px.
- Desktop 1440×900: scrollHeight exactly 900. Board 480×480 at y=47; everything on one screen.
- Stable geometry: during play nothing ever reflows. The loss overlay, pause overlay, picker and stats card are floating layers that move nothing. The one insertion in flow is the win surface, which appears between the status line and the action bar when the game is solved — the pad (inert by then) yields exactly one row; the board and everything above it never move (measured: board top y=47 in both states, one screen). Toggling notes changes no geometry (measured byte-identical rect before/after).
- Safe areas: body padding uses `max(env(safe-area-inset-*), spacing)`; `viewport-fit=cover`; compact mode under 700px viewport height (tighter gaps and spacing only; pad/notes tiles stay at the 56px minimum in every viewport).
- Overlays: loss/pause overlays `position: fixed`, z-index 20, non-modal (never a focus trap); picker z-index 30, stats z-index 40, centered cards, Escape/outside-click dismiss with focus returned to the triggering surface.

## Components

**Board card** — white rounded (12px) card with the soft card shadow, 2px dark frame, thin light grid lines inside, thicker dark 3×3 separators. Geometry never changes across states.

**Cell** — 1:1 button, surface background, entry digits blue 600 / givens dark slate 700. States: selected #d3e3fc + inset 2px accent ring; peers #e8f0fe; same-value #c9dcfb; conflict #f9e2e0 with error-red digits; wrong entry error-red on #fce8e6 (error owns the background over conflict); notes render as a full-cell 3×3 grid at 11.2px; focus-visible 2px #1a73e8 outline (offset −2px); disabled at game over (board dims to 0.72 via opacity only on loss); forced-colors mode swaps the selection ring for a `SelectedItem` outline.

**Number pad** — 3-column grid, 8px gaps, keypad order 1-9 top-left, **big rounded square tiles**: 12px radius, ≥56px tall in every viewport. Digit tiles are the committed blue fill with white digits and a small remaining-count superscript subline (white at 85% opacity); digits completed (count zero) are dimmed — grayed, shadowless, 0.55 opacity — and disabled. Erase spans two columns as a matching soft-blue tile (peer-tint surface, accent-deep ink); the notes tile fills the final slot in the same soft-blue treatment, and its active state commits to the solid blue fill with white ink (plus `aria-pressed`); toggling changes no geometry. Press feedback is a 1px translate; hover tints are pointer-gated (`@media (hover:hover)`); focus-visible is never gated.

**Touch interaction layer** — invisible by design; nothing in the chrome reveals it.
- **Long-press pencilling:** on touch/pen only, holding a pad digit ~450ms (`LONG_PRESS_MS`, armed on `pointerdown`, cancelled on `pointerup`/`pointercancel`/`pointerleave`) toggles that digit as a pencil note on the selected empty, non-given cell. The gesture never enters notes mode, never moves focus, never changes geometry, and its trailing `click` is swallowed exactly once so the press never double-acts as a placement. A quick tap cancels the timer before it elapses and keeps the exact legacy behavior. Mouse `pointerdown` never arms the timer; keyboard activation emits no pointer events at all — both paths are byte-for-byte unchanged.
- **Haptics:** correct placement → `vibrate(10)` tick; a mistake → `vibrate(20)` buzz. The call is wrapped so browsers without `navigator.vibrate` (most desktops) degrade silently — haptics are a bonus, never a dependency.
- **Zoom discipline:** `touch-action: manipulation` on the board container and every pad button suppresses double-tap zoom during fast play without disabling pinch zoom on the page.

**Primary button** (loss-overlay Restart, win-surface New game) — 44px min-height, white on accent, radius 10, soft shadow, press translate, hover/focus accent-deep (pointer only). The loss overlay's New game is the outline variant (accent border on white) so restart reads as the nearest continuation.

**Bottom action bar** — the play-time controls: four large rounded buttons (New game, Restart, Pause, Share) in a four-column grid between the board's status line and the input cluster, thumb-reachable next to the pad: 44px min-height targets, equal sizes, 10px rounded tiles, 0.85rem semibold labels, no icons. New game, Restart and Share are filled blue tiles; Pause is the soft-blue variant whose active state commits to the accent-deep fill (plus `aria-pressed`). The row is in the layout from initial load in every state, so it never moves the board (stable-geometry contract). New game opens the same difficulty picker card mid-game (selecting a difficulty discards the in-progress game immediately, no confirmation; Cancel aborts with no game change). Restart restarts the current puzzle immediately, no confirmation. Pause toggles the pause overlay. Share delivers the in-progress payload (`Sudoku — <Difficulty> — In progress — <elapsed>`) plus the app URL in one share; its copy outcome reports to a reserved-height status line directly under the row.

**Endgame surfaces** — restyled in the same tokens: white rounded (16px) cards on the translucent page-tint backdrop, soft card shadows, blue primary actions.
- **Loss overlay** (`#loss-overlay`): fixed full-viewport layer over a translucent page-tint backdrop (rgba(238,242,247,0.84)) — the board stays visible behind it. Centered card: error-ink title "Game over", muted "3 of 3 mistakes.", a two-column action row (Restart this puzzle / New game), quiet share affordances, and the Stats affordance. `role="dialog"` + `aria-labelledby`, non-modal (never a focus trap); focus moves into the card when the game ends. It appears exactly on loss — never on load, never after a new game begins.
- **Win surface** (`#win-surface`): deliberately subdued — no overlay. The inline message line reads "Puzzle solved." and the surface is a small centered row (New game, Share result, Share app, Stats) that appears inline between the status line and the action bar when the board is solved — never below the fold, even on short viewports — pushing only the now-inert pad down by one row.
- **Sharing** (both surfaces): "Share result" — a single em-dash-separated line carrying the full puzzle identity and outcome: `Sudoku — <Difficulty> — <n> givens — <Solved|Lost> — <mm:ss> — <yyyy-mm-dd>`, where the givens count is computed once from the active puzzle grid at game start and cached, and the date is the zero-padded local calendar date of the share moment — and "Share app" (the app URL). Web Share API where available (user cancellation is not a failure), clipboard fallback otherwise — both work offline; if neither is available the tap resolves to a reserved-height status line ("Copied to clipboard." / "Sharing unavailable.") — never an error, never a dead button.

**Pause overlay** (`#pause-overlay`) — same floating card pattern: fixed full-viewport layer over the translucent page-tint backdrop, centered rounded card with soft shadow, `role="dialog"` + `aria-labelledby`, non-modal. It visually obscures the board so play cannot continue while paused; the timer freezes, mistakes count and board state remain intact, and all pad and board input is ignored. Resume via the Resume button inside the card or the P key (P toggles pause). The timer is visibility-gated independently of pause: elapsed time accrues only while the window is visible AND unpaused.

**Difficulty picker** — a centered rounded card opened from the action bar's New game (mid-game) or an endgame surface's New game action: `role="dialog"` + `aria-labelledby`, title "New game", five 44px options (Easy/Medium/Hard/Expert/Master) — the current difficulty reads as a committed filled blue chip — plus Cancel. Escape and outside-click dismiss and return focus to the triggering surface. First-time players default to Medium; the difficulty chosen for a new game is remembered in `localStorage` (`sudoku.difficulty`) and preselected the next time — storage failures degrade silently to Medium.

**Game-state persistence** — the in-progress game is silently and continuously persisted so a page reload, browser refresh, or accidental tab close never loses it. The whole game lives under one `localStorage` key, `sudoku.game`: a single JSON object carrying a schema version, the puzzle and solution grids, the user values grid, the candidates as sorted digit arrays per cell, the mistake count, the elapsed seconds, and the difficulty. Writes are debounced into one writer that fires on every state mutation, with the timer piggybacking at most once per 5 seconds. On load, before the first render, a save is restored only if it validates completely: matching schema version, 9×9 grids, user values consistent with the puzzle givens, a known difficulty — anything invalid, missing, or corrupted is silently discarded and the fresh-game behavior takes over. End states never restore: solving clears the key outright, and a lost game fails validation. Persistence is invisible by design: no UI, no messaging, and every storage failure degrades silently.

**Statistics card** — a small quiet centered card (`#stats-card`), fixed z-index 40, following the difficulty-picker pattern (rounded card, soft shadow): opened only from the win surface and the loss overlay via a "Stats" text affordance. It can never appear during active play — opening is gated on an endgame surface being visible, and starting a new game force-closes it — and being `position: fixed` it never moves the board geometry. Inside: a compact muted table (tabular-nums, ink-muted numerals, per-difficulty rows: started, solved, lost, best time, average solve time, streak), one quiet "Clear" action gated by an inline confirm line ("Clear all statistics? Yes, clear") that removes only the `sudoku.stats` key, and a Close affordance. Dismissal follows the picker pattern: Close button, Escape, outside click; focus returns to the triggering Stats button.

**Personal statistics storage** — local-only, zero telemetry. One JSON object under the `localStorage` key `sudoku.stats` holds, per difficulty: `started`, `solved`, `lost`, `bestSeconds` (null until the first solve), `totalSolveSeconds` (solved games only), and `streak`. The update points are exactly the two end-of-game transitions in `render()` — never during play. Partially corrupted entries are silently repaired over zeroed defaults; every storage failure degrades silently and statistics simply do not accumulate. The data never leaves the device: no network call, no service-worker involvement, no share payload ever carries it.

**Status band** — wordmark left; passive difficulty word, "Mistakes n/3" (turns error-red with "— one left" at 2/3) and tabular-nums timer right; `aria-live` message line under the board reserves its height and carries only the subdued win notice (the loss outcome lives in the overlay).

## Motion

Minimal and compositor-friendly only:
- **Press feedback**: 1px `translateY` on `:active` for tiles and primary buttons — transform-only, no layout cost.
- **Overlay fade**: a single 160ms opacity fade when the loss/pause overlays appear.
- **Cell state colors**: a 120ms background-color transition so selection sweeps read cleanly.
- `prefers-reduced-motion: reduce` collapses every animation and transition to ~zero duration. Nothing else moves: no transitions on layout, no springs, no orchestrated motion.

## Performance

- **Zero runtime dependencies, zero network.** Everything is system fonts, one stylesheet and two small scripts; after first load the entire app is served from the service worker cache.
- **New-game generation never blocks the flow.** Puzzle generation is hoisted off the click path: the next puzzle is pre-generated during browser idle time — `requestIdleCallback` where available, a deferred `setTimeout` fallback where not — for the currently remembered difficulty and held in a single in-memory slot (never persisted). Starting a new game consumes the slot instantly on a hit and falls back to synchronous generation on a miss or a stale slot; after every use the slot is refilled in idle time.
- **Pre-generation is invisible to play.** It runs at most one at a time, touches neither the DOM nor game state, is aborted when the page goes hidden, and rescheduled when it becomes visible again.
- **Input handling is allocation-light.** Rendering reuses the 81 cell nodes and pad buttons; state changes toggle classes only (stable-geometry contract above).

## Do's and Don'ts

### Do
- **Do** keep the board the first interactive surface and the dominant object at every viewport.
- **Do** keep all chrome compact and clean: no element above the board may exceed one line.
- **Do** keep the bottom action bar large and reachable: four big rounded buttons in the thumb zone near the pad, always in the same place, never reflowing the board.
- **Do** keep new games flowing through the one difficulty picker, whether opened mid-game from the action bar or from an endgame surface; keep it reachable from both win and loss.
- **Do** keep geometry stable: overlays never reflow; during play every state change happens in reserved space. The one in-flow insertion is the win surface at endgame, which yields the (inert) pad by a single row and never moves the board.
- **Do** commit to the blue family: filled blue tiles for digits and actions, blue tints for selection states; red/green are semantics only.
- **Do** keep touch targets ≥44px everywhere and ≥56px pad tiles in every viewport, with visible focus rings everywhere.
- **Do** keep long-press pencilling touch/pen-only and chrome-invisible: no buttons, no icons, no hints; mouse and keyboard paths stay identical.
- **Do** treat haptics as silent enhancement only — never gate gameplay on vibration support.
- **Do** gate all hover styles behind `@media (hover:hover)`; never gate focus.
- **Do** preserve tabular numerals on the timer and stats, and the weight-only given/entry distinction.
- **Do** keep the app fully offline-capable: every runtime asset is precached by the service worker; no code path may require network.

### Don't
- **Don't** add transition-heavy motion, springs, parallax, or orchestrated animation beyond the minimal press/fade set above.
- **Don't** add external fonts, images, or network-loaded assets.
- **Don't** reintroduce help, rules or onboarding content in any form.
- **Don't** put instructional text above the board.
- **Don't** introduce dark mode, undo/redo, auto-notes, or hints. (Game-state persistence remains deliberate: the silent single-key `sudoku.game` save — invisible, validation-gated, never an end state — together with the remembered difficulty preference. Local-only personal statistics remain deliberate too: the single-key `sudoku.stats` object — updated only at game end, silently degrading, never leaving the device — with its quiet endgame-only stats card.)
- **Don't** let any state change move the board or the number pad.
- **Don't** use overlays for anything but the loss endgame, the pause state, the picker, and the endgame-only statistics card; wins stay inline and subdued.
- **Don't** let statistics reach the network, the service worker, or share payloads — they are local-only by contract, zero telemetry.

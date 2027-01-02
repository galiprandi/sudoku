# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary user is a **recurrent player already familiar with Sudoku**: someone who opens the app repeatedly, often on a phone or an installed PWA, and may spend long sessions in front of the screen. Their job is to settle into focused play quickly and keep playing comfortably. Newcomers are a real but explicitly secondary audience; the product does not owe them on-screen teaching, only comprehensibility.

## Product Purpose

A classic 9×9 Sudoku game in the browser — playable, installable as a PWA, and working offline. Success means a recurrent player can start a puzzle in seconds, read the board effortlessly, and finish long sessions without visual fatigue or fighting the interface. This pitch's purpose is to redesign the existing interface as a **quiet, minimalist, low-fatigue instrument** for that player; gameplay scope is unchanged.

## Positioning

A **board-first instrument, not a tutorial page**: the board and input controls dominate the screen, chrome is compact and stable, and long-session ergonomics (muscle-memory placement, calm visual language) outrank first-time-user handholding. A neighboring Sudoku app could copy this only by deliberately sacrificing newcomer scaffolding for recurrent-user efficiency.

## Operating Context

- Mobile/PWA use is the primary scene: one-hand play on a ~390px-wide viewport, often for extended periods.
- Desktop browser use also happens and must stay comfortable.
- Repeated sessions: the same controls must be found in the same place every time; state changes must not move the layout.
- Play happens without a network after first load (offline PWA behavior is preserved).

## Touch Interaction Model

Touch is the primary input of the primary scene, and it carries two expert-grade efficiencies that change no chrome:

- **Long-press pencilling.** Pressing and holding a number-pad digit (~450ms) on a touch or pen pointer toggles that digit as a pencil note on the selected empty cell — without entering or leaving notes mode, without moving focus, and without placing the digit. A normal tap places the digit exactly as before; a long-press never also fires the tap. Mouse and keyboard interaction are completely unaffected.
- **Quiet haptic confirmation.** A correct placement ticks (10ms); a mistake buzzes a beat longer (20ms). Haptics are pure enhancement: where `navigator.vibrate` is absent, play degrades silently — no error, no dependency.
- **No zoom fighting.** Board and pad carry `touch-action: manipulation` so fast repeated tapping never triggers double-tap zoom; pinch zoom on the page is unaffected.

## Capabilities and Constraints

Confirmed functionality that must survive any redesign unchanged: generated puzzles with difficulty selection (Easy/Medium/Hard/Expert/Master) and the new-game flow, notes (pencil marks) mode, configurable mistake policy with three modes (classic 3-mistake game over, counted unlimited, free unchecked), elapsed timer (visibility-gated: it accrues only while the window is visible and the game unpaused), keyboard digit entry, on-screen number pad with erase, restart, always-available play-time controls (New game, Restart, Pause, Share, Hint) rendered as a quiet control row between board and number pad, **unlimited undo/redo of player mutations** (see below), pause with a non-modal overlay that obscures the board and freezes the timer (Resume button or P key), mid-game sharing of progress text with offline clipboard fallback, smart highlighting (peers, same-number, conflicts), automatic erasure of a placed digit from the pencil notes of its peer cells, long-press note entry on the pad, quiet haptic confirmation, accessibility labels, and PWA/offline/cache-update behavior.

**Undo/redo is an included feature** (deliberately reversing the historical exclusion): every player mutation is undoable without a depth limit — digit placements (including the automatic erasure of the placed digit from peer pencil notes, which undo restores exactly), erases, and note toggles. The affordances are two quiet Undo/Redo buttons in a dedicated row of the play-time control surface, plus the keyboard shortcuts Ctrl+Z / Cmd+Z (undo) and Ctrl+Y / Cmd+Y / Ctrl+Shift+Z / Cmd+Shift+Z (redo); the buttons are disabled with `aria-disabled` exactly at the stack boundaries and in end states. The rules: **restart is not undoable** and clears the history; **a new game clears the history**; **undoing a mistake never un-counts it** — mistakes are facts about what happened during play, not states of the board, so the mistake counter (and a lost game) is outside the undoable state. The persisted save deliberately does not carry the history: a restored game always starts with a clean, empty stack, so a reload can never produce corrupted history.

Endgame moments: a solved game earns a quiet celebration — a one-time cascade tinting the solved cells outward from the last placed cell (compositor-only, under 900ms, fully instant under prefers-reduced-motion), a win surface whose celebration headline carries the elapsed time as the hero element with a factual "Solved — <Difficulty>" line and a performance-varying note ("Flawless." at zero mistakes in the correctness-checked modes; free play never claims flawlessness because it never checks), a one-shot micro-confetti burst in the existing accent and neutrals only (self-removing within 2 seconds, no loop), and a single vibrate(30) confirmation with silent degradation. A lost game connects cause and effect with a brief one-time error-tint sweep on the fatal cell before the overlay opens; the loss overlay is titled "Three mistakes." and carries a factual difficulty-and-elapsed-time summary plus a conditional "So close." when fewer than 10 cells remained empty. Losses only exist in classic mistake-policy mode — counter and free mode games never end in a loss. All endgame copy stays quiet and factual — no exclamation marks, no emoji — and all endgame motion is compositor-only, one-shot, non-blocking, and completely disabled under prefers-reduced-motion.

**Hints are a first-class included feature, designed to teach rather than solve.** The Hint control in the play-time control row drives a staged, progressive assistance contract: a pure deterministic analyzer (`analyzeHint` in `puzzle.js`) classifies the next logical deduction on the current board using only singles-based techniques in fixed priority order — naked single, hidden single, locked candidates (pointing/claiming), then naked pairs — and returns the technique name, the cell it advances, the digit, and a human explanation. Each Hint press advances one stage on the analyzer's target cell: first press highlights the target cell, second press on the same target highlights the digit in the number pad, third press briefly explains the technique in the reserved aria-live status line — never placing a digit, never revealing the solution directly. When the analyzer's target changes (the board moved on), the staging restarts at the first stage on the new target; the analyzer always picks the best next cell itself. When no singles-based technique can advance the board, the status line offers "No hint available — try candidates." instead. Hints are counted per game, persisted in the `sudoku.game` save, exposed in the win surface's result line and in the share text ("no hints" honored when zero), and accumulated at game end into a per-difficulty hints-used counter in `sudoku.stats`.

Sharing: end-of-game surfaces offer "Share result" and "Share app". The shared result is a single em-dash-separated line in the exact format `Sudoku — <Difficulty> — <n> givens — <Solved|Lost> — <mm:ss> — <no hints|N hint|N hints> — <yyyy-mm-dd>` (for example `Sudoku — Master — 24 givens — Solved — 12:34 — no hints — 2027-01-01`): the difficulty word, the cached givens count of the active puzzle, the outcome, the elapsed time, the per-game hint count ("no hints" honored when zero), and the zero-padded local calendar date of the share moment. When the mistake policy is not classic, both the win line and the shared result carry a mode suffix (` — free play` or ` — counted play`). The same line echoes on the win surface itself as a quiet muted result line. Daily Challenge results use their own format instead: `Sudoku Daily — <yyyy-mm-dd> — <Solved|Lost> — <mm:ss>` plus ` — <n> day streak` on a solve (for example `Sudoku Daily — 2027-01-02 — Solved — 12:34 — 5 day streak`), where the date is the daily's own UTC date — no emoji grid. "Share app" shares the app URL unchanged. Sharing uses the Web Share API where available with a clipboard fallback; it works fully offline and degrades silently to a quiet status line when neither is available.

**Daily Challenge.** A flagship daily mode, fully offline and deterministic, entered from the new-game picker alongside the five difficulties. The seed is derived from the UTC date (the YYYYMMDD integer) and the difficulty is fixed per UTC weekday — Monday easy, Tuesday medium, Wednesday hard, Thursday/Friday/Saturday expert, Sunday master — so every player worldwide gets the same puzzle each day. If the date-derived seed ever exhausted the generator's bounded retries (it does not in practice), a deterministic xor-folded fallback seed keeps the date's puzzle identical everywhere. Completing the daily marks the UTC day in a schema-versioned `localStorage` record (`sudoku.daily`: version, last completed date, streak, last solve time); the daily can be completed only once per UTC day — after completion the picker entry shows today's result and a countdown to the next UTC midnight, ticking only while the picker is visible and the page is visible (no hidden interval ever runs). The streak counts consecutive completed daily challenges, a missed day resetting it to 1; it is shown on the win surface ("5 day streak") and in the statistics view's Daily row — just the number, no shame UI. In-progress daily games persist through reloads like any game (the save carries the UTC date). Every storage failure degrades silently; the daily never touches the network, the pre-generation slot, or the remembered-difficulty preference.

Confirmed constraints:

- **Deliberate product tradeoff (user-approved):** recurrent-user efficiency is prioritized **even when that sacrifices first-time-user handholding**. Instructional weight may be compressed or moved behind secondary disclosure. The bound: instructions may be secondary, but controls must never become unlabeled, invisible, inaccessible, or impossible to understand mechanically.
- Accessibility is non-negotiable and is not part of the sacrifice: keyboard operation, focus visibility, screen-reader naming, readable contrast, and touch-target quality must all be preserved.
- No dark mode in this redesign; dark mode remains separate, previously built/stale work.
- No new gameplay features beyond the included undo/redo and the included hint system described above (no auto-notes or architecture restructuring). The staged hint system is a first-class included feature, deliberately reversing the historical no-hints exclusion under its teaching-not-solving contract. Silent game-state persistence is a deliberate exception: the in-progress game survives reloads, refreshes, and accidental tab closes via one `localStorage` key (`sudoku.game`, schema-versioned JSON: puzzle, solution, user values, per-cell candidates, mistake count, per-game hints-used count, elapsed seconds, difficulty), written debounced on every state mutation and restored on load only when fully valid (schema match, 9×9 grids, givens-consistent values, known difficulty). End states never restore — a solved board clears the key, a lost game fails validation — and every storage failure (private mode, quota, disabled storage) degrades silently to in-memory play. Persistence has no UI, no messaging, and no user control.

  **Personal statistics are an included local-only feature.** One JSON object under the `localStorage` key `sudoku.stats` holds, per difficulty (easy/medium/hard/expert/master): games started, games solved, games lost, best solve time in seconds, total solve time of solved games (for average computation), the current solve streak (consecutive solves without a loss), and the accumulated hints-used count. Statistics update only when a game **ends** — a solve updates started/solved/best/total/streak, a loss updates started/lost and resets the streak — never during play. Storage failures degrade silently: statistics simply do not accumulate and play is never affected. The stats view is a small quiet card opened from the win surface and the loss overlay via a "Stats" text affordance, dismissable like the difficulty picker (Close, Escape, outside click), showing the numbers per difficulty in a compact muted table with tabular numerals, plus one quiet Clear action (inline confirm) that removes only the `sudoku.stats` key. The card never appears during active play and never moves the board geometry. **The data never leaves the device: no network calls, nothing in the service worker, nothing in share payloads — zero telemetry.**

  **Configurable mistake policy is an included feature.** One `localStorage` string (`sudoku.mistakePolicy`) selects one of three modes, defaulting to classic: **classic** — the incumbent behavior, wrong entries count as mistakes and the third mistake loses the game (loss overlay); **counter** — unlimited play, mistakes are still counted and shown but the game is never lost to them (no loss overlay, ever); **free** — no correctness checking during play at all: no mistake increment, no correct/incorrect entry highlighting, and no conflicts between free-play entries (conflicts against givens still show because they are deterministic). The setting lives in the new-game picker card as a quiet three-option group; choosing a mode persists the preference and applies it to the active game. In classic and counter modes, smart highlighting, haptics, and the peer-note cleanup behave per entry correctness exactly as before; in free mode the peer-note cleanup uses the played digit regardless of correctness, haptics degrade to the neutral tick, and the mistake counter reads "Free play". The loss overlay and all its behaviors occur only in classic mode. The win line and share text include the mode when it is not classic. Statistics rule: solved games in counter/free modes count as solved but never affect best times. Storage failures degrade silently to classic.
- Static web app: no framework, bundler, npm dependency, external font, external image, or network-loaded runtime asset may be introduced. Runtime changes are confined to the existing deployed files (`index.html`, `style.css`, `app.js`, `puzzle.js`, `service-worker.js`, `manifest.json`, existing icons).
- `./validate.sh` must pass; the deployment artifact contract and service-worker update/offline behavior must not regress.
- No motion/animation/delight effects that would tire over repeated use; controls must not move around as state changes. The single scoped exception is the earned endgame moment described above: one-shot, bounded, compositor-only, non-blocking, and fully instant under prefers-reduced-motion.

## Brand Commitments

- Name: **Sudoku** (application name, title, manifest identity — unchanged).
- Voice: quiet, restrained, utilitarian. Controls name their action plainly; no promotional copy.
- The interface's character is an instrument: board-first, low-fatigue, one restrained accent language, muted surfaces, no saturated decorative color or visual noise.

## Evidence on Hand

- The user-approved redesign pitch (product direction, tradeoff record, constraints, rejection criteria) — the binding source for this redesign.
- The existing repository implementation (incumbent UI: `index.html`, `style.css`, `app.js`, `puzzle.js`, `service-worker.js`, `manifest.json`) — incumbent behavior and the visual baseline to be critiqued and documented before replacement.
- Absences: no user research data, no analytics, no screenshots from real users. Nothing may be claimed as user evidence.

## Performance Commitments

- **Starting a new game must never wait for puzzle generation.** The next puzzle for the remembered difficulty is pre-generated during browser idle time (`requestIdleCallback`, with a deferred `setTimeout` fallback where the API is missing) and kept in a single in-memory slot. The new-game flow consumes it instantly when it matches the requested difficulty; any miss or staleness degrades transparently to the previous synchronous generation behavior.
- **Idle work is invisible.** Pre-generation runs at most one at a time, never touches the DOM or game state, is never persisted to storage, aborts when the page is hidden, and silently discards failures — the player can never observe it except as an instant new game.
- **Full offline operation is preserved.** All idle-time work is local computation; no code path requires the network.

## Product Principles

1. **Board first.** The board is the product; everything else is chrome that must earn its pixels.
2. **Recurrent-user efficiency over newcomer explanation** when they conflict — but never over accessibility.
3. **Quiet by default.** Low visual fatigue beats visual stimulation; one restrained accent, muted surfaces, no decoration for decoration's sake.
4. **Stable geometry.** Controls live in fixed places; state changes state, not layout.
5. **Understandable without being taught.** A newcomer may need a moment, but never needs to guess what a control does. (The on-screen help disclosure was removed by the expert-oriented chrome simplification; the product deliberately ships no help/rules surface.)

## Accessibility & Inclusion

Non-negotiable across all redesign work: full keyboard operation with visible focus, screen-reader labels for every control and cell, WCAG-readable contrast, and touch targets sized for real fingers. The newcomer-handholding sacrifice never extends to these.

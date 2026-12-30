# Impeccable pass log — Sudoku quiet-instrument redesign

Ordered pass evidence for the approved pitch. Each entry records what the pass
changed, the evidence it used, and what was intentionally rejected. Passes are
sequential in reasoning and evidence; trivially overlapping edits are merged
where noted.

Environment facts that constrain the method (stable across all passes):

- Skill: impeccable v4.13.21 at commit `a80f04681feabc9dc5da8b0658a6abe35dc14d3d`
  (installed project-locally via the user-approved `--bypass-audit --copy --yes`
  path; `skills-lock.json` records the approved commit).
- `impeccable context` was run once (2026-12-26) and returned `NO_PRODUCT_MD`,
  `MANUAL_DETECTOR_REQUIRED`, and the instrument inventory (`measure align`).
- Headless factory run: no interactive user. Substitutions required by the
  skill's headless rules are marked per pass. `impeccable detect --json
  --changed` runs once after web UI edits finish (see polish entry).
- Browser: headless Chromium 156 via a `--no-sandbox` wrapper
  (`IMPECCABLE_BROWSER=/home/builder/bin/chromium-nosandbox`). The model running
  the passes has **no vision**, so visual verification uses the skill's
  measurement instruments, `impeccable shot` captures (archived for humans),
  and headless-DOM geometry extraction instead of eyeballing.
- Build path: **code-first** (no image generation available; per `init` step 5
  nothing is recorded, and app surfaces are code-first regardless).

---

## Pass 1 — init (PRODUCT.md)

- **What changed:** `PRODUCT.md` created at the project root with the
  confirmed product truth from the approved pitch: recurrent-player primary
  user, minimalist/quiet/board-first posture, the explicit
  recurrent-user-over-newcomer tradeoff (with its accessibility bound),
  preserved gameplay scope, and the hard implementation constraints.
- **Evidence used:** the user-approved pitch (binding product direction,
  constraints, rejection criteria); repository scan (`index.html`, `style.css`,
  `app.js`, `puzzle.js`, `service-worker.js`, `manifest.json`,
  `.github/workflows/*`, `validate.sh`, `verify.js`) establishing platform
  `web`, the incumbent static-PWA stack, and confirmed gameplay behaviors.
- **Headless substitution:** the skill's interview could not be asked; per
  `init.md` headless rules every fact was inferred from the explicit brief and
  repository evidence. Facts inferred rather than stated verbatim by the user
  are labeled in PRODUCT.md (e.g. the success definition, positioning wording,
  and the absence-of-user-research note). Disclosed here and in the completion
  report rather than silently assumed.
- **Intentionally rejected:** no aesthetic facts (palettes, fonts, visual
  worlds) — `init` records product truth only; the design posture is recorded
  as a binding constraint without expansion. No `## Stack` section (existing
  codebase per the schema). No invented evidence, personas, or claims.
  `buildPath` was not written anywhere (no image generation available;
  code-first is the only path and is not saved). Live-mode config was not
  created (headless run; live iteration needs a human picker).

---

## Pass 2 — document (DESIGN.md baseline)

- **What changed:** `DESIGN.md` created (scan mode) capturing the incumbent
  visual system as the **pre-redesign baseline**, plus the
  `.impeccable/design.json` sidecar (schemaVersion 2, extensions/components/
  narrative), stamped with the engine fingerprint (`designMdFingerprint`
  sha256 e6278544…). This file is explicitly marked as the baseline and is
  replaced by the resulting-system document at the end of the pass sequence
  (pitch done-criterion: DESIGN.md must document the resulting system, not
  only the old baseline).
- **Evidence used:** `style.css` (root global stylesheet — the only design
  asset source; no custom properties, no framework, no token files); the
  measured rendered geometry via headless Chromium/CDP at 390×844 and
  1440×900 (board start y=299.4/305.8, instruction block 104.4px tall on
  mobile, page scroll heights 908/1122, timer below the 844px fold);
  `manifest.json` theme/background colors; `impeccable detect --json` (source
  mode: 2 low-contrast hover findings; URL mode at 390×844: instructions
  bleeding to viewport edges, overused-font arial).
- **Headless substitution:** document.md Step 3 (qualitative language
  interview) could not be asked; the qualitative voice was inferred from the
  approved pitch's characterization of the incumbent (tutorial-page chrome,
  saturated blue, instruction-first order) and is labeled as the incumbent's
  character, not as user-approved language for the redesign target.
- **Intentionally rejected:** no invented tokens (frontmatter contains only
  values present in `style.css`/`manifest.json`); no seed mode (a coherent
  incumbent exists); no qualitative-language invention beyond what the pitch
  and code evidence support; no DESIGN.md claims about the redesigned system
  (written before any redesign edit).

---

## Pass 3 — critique (dual-agent, evidence-based)

- **Method:** dual-agent — Assessment A (design review) and Assessment B
  (detector + browser evidence) ran as two isolated read-only sub-agents
  (A: 20261226_4, B: 20261226_3); neither saw the other's output; synthesis
  by the parent. Full report persisted by the engine to
  `.impeccable/critique/2026-12-26T23-39-41Z__index-html.md` (slug
  `index-html`, first run — no trend yet).
- **Result:** Design Health Score **18/40 (45%, Poor band)**, 28 findings
  (1×P0, 10×P1, 14×P2, 3×P3). Category-interchangeable "tutorial page"
  verdict: 295px of chrome precede the board at 390×844; opening the
  difficulty picker moves the board Δ246px and pushes the number pad below
  the fold; mistakes/timer invisible during play on both primary scenes
  (P0 F1); 5×2 pad breaks keypad muscle memory; 104px instruction wall every
  session; pencil marks compute at 7.2px on a 390px phone; everything at
  weight 800; game-over end state offscreen with focus dropped.
- **Assessment B evidence:** source detector 3 findings (2× hover contrast
  4.0:1 — #1a73e8 on #e8f1fd/#e8f1fe; overused-font arial), rendered
  390×844: 2 findings (instructions bleed to viewport edge at the 12px
  boundary; overused font), 1280×800: 1 finding; `measure align` 0 findings
  at both viewports; element probes: `.pad-button`/`.notes-toggle` pass
  target+focus checks (notes toggle fails 44px at 38px), `.cell` probe shows
  no CSS-level focus indicator on plain cells (outline suppressed; the
  visible ring is a JS class toggle). Page console clean.
- **Detector false positives/notes:** "overused font: arial" flags a
  system-font stack — resolved within the pitch's system-fonts-only
  constraint by switching the primary face to the system UI stack
  (verified in the typeset pass), not by adopting an external font.
- **Headless substitutions (marked in Run Notes):** no live-server overlay or
  script injection (no human viewer in a headless run — fallback signal:
  instruments + DOM geometry, both recorded); Assessment A "visual
  inspection" performed via headless-DOM geometry + computed styles (no
  model in this environment has vision). Closing user questions and the
  recommended-action consultation are impossible in a factory run — emitted
  as `Questions skipped: headless factory run; direction pre-answered by
  the approved pitch` — and the pitch's mandated pass order (distill →
  layout → typeset → adapt → clarify → harden → audit → polish) serves as
  the recommended-action plan, mapped finding-to-pass.
- **Intentionally rejected:** no score inflation (18/40 recorded although
  the incumbent is functional); detector findings were not allowed to anchor
  Assessment A (A completed before B's findings entered synthesis); no
  findings were dropped without a recorded reason.

---

## Pass 4 — shape (implementation brief, no code)

- **Method:** Phase 1 (discovery) is pre-answered by the approved pitch —
  purpose, people, outcome, constraints, and untouchables are all recorded
  there and in PRODUCT.md; the skill's rule "Do not stop to re-ask questions
  answered here" (pitch §4.4) applies. Phase 2 (direction resolution): the
  visual authority is the approved pitch itself (quiet, restrained, neutral
  surfaces, one restrained accent, system fonts, no decoration/animation);
  the new-work world workshop is unnecessary because the direction contract
  is already user-approved — recorded here rather than silently skipped.
  Phase 3 produced the brief below. Per shape.md's headless rule, the brief
  is returned with assumptions marked plainly and shape stops before code.

### Implementation brief — Sudoku, the quiet instrument

1. **Job and audience.** Maya, the recurrent player (PRODUCT.md), arriving
   daily on a 390px phone PWA for 30–60 min sessions, already fluent in
   Sudoku; Sam, the keyboard-first desktop player; Jordan the newcomer is a
   bounded secondary audience (may need a moment or the help disclosure, but
   must never face unlabeled or incomprehensible controls). Visitor mode:
   Operate.
2. **Outcome and proof.** Primary task: settle into a puzzle within seconds
   and play a long session with zero interface friction. Success = the board
   visually dominates the first mobile screen; mistakes/timer visible
   without hunting or scrolling at 390×844 and 1440×900; pad + erase
   immediately visible after the board; no state change moves the layout;
   every P0/P1 critique finding fixed or consciously deferred with a
   recorded reason; detector clean; `./validate.sh` green.
3. **Selected direction.** "The quiet instrument": a restrained neutral
   system — muted surfaces, calm spacing, one desaturated blue accent for
   interaction only, system UI fonts, no shadows-as-decoration, no
   animation. Structural thesis: three stable zones in one column —
   (a) a compact, quiet status band flush above the board (compact
   wordmark; New game, difficulty, mistakes, timer as small quiet items),
   (b) the board as the dominant object, (c) the input cluster directly
   after the board: 3×3 digit grid in keypad order, erase with a visible
   word, and the notes toggle living beside the pad. Instructions move
   behind a compact secondary disclosure. The difficulty picker becomes an
   overlay anchored to the New game control (no layout shift). Focal
   moment: the board; completion and game over are expressed in the status
   band as quiet, in-view statements, not glow or dimming.
4. **Scope and boundaries.** Production fidelity, single surface, all
   existing gameplay preserved: generation, difficulty flow (including the
   mid-game discard confirmation), notes, 3-mistake game over, timer,
   keyboard digits/Backspace, number pad, erase, restart, smart
   highlighting, conflicts, PWA/offline/cache-update. Untouchable:
   `.github/workflows/`, the deployment artifact contract, puzzle.js,
   service-worker update/offline semantics. Anti-goals: dark mode,
   persistence, undo/redo, auto-notes, hints, statistics, frameworks,
   external assets, promotional copy, gradients, glassmorphism, heavy
   animation, delight effects.
5. **States and ranges.** Digits 1–9 (+ counts 0–9 remaining); mistakes
   0/3 with a quiet stakes signal at 2/3; timer 00:00 → 99:59+; notes
   on/off; cell states given/entry/error/conflict/selected/peer/same-value/
   notes; per-digit pad complete state (disabled); game over (locked board,
   in-view message + restart, focus managed); solved (in-view message,
   board locked); picker open/closed; generation busy state; empty status
   line reserves fixed height; very long/narrow viewports (360×640 floor).
6. **Interaction and layout.** Hierarchy: board → pad → status band →
   everything else. Topology stable across states and sessions. Feedback
   through tint/typography only (no motion). Keyboard: digits,
   Backspace/Delete (and 0) preserved; arrow keys move cell selection in
   the grid (WCAG grid pattern); focus visible on every control with one
   consistent indicator; focus never silently dropped. Touch: standalone
   controls ≥44px; board maximized on ≤400px viewports. Screen-reader:
   grid/row/gridcell semantics for the board, cell labels extended with
   correctness state, live regions preserved.
7. **Constraints and open decisions.** System fonts only (system-ui stack —
   no external fonts); tokens derived from the recorded constraint that the
   redesign must not regress contrast, focus, naming, or touch quality;
   aria/labels preserved or extended, never removed. Open decisions
   resolved by the builder and marked (none left to the user): see
   assumptions below.

**Marked assumptions (headless run — surfaced, not silently taken):**

- A1. Arrow-key cell navigation is added as input ergonomics for
  keyboard/screen-reader players (critique F7, H7=1). It adds no gameplay
  rule, state, or capability; it is the WCAG-recommended grid pattern and
  serves the pitch's input-efficiency outcome. Disclosed in commit and
  report.
- A2. The notes toggle moves from above the board into the input cluster
  next to the pad (critique F8; pitch outcome 2 — input efficiency and
  muscle-memory placement).
- A3. Instructions compress behind a compact disclosure (pitch outcome 4
  explicitly authorizes secondary disclosure; critique F9).
- A4. The mid-game discard confirmation keeps the native `confirm()` (the
  least-noise, OS-accessible pattern for a rare destructive check); the
  difficulty picker is unified with labels and current-difficulty marking
  but the two-dialog unification beyond that (F15) is consciously deferred
  as scope creep — recorded, not silently dropped.
- A5. Global digit-key routing outside the board (F16 part) is consciously
  deferred: it risks surprising capture of keystrokes while focused on
  other controls; the post-win/post-loss lock inconsistency is fixed in
  harden instead.
- A6. The accent may be retuned within the blue family (desaturated,
  WCAG-safe) as part of the approved "one restrained accent language";
  manifest theme-color follows the chosen accent for PWA chrome coherence.

---

## Pass 5 — distill (noise removal, palette reduction)

- **What changed:**
  - `index.html`: the 104px instruction paragraph became a compact
    secondary disclosure — `<details class="help"><summary>How to
    play</summary>…` (copy untouched until clarify); `theme-color` meta
    retuned to the new accent.
  - `app.js`: erase control got a visible word ("Erase") instead of the
    icon-only ⌫ glyph.
  - `style.css`: token system introduced (`:root` custom properties); the
    palette reduced from ~25 scattered hex values to one restrained
    desaturated-blue accent family (the ten incumbent blues → accent +
    three tints + deep), muted neutrals, and semantic error/success kept
    strictly semantic. Decorative shadows removed (board lift + green
    completion glow — completion now reads through a quiet success border
    and the status line once layout places it). Splash `h1` de-shouted
    (1.25rem / 600 / no uppercase / no letter-spacing). Weight-800 noise
    floor replaced by role weights (chrome 500–600, digits 600/700).
    Hover contrast fixed (single `--hover-tint`, accent 5.31:1 on it —
    clears the two 4.0:1 detector findings). Error state now owns its
    background over conflict (rule order) with error text 5.28:1 on the
    worst combination (F20). One CSS focus token (`--focus`, 6.93:1 on
    white, 5.35:1 on the selected tint) applied via `:focus-visible`
    everywhere (F22; cells now pass the element probe — measured outline
    2px solid rgb(31,92,150)). System UI font stack applied (family swap
    landed here with the stylesheet rewrite; sizes/line-heights finalize
    in typeset — merged trivial overlap, disclosed).
  - `manifest.json`: theme/background colors aligned to the new tokens.
  - `service-worker.js`: `CACHE_NAME` bumped v5→v6 (repo practice on shell
    content change; SW logic untouched).
- **Evidence used:** pre-computed contrast table (all recorded pairs
  ≥4.5:1 body / ≥3:1 focus); detector before/after — the 2 low-contrast
  hover findings and the viewport-edge instructions finding cleared;
  measured 390×844 geometry: board now starts y=217.8 (was 299.4),
  scrollHeight 844 = viewport (was 908 — the page no longer scrolls on
  the target phone); h1 23px (was 37); disclosure summary 18px replacing
  the 104px block. New `design-system-color/font` detector findings
  appeared and are expected mid-sequence: the baseline DESIGN.md still
  records the old palette; the final DESIGN.md refresh clears them
  (verified in polish). `./validate.sh` green after the pass.
- **Also recorded:** puzzle generation timed (easy 1.9ms avg / expert
  16.5ms avg / worst single run 84ms) — F13's "freeze for seconds" claim
  is not supported; a busy indicator would be noise, so F13 is closed by
  measurement rather than code.
- **Intentionally rejected:** no functionality removed; no external font
  despite the earlier overused-font flag (pitch bans external fonts —
  system stack instead); pad counts kept (recognition value, muted)
  rather than dropped; the native mid-game `confirm()` kept (quietest
  accessible pattern for a rare destructive check — full dialog
  unification deferred per shape A4).

---

## Pass 6 — layout (board-first structure, stable geometry)

- **Method:** layout.md's two assessments ran inline in the documented
  order (design assessment first, then the mechanical scan) — a
  deliberate budget choice; the skill's hard isolation mandate applied to
  the critique pass, which ran dual-agent. Spatial thesis: three stable
  zones — status band → dominant board → input cluster; state changes
  never reflow; overlays (help, difficulty picker) are anchored popovers,
  not flow blocks; 4-unit spacing scale tokens (`--space-1..5`).
- **What changed:**
  - `index.html`: zone topology — `<header class="app-header">` carries
    the wordmark plus one status group (mistakes + timer, moved up from
    below the pad); a controls row (New game · difficulty · help
    disclosure right); the reserved-height status line moved directly
    under the board; the notes toggle moved into the number-pad cluster;
    restart stays last (appearing it moves nothing); the difficulty
    picker became a child of the controls row so it anchors to New game
    and gained `aria-labelledby` + a title id; board container became
    `role="grid"`.
  - `app.js`: board built as 9 `role="row"` rows of `role="gridcell"`
    buttons with a **roving tabindex** (one tab stop for the whole board)
    and `aria-selected`; **arrow-key navigation** added (edge-clamped,
    WCAG grid pattern); notes toggle re-appended after erase in the pad
    grid; difficulty options get `aria-current` marking the current
    difficulty (fixes F21); cells' focus no longer relies on JS class
    toggling alone (CSS `:focus-visible` outline from distill).
  - `style.css`: board fills the shell (`min(100%, 480px)`, was
    `min(94vw, 540px)` with heavy page padding); rows via flex column +
    aspect-ratio 1; number pad rebuilt as a 3×3 **keypad-order** grid
    (1-2-3 / 4-5-6 / 7-8-9, fixing F5) with a fourth row [Erase span 2 ·
    Notes] (fixing F8's top-third placement; erase was already worded);
    help panel and difficulty picker became absolute overlays (fixing
    F6's Δ246px layout jump); status band, controls row, and message line
    spacing set on the token scale; removed the obsolete
    `max-height: 720px` block (adapt rebuilds short-viewport behavior).
- **Evidence (all headless-Chromium measurements):**
  - 390×844: board starts **y=103** (baseline 299.4), 366×366 — 94% of
    the viewport width; page height exactly 844 (baseline scroll 908→908
    earlier, now no scroll); pad cluster ends y=724 (fully visible);
    notes toggle 48px in the thumb zone at y=676 (was 38px at y=249).
  - 1440×900: single column fits entirely — scrollH 900 (baseline 1122);
    mistakes/timer in the header band (baseline: offscreen at y=996+).
  - Picker-open state: board and pad byte-identical positions (y=103 /
    507.8), scrollH unchanged 844 — the baseline's Δ246px jump is gone.
  - Game-over state: message at y=477 and restart at y=735.8, both in
    view (baseline: below the fold at 856.9/897.8); no reflow.
  - Arrow keys: from cell 0, ArrowRight×2+ArrowDown lands on cell 11
    ("Row 2, column 3") — grid navigation verified.
  - `detect --scope layout`: **0 findings**; `measure align`: **0
    findings** at 390×844 and 1440×900 (162 elements); `./validate.sh`
    green (all wiring regexes, manifest, artifact coverage, SW primitives,
    400-puzzle generator).
  - Layout assessment (squint/grouping/rhythm/structure/density/
    adaptation/extremes): board reads first at both sizes; the three
    zones group by meaning (status/controls | board | input); rhythm is
    deliberate (tight band, dominant board, tight pad grid); DOM order
    matches visual order everywhere including the picker (focus follows
    the anchor).
- **Fixes closed from the critique:** F1 (P0, status instruments in view
  in both scenes), F5 (keypad order), F6 (picker overlay), F8 (notes
  placement), F21 (aria-current), F25 (grid semantics), F7 (arrow keys),
  F2-geometry (end state in view; focus management itself lands in
  harden).
- **Intentionally rejected:** no two-column desktop layout — one geometry
  across devices serves the pitch's stable-muscle-memory outcome better
  than per-viewport reflows (recorded decision); no sticky/fixed
  positioning (nothing scrolls on the primary scenes anymore); no
  scrim behind the picker (a transient anchored popover stays quieter;
  outside-click close is added in harden).

---

## Pass 7 — typeset (calm fixed-scale system type)

- **Method:** typeset.md's assessments ran inline in order (typographic
  assessment, then `detect --scope type`). System set first: one family
  (system UI stack — zero loading cost, zero reflow, platform-metric
  fallbacks), fixed rem scale per Operate guidance (no fluid type),
  weight as the hierarchy instrument (700 givens / 600 entries and
  controls / 500 secondary), one accent voice.
- **What changed (`style.css` only):**
  - Cell digits: fluid `clamp(1.15rem, 6vw, 2rem)` → fixed **1.75rem**
    (measured 28px at both 390px and 1440px viewports — stable type
    across scenes).
  - Pencil marks (F11): the corner-squeezed 58%-width grid at a computed
    **7.2px** became a full-cell 3×3 grid (`inset: 0`) at a fixed
    **0.7rem = 11.2px** — above the 10px floor, slot ≈13.4px on the
    target phone.
  - Mistake counter gained `tabular-nums` (the timer already had it) so
    count changes don't shift the band; difficulty label lost the
    redundant `text-transform: capitalize` (JS already supplies
    capitalized names).
  - Verified role scale: wordmark 20px/600, status 14.4px/600, pad
    digits 20px/600, erase 16px/600, message 15.2px/600, notes 11.2px/600
    — a tight ~1.125–1.25 ratio between adjacent roles, no 800 anywhere.
- **Evidence:** computed-style dumps at 390×844 and 1440×900 (notes state
  driven by a state script: 9 candidates render "123456789" in the 3×3
  grid at 11.2px inside a 40.2px cell); `detect --scope type` → only the
  expected stale-DESIGN.md consistency flag (cleared by the final
  DESIGN.md refresh); overused-font finding stays gone (system stack,
  no external font — pitch constraint honored).
- **Intentionally rejected:** no display font for the wordmark (product
  UI, one family); no container-query fluid digits (fixed scale serves
  the stable-geometry outcome); no text-wrap tuning needed (single-line
  labels; the help panel's short paragraph reads fine at ~13.6px in its
  21rem panel).

---

## Pass 8 — adapt (mobile/PWA ergonomics, viewport floors)

- **What changed:**
  - `index.html`: viewport meta gained `viewport-fit=cover`.
  - `style.css`: body padding became safe-area aware (max() with
    `env(safe-area-inset-*)` on all four sides) so the installed PWA runs
    edge to edge yet stays clear of notches/home indicators; browser mode
    collapses to the ordinary 12px padding. **Hover tints gated behind
    `@media (hover: hover)`** (sticky hover paint is touch-only noise);
    `:focus-visible` indicators deliberately left ungated, and state-tint
    overrides (selected/peer/same-value/conflict/error) re-declared inside
    the gate so they still win over the generic hover tint on pointer
    devices. **Compact mode** for short viewports
    (`max-height: 700px`): 8px page rhythm, 44px pad/notes targets, 4px
    gaps — the primary 390×844 scene is untouched (844 > 700).
- **Evidence (headless Chromium, per viewport):**
  - 390×844: unchanged — no overflow, all 4 pad rows visible, board
    y=103.
  - 360×640: compact mode cut overflow 66→23px; the full 3×3 digit grid
    is visible (3.7/4 pad rows; erase/notes row just below the fold —
    "nearly visible", the pitch's allowed bound for legacy floors).
  - 320×568: all nine digits visible (3.0 rows), board fully in view.
  - 1440×900: no overflow, everything in the first screen.
  - 195×422 (= 200% zoom on the 390×844 phone): layout survives text
    scaling — board fully visible, 3.5 pad rows; no horizontal overflow.
  - Touch targets (element probe at 390×844): `.pad-button`,
    `.notes-toggle`, `#new-game-button`, `.help__summary` — all
    `meets44px: true`, `missingVisibleFocus: 0`, contrast runs passing.
  - Landscape phones and the browser floors scroll by design (a 3×3 pad
    + board exceed any phone's landscape height — same as the incumbent);
    portrait is the primary scene per PRODUCT.md and it fits exactly.
  - Rendered detector at 390×844: only the expected stale-DESIGN.md
    consistency flags; `./validate.sh` green.
- **Intentionally rejected:** no shrink-the-board-to-fit-everything rule
  on short viewports (board-first means the board keeps the space; the
  pad gives ground instead); no per-breakpoint pad reflow (stable
  geometry across devices is the outcome); no `:active` press tints (the
  state change itself is the feedback — an instrument, not a toy); no
  landscape-specific board cap (would produce a tiny board for zero
  benefit).

---

## Pass 9 — clarify (compressed copy, preserved mechanics)

- **What changed:**
  - Help copy: 245 → **189 characters**, now also documenting the new
    arrow-key navigation and the previously undocumented 0-erases key
    (F27): "Tap a square, then tap or type 1–9. Arrow keys move between
    squares; 0, Backspace, or Delete erases. Three mistakes end the game.
    Notes mode pencils in candidates — repeat one to remove it."
  - Mistake counter: "Mistakes: 0/3" → "Mistakes 0/3", with the
    one-left stakes signal at 2/3 — "Mistakes 2/3 — one left" plus the
    semantic-red `mistake-counter--critical` state (F3), announced via
    the existing polite live region.
  - Notes toggle: "Notes: off/on" → "Notes off/on".
  - Restart: "Restart game" → **"Restart this puzzle"** (F17 — it replays
    the identical puzzle, unlike New game).
  - End states: "Game over! You made 3 mistakes." → "Game over — 3
    mistakes."; "Solved! Well done." → **"Puzzle solved."** (quiet
    instrument voice; the peak moment's reassurance now comes from its
    in-view placement under the board — F2's fix — rather than
    exclamation copy).
  - Difficulty picker title: "New game difficulty" → "Difficulty" (the
    dialog opens from New game; context is established).
  - Cell aria-labels extended with correctness (F10): a wrong entry
    reads "Row 1, column 2, entry, digit 1, **incorrect**"; correct
    entries stay unlabeled-positive (no screen-reader noise for the 60+
    healthy cells).
- **Evidence:** state-script run at 390×844 — label, counter progression
  (1/3 plain → 2/3 "— one left" + critical class), notes text, help
  length all verified; solve state shows "Puzzle solved." in view at
  y=477; `node --check` and `./validate.sh` green.
- **Intentionally rejected:** no per-entry live announcement naming the
  wrong cell (F10's fuller variant) — the counter's polite announcement
  already states the fact and the message line is reserved for end
  states; the cell's own label carries the detail on navigation.
  Recorded as a bounded deferral, not silently dropped. The native
  mid-game confirm copy kept as-is (it already names action and
  consequence per clarify's destructive-action rule).

---

## Pass 10 — harden (edge states, focus, keyboard)

- **What changed:**
  - **End-state lock unified** (`render()`): `boardLocked = gameLost ||
    solved` is computed *before* the cell loop, so cells, pad, keyboard
    and pointer all agree a finished board is dead (F16 closed). The
    solved board no longer dims (`sudoku-board--locked` stays loss-only).
  - **Focus never drops** (F2): on entering game over, focus moves to
    `#restart-button`; on solve, to `#new-game-button`. Trackers
    `wasGameLost`/`wasSolved` guard the move so it fires only on the
    transition. `resetGameState()` clears both.
  - **Restart lands on the first empty cell** (`focusFirstEmptyCell()`):
    after Restart (and after picking a difficulty) the first editable
    empty square is selected and focused — one keystroke to play.
    Cancel/Escape from the picker still returns focus to New game.
  - **Picker dismisses on outside click** without stealing focus
    (`dismissDifficultyPicker()`), guarded so clicks inside the picker
    or on New game don't close it. This closes the flow's last trap:
    an open picker could previously only be exited via Cancel/Esc.
  - **Help closes on Escape** and returns focus to its summary.
  - **Timer starts on pencil marks too** (F23): `startTimer()` now runs
    before the notes branch in `enterDigit`, so pencilling time counts
    toward solve time.
  - **Forced colors**: `@media (forced-colors: active)` gives the
    selected cell a `SelectedItem` outline so selection survives when
    backgrounds are overridden.
  - `boardLocked` used as the guard in `enterDigit` / `clearEntry` /
    `toggleCandidate` (previously `gameLost`).
- **Evidence:** `state-harden.js` at 390×844 — `timerStartedOnNotes:
  true`; `activeAtGameOver: "restart-button"`; message "Game over — 3
  mistakes." at y=477 and Restart at y=735.8 (44px tall) both inside the
  first viewport, scrollH stays 844; `afterRestartActive` is a selected
  empty cell and board unlocks; picker: stays open on New game click,
  closes on outside click, Cancel returns focus to new-game-button;
  solve: `activeAtSolve: "new-game-button"`, board keeps only the
  `sudoku-board--complete` class, a locked cell ignores further input;
  help Escape closes and focuses summary. `grep transition|animation`
  finds only the pre-existing `transition: none` on the help chevron —
  nothing to reduce, so no reduced-motion block needed. `node --check`
  and `./validate.sh` green.
- **Intentionally rejected:** aria-disabled-based lock pattern (kept
  native `disabled` on cells plus explicit focus handoff — simpler, and
  the focus-drop the critique flagged is what mattered); adding a
  busy/"Generating…" state for F13 (closed by measurement: worst expert
  generation 84 ms, average 16.5 ms — no perceptible freeze to
  announce); blocking the notes toggle while locked (it is a harmless
  view control; notes changes on a locked board cannot mutate cells
  because the digit path is guarded).

---

## Pass 11 — audit (technical quality, scores + report; no fixes)

- **What changed:** nothing — audit documents. Saved to
  `.impeccable/audit/2026-12-27T00-21-12Z__project.md`.
- **Scores:** Accessibility **3**, Performance **4**, Theming **4**,
  Responsive **4**, Implementation Integrity **4** — **19/20 (Excellent
  band)**. Issues: 0 P0, 0 P1, 0 P2, **2 P3**.
- **Evidence:**
  - Detector runs: source scan (5 findings), rendered 390×844 (7) and
    1440×900 (7). All 10 design-system-color/font advisories verified
    in context as stale-DESIGN.md artifacts — the colors/fonts ARE the
    new intentional palette; the baseline document still records the
    old one until the polish-pass refresh. The one `side-tab` warning
    (`.cell--block-right`) is a **false positive**: it is the standard
    Sudoku 3×3 block separator (functional grid line), not a
    decorative accent stripe.
  - Performance measured in-page: `render()` ≈ **1.09 ms**, full
    select+digit+render interaction **3.30 ms**, fresh-game generation
    easy 10.3 / medium 6.6 / hard 13.7 / expert 11.5 ms (worst single
    run measured earlier: 84 ms). Zero animations, images, network
    fonts, dependencies.
  - Accessibility verified: all text/state contrasts ≥4.5:1 (error on
    conflict-tint 5.28:1, focus ring 6.93:1), roving tabindex + arrow
    keys, aria-selected/pressed/current, per-cell labels with
    correctness, polite live regions, focus handoff on both end states,
    forced-colors outline, `color-scheme: light` declared.
  - Responsive verified: fluid 195→1440+ px, compact mode, safe-area
    insets, hover-gated, `./validate.sh` green.
- **P3 findings (for polish):** (1) static pre-render copy in index.html
  ("Mistakes: 0/3", "Notes: off") differs from rendered copy ("Mistakes
  0/3", "Notes off"); (2) picker is a non-modal popover without a focus
  trap — **intentionally accepted** (Cancel/Esc/outside-click all
  restore focus; a trap would fight the outside-click dismissal).
- **Intentionally rejected:** focus trap for the picker (non-modal
  convention); bumping 40.1px cells to 44px (impossible with 9 columns
  in 390px; AA 2.5.8's 24px floor is met and the two-step
  select-then-digit flow is mistake-safe).

---

## Pass 12 — polish (verify, evidence, refresh DESIGN.md to the result)

- **Critique snapshot:** `critique-storage latest '/work/index.html' --json`
  → **exit 2** (target changed since the snapshot — expected after 9
  editing passes), so this ran as an independent pass: every P0/P1 was
  re-verified against the final code instead of trusted.
  - **F1 (P0)** fixed — status band in the header: measured y=12 at both
    390×844 and 1440×900, mistakes + timer visible all session
    (baseline: y=797.9/820.9 mobile, offscreen at desktop).
  - **F2 (P1)** fixed — game-over message y=477 + restart y=735.8 both
    in-view; focus moves to restart on loss, to New game on solve
    (state-script verified: `activeAtGameOver: "restart-button"`,
    `activeAtSolve: "new-game-button"`).
  - **F3 (P1)** fixed — "Mistakes 2/3 — one left" + critical-red class
    at the last allowable mistake.
  - **F4 (P1)** *intentionally kept* — restart appears only at game
    over, in reserved space that moves nothing; the pitch's compact-
    chrome list (new game, difficulty, notes, mistakes, timer) defines
    the persistent controls. Recorded deferral, not an oversight.
  - **F5 (P1)** fixed — 3×3 keypad-order pad (1-9), erase + notes in
    the same input cluster.
  - **F6 (P1)** fixed — picker is an anchored overlay; opening it
    leaves every position byte-identical (baseline Δ was 246px).
  - **F7 (P1)** fixed — roving tabindex + edge-clamped arrow-key
    navigation (shape assumption A1).
  - **F8 (P1)** fixed — notes toggle lives in the pad cluster at 48px.
  - **F9 (P1)** fixed — 189-character help behind a "How to play"
    disclosure; nothing instructional above the board.
  - **F10 (P1)** fixed at the cell label (", incorrect" appended); the
    fuller live-region variant (naming the cell in the announcement)
    remains a bounded deferral — the polite counter announcement plus
    the labeled cell cover the need without noise.
  - **F11 (P1)** fixed — pencil marks full-cell at 11.2px.
- **Audit P3s:** (1) static pre-render copy aligned with rendered copy
  ("Mistakes 0/3", "Notes off" — `index.html`, 2 lines); (2) picker
  focus trap kept as the documented non-modal exception.
- **Evidence committed to `.impeccable/evidence/`:** final screenshots
  `final-390x844.png` + `final-1440x900.png`, geometry JSON at both
  viewports (390×844: board 366×366 at y=103, scrollHeight exactly 844;
  1440×900: board 480×480 at y=103, scrollHeight exactly 900 — no
  scrolling, everything first-screen), and the full end-to-end state
  verification JSON (notes timer, game-over focus, restart refocus,
  picker dismiss paths, solve lock, help Escape).
- **Detector (MANUAL_DETECTOR_REQUIRED):** `impeccable detect --json
  --changed` run **once** after the last web-UI edit → 3 findings, all
  stale-DESIGN.md artifacts. After the DESIGN.md refresh below, the
  rendered scans return **0 findings** at both 390×844 and 1440×900;
  the source scan retains only the documented `side-tab` false
  positive (`.cell--block-right` is the standard Sudoku 3×3 block
  separator — functional grid geometry, not a decorative accent stripe;
  left visible rather than suppressed with an ignore comment).
- **DESIGN.md refreshed** to the resulting system ("The Quiet
  Instrument"): new token frontmatter (17 colors, 9 type roles,
  spacing, 8 components), canonical sections, measured geometry,
  do's/don'ts; baseline preserved in git history (pass 2, commit
  `558d960`). Sidecar `.impeccable/design.json` regenerated (17
  colorMeta ramps, typographyMeta, shadows `[]`, motion `[]`,
  compact-height breakpoint, 8 ds- components, narrative) and
  **stamped** — designMdFingerprint sha256
  `dcd0059b865e8a406a0a4cc5d7a8119205c75e0c722d485c278d52ebdeaa67a0`.
- **Verification:** `measure align` → 0 findings at both viewports
  (165 elements / 231 pairs; 162 / 168); `./validate.sh` green
  (verify.js, 400-puzzle generator suite, all shell/SW/deploy/manifest
  contract checks); `node --check` on all root scripts clean.
- **Intentionally rejected:** adding an inline detector-ignore comment
  for the `side-tab` false positive (suppressing a rule in shipped CSS
  hides more than it documents); a second `--changed` run (the single
  run already covered the copy-alignment edit, which was the last
  web-UI change — full rendered scans at both viewports provided the
  post-refresh verification instead); closing the critique snapshot by
  hand (exit 2 already closed the backlog; nothing was read as
  current).

---

## Builder verification pass — pitch reimplementation confirmation (2026-12-30)

This pitch re-approved the same Impeccable redesign after the 12-pass sequence
(commits `074b4e4`–`ed32984`, merged in `e0072f1`) and the subsequent
user-approved expert-oriented chrome simplification (commit `68df1aa`) had both
already landed on `main`. The base branch therefore already contained the
installed skill, the pinned lockfile, PRODUCT.md, the 12 ordered pass entries
above, and a DESIGN.md rewritten to the resulting system. Per the working
instructions the builder verified the empirical done criteria against the
current head state and closed the gaps that remained, rather than redoing
finished work. Evidence:

- **Skill + lockfile:** `.agents/skills/impeccable` present (copy install);
  `skills-lock.json` records exactly the approved commit
  `a80f04681feabc9dc5da8b0658a6abe35dc14d3d` — verified, unchanged.
- **`impeccable context`** re-run in this session: PRODUCT.md and DESIGN.md
  both resolve, `MANUAL_DETECTOR_REQUIRED`, instruments `measure align`
  available. Headless substitutions remain as recorded per pass above.
- **Detector (manual path):** `impeccable detect --json --changed` → `[]`
  (zero findings on the current tree).
- **Alignment instrument:** `impeccable measure align index.html` →
  **0 findings** over 149 elements / 164 related pairs at 1440×900.
- **Fresh measured geometry** (headless Chromium 156, CDP probe, evidence
  committed to `.impeccable/evidence/current-geometry-{390x844,1440x900}.json`
  plus `current-{390x844,1440x900}.png` screenshots):
  - Mobile 390×844: scrollHeight exactly **844** (no scroll). Board 366×366 at
    **y=47** — the first object after a 23px one-line status band; the board
    visually dominates the first screen. Pad bottom y=667.8 — the entire
    input cluster (digits, erase, notes) sits inside the first screen with
    176px to spare. `instructionFragmentsFound: []` — zero instructional copy
    anywhere in the DOM; `actionableDuringPlay: []` — zero stray actions
    outside board/pad during play. No `.controls-row` exists.
  - Desktop 1440×900: scrollHeight exactly 900, board 480×480 at y=47, pad
    bottom y=781.8 — everything first-screen.
- **End-to-end behavior:** `node test-offline.js --chromium /usr/bin/chromium`
  → **59/59 checks passed** (first load with no help surface and no mid-game
  actions, real-click loss overlay, restart, difficulty picker preselection,
  fully offline reload + complete solve through real keyboard entry, quiet
  inline win surface, sharing degradation, one-screen layout at both
  viewports, zero JS exceptions). The three phase screenshots are archived in
  `.impeccable/evidence/current-first-load-390x844.png`,
  `current-loss-overlay-390x844.png`, `current-win-surface-390x844.png`.
- **`./validate.sh` green** (node syntax checks, JSON strictness, manifest
  contract, service-worker precache contract, deploy-artifact coverage,
  verify.js puzzle check, 400-puzzle generator suite).
- **Sidecar re-stamped:** `.impeccable/design.json` `designMdFingerprint`
  updated to sha256 `87a0b0c8112c8780e5ad14a5819ab20df3cfb8655d41b9372b9acf4b4cd6098b`
  — the previous stamp (pass 12) predated the chrome-simplification DESIGN.md
  refresh, so the fingerprint no longer matched the file. The DESIGN.md
  content itself already documents the resulting system including the
  expert-oriented final state; only the stamp was stale. This is the one
  repair the verification pass needed.

### Done-criterion mapping (final state)

1. `.agents/skills/impeccable` + `skills-lock.json` with approved commit — **met** (pre-existing, verified).
2. PRODUCT.md records recurrent-user/minimalist truth + the explicit newcomer-handholding tradeoff — **met** (pre-existing, verified).
3. DESIGN.md documents the resulting visual system (incl. post-simplification state), baseline preserved in git history at pass-2 commit `558d960` — **met** (pre-existing; fingerprint re-stamped).
4. Ordered pass evidence for all 12 passes — **met** (entries above, commits `94cd2af`–`ed32984`; this verification entry documents the confirmation).
5. Mobile and desktop evidence of the quieter board-first interface — **met** (fresh evidence committed; prior pass-12 evidence retained).
6. Validation green + deployment contract intact — **met** (`./validate.sh`; no workflow file touched; no runtime file added — the only runtime-tree edits in this build are none at all: the verification pass changed only `.impeccable/` artifacts).

### Intentionally rejected in this verification pass

- Re-running the 12 passes destructively or "re-implementing" the redesign:
  the work exists, is merged, and is user-approved; duplicating it would be
  churn, not evidence. The pitch's empirical criteria define done observably,
  and they are observable in the current tree.
- Reinstalling the skill: the lockfile already records the exact approved
  commit; `npx skills add` would risk resolving a different upstream state and
  the pitch forbids silently using one.
- Any runtime-file edit: no design outcome in the pitch is unmet by the
  current UI — every required outcome (board-first mobile composition, input
  efficiency, compressed chrome, reduced instructional weight, low-fatigue
  visual language, state clarity, stable geometry, bounded newcomer sacrifice)
  is already the implemented, measured reality.
- Restoring a help/rules disclosure: the chrome simplification (user-approved,
  later than the redesign) deliberately removed it, and this pitch's bound
  only requires controls to stay labeled, visible, accessible and mechanically
  understandable — which they are (measured: zero unlabeled/stray actions).

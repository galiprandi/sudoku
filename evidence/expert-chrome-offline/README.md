# Evidence: expert-oriented chrome simplification (offline + endgame)

Mechanically reproduced evidence for the expert-oriented chrome
simplification pitch. The harness is committed at the repository root:
`test-offline.js` — Node-only (no npm dependencies), driving a real
headless Chromium through the Chrome DevTools Protocol with real DOM
clicks and keyboard events.

## Reproduce

```sh
EVIDENCE_TMP=./.evidence-tmp CHROMIUM_PATH=/usr/bin/chromium node test-offline.js
```

Requires Node 21+ (built-in WebSocket) and a Chromium binary. The run
below was produced with Node 26.15.1 and /usr/bin/chromium.

## What the run proves (see `run-log.txt`, 59/59 checks)

1. **First online load** — Medium default for a first-time visitor, zero
   how-to-play/rules markup, no actionable new-game/difficulty/share
   control and no endgame overlay during active play, only a passive
   difficulty word; a corrupted stored difficulty degrades silently to
   Medium.
2. **Loss** — real clicks into three mistakes show the floating overlay
   (fixed, translucent backdrop, labelled non-modal dialog, board visible
   behind) with both actions (restart same puzzle / new game); the loss
   outcome is never communicated inline; focus lands inside the overlay;
   restart clears it with no spurious reappearance; the picker opens only
   from the overlay, preselects the remembered difficulty, dismisses on
   Escape (focus returned) and outside click; a chosen difficulty
   (Hard) persists to localStorage.
3. **Notes demotion** — borderless, transparent, muted, smaller than the
   digit keys; quiet tint active state; byte-identical geometry across
   toggles; `aria-pressed` semantics; ≥44px target.
4. **Offline** — with the static server killed **and** the network
   emulated offline: reload served from the service-worker cache,
   remembered difficulty restored, full gameplay to a loss, sharing with
   graceful clipboard fallback and quiet status (no exceptions), a new
   game started from the overlay, and a complete solve through real
   keyboard entry reaching the subdued inline win surface with its
   new-game path.
5. **Layout** — one screen, board-first, at 390×844 (board 366×366 at
   y=47; win state keeps the board at y=47 with the whole surface and pad
   inside 844) and 1440×900; zero JavaScript exceptions across all
   phases.

## Screenshots

- `01-first-load-mobile.png` — play-time chrome: instruments only.
- `02-loss-overlay.png` — the floating loss decision surface.
- `03-picker-from-loss.png` — the endgame-only difficulty picker.
- `04-offline-reload.png` — offline reload served from the SW cache.
- `05-offline-win-surface.png` — the subdued inline win surface (offline).

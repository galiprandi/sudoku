# Sudoku

A classic Sudoku game as a progressive web app — playable in your browser, installable, works offline.

**Play it live: <https://galiprandi.github.io/sudoku/>**

## The interface

The app is oriented to expert, recurrent players. During a game the screen carries only the instruments of play — board, number pad, notes, mistakes counter, timer — plus one passive difficulty note; there is no help, rules or onboarding surface, and no control to abandon or reconfigure a game mid-session. New games begin only where a game has just ended: the end-of-game surface offers restart / new game, difficulty selection (first visit starts at Medium; the choice is remembered between sessions), and quiet sharing of the result or of the app. The whole game is playable offline after one online load.

## Development

- `bash validate.sh` — repository validation suite (required to pass before deploy).
- `node verify.js` — verification helper.
- `EVIDENCE_TMP=./.evidence-tmp node test-offline.js` — offline + endgame evidence harness (drives a real headless Chromium; needs a Chromium binary and Node 21+ for the built-in WebSocket, so it is not run by CI).
- Deployment: every merge to `main` runs validation and, if green, publishes the site to GitHub Pages automatically (`.github/workflows/deploy.yml`).

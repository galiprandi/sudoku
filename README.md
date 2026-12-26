# Sudoku

A classic Sudoku game as a progressive web app — playable in your browser, installable, works offline.

**Play it live: <https://galiprandi.github.io/sudoku/>**

## How to play

- Open the URL and select an empty square, then type a digit from 1 to 9.
- Three wrong entries end the game.
- Use Backspace or Delete to erase one of your entries.
- Turn **Notes** on to pencil in candidates; type a candidate again to remove it.
- The game is a PWA: you can install it from your browser and play offline.

## Development

- `bash validate.sh` — repository validation suite (required to pass before deploy).
- `node verify.js` — verification helper.
- Deployment: every merge to `main` runs validation and, if green, publishes the site to GitHub Pages automatically (`.github/workflows/deploy.yml`).

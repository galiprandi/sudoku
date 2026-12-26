---
name: Sudoku
description: Incumbent visual system of the classic Sudoku PWA — recorded as the pre-redesign baseline.
colors:
  page-mist: "#eef2f7"
  surface: "#ffffff"
  ink: "#1d2939"
  ink-strong: "#172033"
  ink-muted: "#526176"
  ink-soft: "#42546c"
  ink-disabled: "#98a2b3"
  accent-blue: "#1a73e8"
  accent-blue-deep: "#1558b0"
  accent-blue-ink: "#1769aa"
  selection-blue: "#d9e8ff"
  hover-tint: "#f2f7ff"
  button-tint: "#e8f1fe"
  peer-blue: "#eef3fa"
  peer-blue-hover: "#e6eef8"
  same-value-blue: "#c3d9f8"
  conflict-red: "#f6cccc"
  error-red: "#c62828"
  error-red-tint: "#fff0f0"
  error-red-tint-strong: "#ffdfe3"
  success-green: "#16794c"
  grid-line: "#b9c4d2"
  grid-strong: "#24324a"
  pad-complete-border: "#d0d7e2"
typography:
  display:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "clamp(2rem, 7vw, 3rem)"
    fontWeight: 700
    letterSpacing: "0.08em"
    textTransform: uppercase
  body:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "clamp(0.9rem, 2.8vw, 1rem)"
    fontWeight: 400
    lineHeight: 1.45
  cell-entry:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "clamp(1.15rem, 6vw, 2rem)"
    fontWeight: 600
  cell-given:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "clamp(1.15rem, 6vw, 2rem)"
    fontWeight: 800
  note:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "clamp(0.45rem, 1.7vw, 0.72rem)"
    fontWeight: 700
  pad-digit:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "clamp(1.2rem, 5vw, 1.6rem)"
    fontWeight: 800
  status:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "clamp(1.05rem, 4vw, 1.35rem)"
    fontWeight: 800
  timer:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "clamp(1rem, 3.8vw, 1.2rem)"
    fontWeight: 800
    fontFeature: "tabular-nums"
rounded:
  sm: "5px"
  md: "6px"
  lg: "8px"
spacing:
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.accent-blue}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    padding: "10px 20px"
    height: "44px"
  button-outlined:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.accent-blue}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
    height: "44px"
  pad-button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.accent-blue-ink}"
    rounded: "{rounded.md}"
    padding: "6px 4px"
    size: "min 44px"
  cell:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.accent-blue-ink}"
---

# Design System: Sudoku (incumbent baseline)

**Status: this document records the pre-redesign baseline only.** Captured by the `document` pass (scan mode) before the approved quiet-instrument redesign changes any pixel. The redesigned system replaces this file at the end of the redesign pass sequence.

## Overview

**Creative North Star: "The Generic Tutorial Page"**

The incumbent is a competent but category-default web page: a mist-gray page (#eef2f7) with a bold uppercase Arial title, a large multi-line instruction paragraph as the first content a visitor reads, a saturated Google-blue action color (#1a73e8) carried by every control, and a floating white board wrapped in a heavy 3px dark border and a soft drop shadow. It reads like a form-with-a-picture-of-a-form — approachable to a first-time visitor, but every chrome element competes with the board for attention, and nothing about the visual language is specific to long, repeated sessions of concentrated play.

**Key Characteristics:**

- Saturated Google-blue (#1a73e8) on every interactive element — one accent, applied without restraint.
- Arial everywhere; uppercase, letter-spaced display heading; 800-weight microtypography on almost all UI text.
- Instruction-first vertical order: title → 245-character paragraph → new-game controls → notes toggle → board.
- Board framed as a floating object: 3px dark border, 6px radius, 12px/30px ambient shadow, on a light page.
- Highlighting handled as flat background tints layered by CSS class order (peer → same-value → conflict).

## Colors

A cool blue-gray neutral family with one saturated blue accent, a red error family, and a green success family.

### Primary
- **Accent Blue** (#1a73e8): every primary action surface — New game, Restart, active Notes toggle, button borders on the number pad, notes toggle outline, and the browser theme color.
- **Accent Blue Deep** (#1558b0): hover/focus state of primary buttons.
- **Entry Blue** (#1769aa): user-entered digits and number-pad digit labels (distinct from the button-blue of chrome).

### Neutral
- **Page Mist** (#eef2f7): page background; also the disabled pad-button fill.
- **Surface** (#ffffff): board cells, buttons, difficulty picker.
- **Ink** (#1d2939): body text; **Ink Strong** (#172033): given digits; **Ink Muted** (#526176): instructions, notes, erase accents; **Ink Soft** (#42546c): mistake counter; **Ink Disabled** (#98a2b3): completed digits on the pad.
- **Grid Line** (#b9c4d2): 1px cell separators; **Grid Strong** (#24324a): board border and 3px box separators.

### Semantic
- **Selection Blue** (#d9e8ff) + inset 3px #3478f6 ring: selected cell.
- **Peer Blue** (#eef3fa), **Same-value Blue** (#c3d9f8): smart-highlight tints.
- **Conflict Red** (#f6cccc) / **Error Red** (#c62828) on **Error Tint** (#fff0f0): wrong entries and duplicates.
- **Success Green** (#16794c): solve status message and the solved-board shadow tint.

**The One Accent Rule.** Blue is the only accent color; red and green exist strictly as semantic error/success signals, never as decoration.

## Typography

**Fonts:** Arial, Helvetica, sans-serif — one family for every role. Detector finding (baseline): Arial registers as an overused face; also the only type identity.

### Hierarchy
- **Display** (700, clamp 2rem→3rem, tracking 0.08em, uppercase): the "SUDOKU" page title.
- **Body** (400, ~1rem, line-height 1.45): the instruction paragraph.
- **Cell digits** (600 entries / 800 givens, clamp 1.15rem→2rem): board digits.
- **Notes** (700, clamp 0.45rem→0.72rem): pencil-mark candidates.
- **Status/microcopy** (700–800, 0.75rem→1.35rem): pad counts, counters, timer, messages — nearly everything is 800-weight.

## Layout

Centered single column (`width: min(94vw, 560px)`, `text-align: center`), vertically centered on tall viewports (`align-items: center`, body padding 24px 12px), flipping to top-aligned under 720px viewport height with tighter paddings.

Measured geometry (headless Chromium, before redesign):

- Mobile 390×844: page scrolls to 908px. Before the board starts at y=299, chrome occupies 299px — title (37px) + instructions (104px) + new-game row (44px) + notes toggle (38px) + margins. The instruction paragraph consumes 12% of the first mobile screen. The number pad sits at y=680–784; the mistake counter and timer land at y=798/821 — the timer partially below the fold.
- Desktop 1440×900: board is 540×540 at y=306; mistake counter and timer render below the 900px fold (page height 1122).
- Board: CSS grid, 9 columns, aspect-ratio 1, width min(94vw, 540px).
- Number pad: 5-column grid, 8px gap — digits 1–5 above, 6–9 + erase below.
- Difficulty picker: stacked block below controls (hidden until New game), 2×2 option grid, 10px gaps.

## Elevation & Depth

Ambient soft shadows lift the board and dialog above the page; no other depth system exists.

**Shadow Vocabulary**
- Board: `0 12px 30px rgb(29 41 57 / 18%)` — solved state swaps to a green-tinted `0 12px 30px rgb(22 121 76 / 24%)`.
- Difficulty picker: `0 8px 24px rgb(29 41 57 / 16%)`.

## Shapes

Radii are small and utilitarian: 5px (notes toggle, restart), 6px (board, pad buttons, primary buttons), 8px (difficulty picker and options). Borders do the structural work: a 3px dark border frames the board, 3px dark lines mark 3×3 boxes, 1px light gray lines separate cells, 2px blue outlines ring interactive controls.

## Components

**Cell** — the board's atom: a 1:1 button, white surface, entry-blue 600-weight digit (given: ink-strong 800), absolute-positioned 3×3 candidate grid (58% width, pointer-events none). States: hover #f2f7ff; selected #d9e8ff + inset 3px #3478f6; peers #eef3fa; same-value #c3d9f8; conflict #f6cccc; error #c62828 on #fff0f0; disabled (game over) via board opacity 0.72.

**Primary button** (New game, Restart): 44px min height, white on accent-blue, radius 6, hover/focus accent-blue-deep.

**Outlined button** (Notes toggle, pad buttons, difficulty options): 2px accent-blue border, blue-ink text on white; Notes active state inverts to blue fill/white text; pad digit button stacks digit + remaining-count.

**Erase button**: outlined in ink-muted instead of blue; glyph ⌫.

**Difficulty picker**: framed dialog (`role="dialog"`, 2px blue border, radius 8, white surface) with a bold title, 2×2 grid of 52px-tall outlined options, and a transparent underline-on-hover Cancel.

**Status line elements**: mistake counter (ink-soft, 800), timer (tabular-nums, 800), aria-live message (green 800; red on game over), restart button hidden until game over.

## Do's and Don'ts

### Do:
- **Do** keep every interactive control at or above 44px minimum touch height.
- **Do** preserve the one-accent structure (blue) with red/green reserved for error/success semantics.
- **Do** keep tabular numerals on the timer so it never jitters.
- **Do** distinguish givens (weight 800) from entries (weight 600) by weight alone.
- **Do** keep highlight tints ordered by strength: peer < same-value < conflict, with the selected-cell ring on top.

### Don't:
- **Don't** add colors outside the recorded families; the incumbent has no other hues.
- **Don't** animate or transition the board or controls — the incumbent is deliberately static.
- **Don't** put instructional text between the controls and the board.

"use strict";

// ---- Game-state persistence ----------------------------------------------
// This block is deliberately self-contained and pure: it is extracted and
// unit-tested by test-offline.js with a mocked window.localStorage. Nothing
// in it may reference the DOM or mutable game state; the wiring below adapts
// it to the live game. Storage is a convenience, never a dependency: every
// failure (private mode, quota, disabled storage) degrades silently and the
// game simply continues in memory.
const MISTAKE_LIMIT = 3;
const GAME_STORAGE_KEY = "sudoku.game";
const GAME_SCHEMA_VERSION = 1;

const DIFFICULTY_DISPLAY_NAMES = {
    easy: "Easy",
    medium: "Medium",
    hard: "Hard",
    expert: "Expert",
    master: "Master"
};

function isValidGrid(grid) {
    return Array.isArray(grid) && grid.length === 9 && grid.every((row) =>
        Array.isArray(row) && row.length === 9
        && row.every((value) => Number.isInteger(value) && value >= 0 && value <= 9));
}

function gridsMatch(first, second) {
    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            if (first[row][column] !== second[row][column]) {
                return false;
            }
        }
    }
    return true;
}

// Structural validation of a restored save. Anything invalid, missing, or
// inconsistent is silently discarded by readSavedGame, falling through to
// the fresh-game behavior. A solved board or a lost game never restores:
// both are end states, and a reload must land in play, not in an outcome.
function isValidSavedGame(saved) {
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
        return false;
    }
    if (saved.version !== GAME_SCHEMA_VERSION) {
        return false;
    }
    if (!DIFFICULTY_DISPLAY_NAMES[saved.difficulty]) {
        return false;
    }
    if (!isValidGrid(saved.puzzle) || !isValidGrid(saved.solution) || !isValidGrid(saved.values)) {
        return false;
    }
    if (!Array.isArray(saved.candidates) || saved.candidates.length !== 81) {
        return false;
    }
    for (const cellCandidates of saved.candidates) {
        if (!Array.isArray(cellCandidates)
            || !cellCandidates.every((digit) => Number.isInteger(digit) && digit >= 1 && digit <= 9)) {
            return false;
        }
    }
    if (!Number.isInteger(saved.mistakeCount) || saved.mistakeCount < 0 || saved.mistakeCount >= MISTAKE_LIMIT) {
        // A mistake count at the limit is a lost game: restore fresh instead.
        return false;
    }
    if (typeof saved.elapsedSeconds !== "number"
        || !Number.isFinite(saved.elapsedSeconds) || saved.elapsedSeconds < 0) {
        return false;
    }
    // Givens consistency: user values must reproduce every puzzle given.
    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            if (saved.puzzle[row][column] !== 0 && saved.values[row][column] !== saved.puzzle[row][column]) {
                return false;
            }
        }
    }
    // A solved board never restores.
    if (gridsMatch(saved.values, saved.solution)) {
        return false;
    }
    return true;
}

function snapshotGameState(state) {
    return {
        version: GAME_SCHEMA_VERSION,
        puzzle: state.puzzle.map((row) => row.slice()),
        solution: state.solution.map((row) => row.slice()),
        values: state.values.map((row) => row.slice()),
        candidates: state.candidates.map((cellCandidates) => [...cellCandidates].sort((a, b) => a - b)),
        mistakeCount: state.mistakeCount,
        elapsedSeconds: state.elapsedSeconds,
        difficulty: state.difficulty
    };
}

function writeSavedGame(storage, snapshot) {
    if (!storage) {
        return;
    }
    try {
        storage.setItem(GAME_STORAGE_KEY, JSON.stringify(snapshot));
    } catch (error) {
        // Unavailable, blocked, or full storage: the game continues in memory.
    }
}

function readSavedGame(storage) {
    if (!storage) {
        return null;
    }
    try {
        const raw = storage.getItem(GAME_STORAGE_KEY);
        if (!raw) {
            return null;
        }
        const parsed = JSON.parse(raw);
        return isValidSavedGame(parsed) ? parsed : null;
    } catch (error) {
        // Unavailable storage or corrupted JSON: silently fall through to a
        // fresh game.
        return null;
    }
}

function clearSavedGame(storage) {
    if (!storage) {
        return;
    }
    try {
        storage.removeItem(GAME_STORAGE_KEY);
    } catch (error) {
        // Silent degradation: nothing depends on the clear succeeding.
    }
}
// ---- End of game-state persistence ----------------------------------------

const boardElement = document.getElementById("board");
const messageElement = document.getElementById("message");
const mistakeCounterElement = document.getElementById("mistake-counter");
const timerElement = document.getElementById("solve-timer");
const restartButton = document.getElementById("restart-button");
const notesToggleButton = document.getElementById("notes-toggle");
const numberPadElement = document.getElementById("number-pad");
const newGameButton = document.getElementById("new-game-button");
const difficultyLabel = document.getElementById("difficulty-label");
const difficultyPicker = document.getElementById("difficulty-picker");
const difficultyCancelButton = document.getElementById("difficulty-cancel");
const difficultyOptionButtons = Array.from(document.querySelectorAll(".difficulty-option"));
const lossOverlay = document.getElementById("loss-overlay");
const lossShareResultButton = document.getElementById("loss-share-result");
const lossShareAppButton = document.getElementById("loss-share-app");
const lossShareStatusElement = document.getElementById("loss-share-status");
const winSurface = document.getElementById("win-surface");
const winNewGameButton = document.getElementById("win-new-game-button");
const winShareResultButton = document.getElementById("win-share-result");
const winShareAppButton = document.getElementById("win-share-app");
const winShareStatusElement = document.getElementById("win-share-status");
const winTimeElement = document.getElementById("win-time");
const winDifficultyElement = document.getElementById("win-difficulty");
const winVerdictElement = document.getElementById("win-verdict");
const lossDetailElement = document.getElementById("loss-detail");
const lossContextElement = document.getElementById("loss-context");
const lossCloseElement = document.getElementById("loss-close");
const controlNewGameButton = document.getElementById("control-new-game");
const controlRestartButton = document.getElementById("control-restart");
const controlPauseButton = document.getElementById("control-pause");
const controlShareButton = document.getElementById("control-share");
const playShareStatusElement = document.getElementById("play-share-status");
const pauseOverlay = document.getElementById("pause-overlay");
const pauseResumeButton = document.getElementById("pause-resume");

// First-time players start at Medium; the difficulty chosen for a new game
// is remembered so the next picker opens with it preselected.
const DEFAULT_DIFFICULTY = "medium";
const DIFFICULTY_STORAGE_KEY = "sudoku.difficulty";

// Storage is a preference, never a dependency: private modes, disabled
// storage or corrupted values degrade silently to the Medium default.
function readStoredDifficulty() {
    try {
        const stored = window.localStorage.getItem(DIFFICULTY_STORAGE_KEY);
        if (stored && DIFFICULTY_DISPLAY_NAMES[stored]) {
            return stored;
        }
    } catch (error) {
        // Unavailable or blocked storage: fall back to the default below.
    }
    return DEFAULT_DIFFICULTY;
}

function persistDifficulty(difficulty) {
    try {
        window.localStorage.setItem(DIFFICULTY_STORAGE_KEY, difficulty);
    } catch (error) {
        // Unavailable or blocked storage: the game still works, the
        // preference simply does not survive the session.
    }
}

// Mutable puzzle/solution state: replaced wholesale on every new game.
// The hardcoded SUDOKU_PUZZLE/SUDOKU_SOLUTION from puzzle.js are only a
// fallback if the generator is unavailable.
let currentPuzzle = SUDOKU_PUZZLE;
let currentSolution = SUDOKU_SOLUTION;
let currentDifficulty = DEFAULT_DIFFICULTY;
// Givens count of the active puzzle: computed once when the puzzle is
// applied and cached, so share text never recomputes it per share.
let currentGivensCount = 0;

const entries = SUDOKU_PUZZLE.map((row) => row.slice());
const candidates = Array.from({ length: 81 }, () => new Set());
const cells = [];
let selectedIndex = null;
let mistakeCount = 0;
let gameLost = false;
let notesMode = false;
let timerHasStarted = false;
let timerStartedAt = null;
let timerIntervalId = null;
let elapsedSeconds = 0;
// Lock the board when the round is over either way (three mistakes or
// solved): no further entries are possible and focus moves to the next
// action. Tracked separately so a transition is detectable exactly once.
let boardLocked = false;
let wasGameLost = false;
let wasSolved = false;
// The loss overlay reveal trails the third mistake by the error-tint sweep,
// so cause and effect connect visually. Reduced motion reveals instantly.
let lossOverlayRevealed = false;
let wasLossOverlayRevealed = false;
let lossRevealTimeoutId = null;
// The last correctly placed cell: origin of the win cascade wave.
let lastPlacedIndex = null;
// The control whose click opened the difficulty picker, so Cancel
// can hand focus back to it (any of the new-game triggers — endgame
// surfaces or the play-time control row).
let difficultyPickerTrigger = null;
// Whether the game is paused (pause overlay visible). While paused all
// board and pad input is ignored and the timer is frozen.
let gamePaused = false;

// Accessing window.localStorage itself can throw (disabled storage); this
// helper degrades that to "no persistence" once per session.
function gameStorage() {
    try {
        return window.localStorage;
    } catch (error) {
        return null;
    }
}

// One debounced writer for every state mutation: rapid bursts (typing,
// note-toggling) collapse into at most one localStorage write, and the
// timer tick piggybacks on the same clock so elapsed time is persisted at
// most once per 5 seconds. All storage failures inside writeSavedGame are
// silent by design.
const SAVE_DEBOUNCE_MS = 200;
const SAVE_TIMER_INTERVAL_MS = 5000;
let saveDebounceId = null;
let lastSaveAt = 0;

function performSave() {
    saveDebounceId = null;
    lastSaveAt = Date.now();
    // A solved board never persists: a debounced write already in flight
    // when the final digit lands must not re-create the save that render()
    // just cleared.
    if (isSolved()) {
        clearSavedGame(gameStorage());
        return;
    }
    writeSavedGame(gameStorage(), snapshotGameState({
        puzzle: currentPuzzle,
        solution: currentSolution,
        values: entries,
        candidates,
        mistakeCount,
        // Persist the full current elapsed time, including any stretch
        // still anchored in timerStartedAt, so a reload never loses the
        // visible-accruing seconds between the 5-second piggyback writes.
        elapsedSeconds: currentElapsedSeconds(),
        difficulty: currentDifficulty
    }));
}

function scheduleSave() {
    if (saveDebounceId !== null) {
        return;
    }
    saveDebounceId = setTimeout(performSave, SAVE_DEBOUNCE_MS);
}

function formatElapsedTime(totalSeconds) {
    // Elapsed time is tracked as a fractional float (sub-second accrual);
    // floor to whole seconds so display and share texts show integer mm:ss.
    const wholeSeconds = Math.floor(totalSeconds);
    const minutes = Math.floor(wholeSeconds / 60);
    const seconds = wholeSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

// ---- Endgame earned-moment experience -------------------------------------
// Pure, testable helpers plus the motion/haptic effects. Every visual effect
// is compositor-only (opacity/transform in the stylesheet), one-shot, and
// fully instant under prefers-reduced-motion: reduce. None of them delays
// or blocks the win surface, the board lock, or input handling.

// Win cascade: the wave steps outward one Chebyshev ring at a time from the
// last placed cell. The furthest ring of a 9x9 board is 8 steps away, so the
// last cell starts at 8 * 40 = 320ms and the 320ms animation ends at 640ms,
// comfortably under the 900ms budget.
const CASCADE_STEP_MS = 40;
const CASCADE_TOTAL_MS = 700;

function cascadeDelayMs(index, originIndex) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    const originRow = Math.floor(originIndex / 9);
    const originColumn = originIndex % 9;
    const distance = Math.max(Math.abs(row - originRow), Math.abs(column - originColumn));
    return distance * CASCADE_STEP_MS;
}

// Loss sweep: error-tint pulse on the third mistaken cell before the overlay
// opens, so cause and effect connect visually. Under reduced motion the
// overlay reveals immediately (the sweep itself is instant via CSS).
const LOSS_SWEEP_MS = 480;

function prefersReducedMotion() {
    return typeof window.matchMedia === "function"
        && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function lossRevealDelayMs() {
    return prefersReducedMotion() ? 0 : LOSS_SWEEP_MS;
}

// Win headline: the hero time, the difficulty line, and a short verdict that
// varies with performance — quiet and factual, no exclamation marks.
function winHeadline(totalSeconds, difficultyKey, mistakes) {
    const difficultyName = DIFFICULTY_DISPLAY_NAMES[difficultyKey] || difficultyKey;
    return {
        time: formatElapsedTime(totalSeconds),
        difficultyLine: `Solved — ${difficultyName}`,
        verdict: mistakes === 0 ? "Flawless." : "Solved."
    };
}

// Empty cells remaining on the board: drives the conditional "So close."
// line on the loss overlay when the board was nearly complete.
function emptyCellCount(entriesGrid) {
    let empty = 0;
    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            if (entriesGrid[row][column] === 0) {
                empty += 1;
            }
        }
    }
    return empty;
}

const NEAR_COMPLETE_EMPTY_THRESHOLD = 10;

// Micro-confetti: a modest one-shot burst (well under 40 pieces) in the
// existing accent and neutral tones only — no new hues.
const CONFETTI_COUNT = 24;
const CONFETTI_COLORS = ["#38648f", "#2f5a85", "#5a6472", "#d3d8de", "#ccd9e8"];

// Test hooks: pure endgame logic exposed for unit coverage in
// test-offline.js. Read-only; the game never reads back through this object.
window.SudokuEndgame = {
    cascadeDelayMs,
    lossRevealDelayMs,
    prefersReducedMotion,
    winHeadline,
    emptyCellCount,
    NEAR_COMPLETE_EMPTY_THRESHOLD,
    CONFETTI_COUNT
};

// Loss time in the overlay's factual subtitle: minutes unpadded, seconds
// padded ("Master — 8:12").
function formatLossTime(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function clearEndgameEffects() {
    for (const cell of cells) {
        cell.classList.remove("cell--cascade");
        cell.classList.remove("cell--loss-sweep");
        for (let ring = 0; ring <= 8; ring += 1) {
            cell.classList.remove(`cell--cascade-ring-${ring}`);
        }
    }
    for (const piece of document.querySelectorAll(".confetti-piece")) {
        piece.remove();
    }
    if (lossRevealTimeoutId !== null) {
        clearTimeout(lossRevealTimeoutId);
        lossRevealTimeoutId = null;
    }
}

// Win cascade: a one-time tint wave sweeping outward from the last placed
// cell. Purely additive: it runs alongside the win surface, never instead
// of it, and touches nothing but per-cell CSS classes and custom properties.
function runWinCascade(originIndex) {
    if (originIndex === null) {
        return;
    }
    for (let index = 0; index < 81; index += 1) {
        const cell = cells[index];
        // The per-cell stagger is carried by ring classes whose delays are
        // fixed in the stylesheet — highlighting stays class-driven, no
        // inline style churn on board cells.
        const ring = cascadeDelayMs(index, originIndex) / CASCADE_STEP_MS;
        cell.classList.add("cell--cascade", `cell--cascade-ring-${ring}`);
    }
    setTimeout(() => {
        for (const cell of cells) {
            cell.classList.remove("cell--cascade");
            for (let ring = 0; ring <= 8; ring += 1) {
                cell.classList.remove(`cell--cascade-ring-${ring}`);
            }
        }
    }, CASCADE_TOTAL_MS + 200);
}

// Micro-confetti: one-shot burst around the win surface. Completely disabled
// under reduced motion; self-removing well inside 2 seconds either way.
function spawnConfetti() {
    if (prefersReducedMotion()) {
        return;
    }
    const fragment = document.createDocumentFragment();
    // All variance is encoded in per-piece data attributes interpreted by
    // the stylesheet — the burst is deterministic per index, which keeps it
    // modest, reproducible, and free of inline style churn. Pieces are
    // absolutely positioned inside the win surface itself, so they spawn
    // around it wherever it lays out (no geometry reads, no inline styles).
    for (let pieceIndex = 0; pieceIndex < CONFETTI_COUNT; pieceIndex += 1) {
        const piece = document.createElement("span");
        piece.className = `confetti-piece confetti-piece--${pieceIndex}`;
        piece.setAttribute("aria-hidden", "true");
        fragment.appendChild(piece);
    }
    winSurface.appendChild(fragment);
    setTimeout(() => {
        for (const piece of document.querySelectorAll(".confetti-piece")) {
            piece.remove();
        }
    }, 1800);
}

// The one-time earned-moment effects of a solve. The win surface itself is
// already visible when this runs — nothing here gates or delays it.
function runWinEffects() {
    runWinCascade(lastPlacedIndex);
    spawnConfetti();
    if (typeof navigator.vibrate === "function") {
        try {
            navigator.vibrate(30);
        } catch (error) {
            // Vibration is a nicety, never a dependency: silent degradation.
        }
    }
}

function updateTimerDisplay() {
    timerElement.textContent = formatElapsedTime(elapsedSeconds);
    // The clock's own mutations are too frequent to persist one-to-one:
    // save elapsed time at most once per 5 seconds.
    if (timerStartedAt !== null && Date.now() - lastSaveAt >= SAVE_TIMER_INTERVAL_MS) {
        performSave();
    }
}

// The clock is an accumulation model: elapsedSeconds counts only time
// that passed while the window was visible and the game unpaused.
// timerStartedAt is the anchor for the currently accruing stretch; it is
// null whenever no accrual happens (paused, hidden tab, or game over).
// Pause and tab-hiding both funnel into pauseTimerAccrual/resumeTimerAccrual,
// so paused + hidden can never double-count or lose time.
function pauseTimerAccrual() {
    if (!timerHasStarted || timerStartedAt === null) {
        return;
    }
    // Fractional seconds survive the handoff between stretches so repeated
    // pause/hidden cycles never lose time; only the display floors.
    elapsedSeconds += (Date.now() - timerStartedAt) / 1000;
    timerStartedAt = null;
    updateTimerDisplay();
}

function resumeTimerAccrual() {
    if (!timerHasStarted || timerStartedAt !== null || gamePaused || document.hidden) {
        return;
    }
    timerStartedAt = Date.now();
}

function timerTick() {
    if (timerStartedAt === null) {
        return;
    }
    const elapsed = elapsedSeconds + (Date.now() - timerStartedAt) / 1000;
    timerElement.textContent = formatElapsedTime(elapsed);
}

function currentElapsedSeconds() {
    if (timerStartedAt === null) {
        return elapsedSeconds;
    }
    return elapsedSeconds + (Date.now() - timerStartedAt) / 1000;
}

function startTimer() {
    if (timerHasStarted) {
        return;
    }

    timerHasStarted = true;
    // elapsedSeconds may already carry a restored game's time (zero for a
    // fresh game), so the clock resumes rather than restarting. The anchor
    // is set through resumeTimerAccrual so visibility and pause gating
    // apply from the very first stretch.
    timerStartedAt = null;
    resumeTimerAccrual();
    updateTimerDisplay();
    timerIntervalId = setInterval(timerTick, 1000);
}

function stopTimer() {
    // Terminal stop (game over or solved): accrue the visible stretch into
    // elapsedSeconds, drop the anchor, and stop the interval entirely.
    pauseTimerAccrual();
    if (timerIntervalId !== null) {
        clearInterval(timerIntervalId);
        timerIntervalId = null;
    }
}

function resetTimer() {
    if (timerIntervalId !== null) {
        clearInterval(timerIntervalId);
    }

    timerHasStarted = false;
    timerStartedAt = null;
    timerIntervalId = null;
    elapsedSeconds = 0;
    updateTimerDisplay();
}

// Page Visibility gating: elapsed time only accrues while the window is
// visible. Hiding the tab freezes accumulation exactly like a pause
// (without touching game state); returning visible restarts the anchor.
// This composes with pause because resumeTimerAccrual re-checks both
// conditions — paused + hidden never double-counts or loses time.
document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        pauseTimerAccrual();
    } else {
        resumeTimerAccrual();
    }
});

function isGiven(index) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    return currentPuzzle[row][column] !== 0;
}

function cellValue(index) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    return entries[row][column];
}

function solutionValue(index) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    return currentSolution[row][column];
}

function selectCell(index) {
    if (gamePaused) {
        return;
    }
    selectedIndex = index;
    render();
}

function candidateValues(index) {
    return [...candidates[index]].sort((first, second) => first - second);
}

function toggleCandidate(index, digit) {
    if (boardLocked || gamePaused || isGiven(index) || cellValue(index) !== 0) {
        return;
    }

    const cellCandidates = candidates[index];
    if (cellCandidates.has(digit)) {
        cellCandidates.delete(digit);
    } else {
        cellCandidates.add(digit);
    }
    scheduleSave();
}

function clearCandidates(index) {
    candidates[index].clear();
}

// Pure candidate bookkeeping: when a digit is placed, that digit stops
// being a valid note in every empty peer cell (same row, column, or 3x3
// box). Filled and given cells keep their (irrelevant) notes untouched;
// nothing here moves focus, changes geometry, or counts as a mistake.
function clearPeerCandidates(index, digit) {
    for (let other = 0; other < 81; other += 1) {
        if (other !== index
            && cellValue(other) === 0
            && sharesUnitWith(index, other)) {
            candidates[other].delete(digit);
        }
    }
}

function clearAllCandidates() {
    for (let index = 0; index < 81; index += 1) {
        clearCandidates(index);
    }
}

function toggleNotesMode() {
    if (gamePaused) {
        return;
    }
    notesMode = !notesMode;
    render();
}

function sharesUnitWith(firstIndex, secondIndex) {
    if (firstIndex === secondIndex) {
        return false;
    }
    const firstRow = Math.floor(firstIndex / 9);
    const firstColumn = firstIndex % 9;
    const secondRow = Math.floor(secondIndex / 9);
    const secondColumn = secondIndex % 9;
    return firstRow === secondRow
        || firstColumn === secondColumn
        || (Math.floor(firstRow / 3) === Math.floor(secondRow / 3)
            && Math.floor(firstColumn / 3) === Math.floor(secondColumn / 3));
}

// True when the cell's non-zero digit is duplicated in its row, column, or
// 3x3 box — regardless of whether the digits are givens or user entries.
function isConflicted(index) {
    const value = cellValue(index);
    if (value === 0) {
        return false;
    }
    for (let other = 0; other < 81; other += 1) {
        if (other !== index && cellValue(other) === value && sharesUnitWith(index, other)) {
            return true;
        }
    }
    return false;
}

function updateCell(index) {
    const button = cells[index];
    const notesElement = button.querySelector(".cell__notes");
    const valueElement = button.querySelector(".cell__value");
    const value = cellValue(index);
    const given = isGiven(index);
    const cellCandidates = candidates[index];
    const showCandidates = !given && value === 0 && cellCandidates.size > 0;
    const row = Math.floor(index / 9) + 1;
    const column = (index % 9) + 1;

    valueElement.textContent = value === 0 ? "" : String(value);
    notesElement.replaceChildren();

    const selectedValue = selectedIndex === null ? 0 : cellValue(selectedIndex);

    if (showCandidates) {
        for (let digit = 1; digit <= 9; digit += 1) {
            const noteElement = document.createElement("span");
            noteElement.className = "cell__note";
            if (selectedValue !== 0 && digit === selectedValue && cellCandidates.has(digit)) {
                noteElement.classList.add("cell__note--active");
            }
            noteElement.textContent = cellCandidates.has(digit) ? String(digit) : "";
            notesElement.appendChild(noteElement);
        }
    }

    const incorrect = !given && value !== 0 && value !== solutionValue(index);

    button.classList.toggle("cell--given", given);
    button.classList.toggle("cell--correct", !given && value !== 0 && value === solutionValue(index));
    button.classList.toggle("cell--has-notes", showCandidates);

    button.classList.toggle("cell--error", incorrect);
    button.classList.toggle("cell--selected", index === selectedIndex);
    button.classList.toggle("cell--peer", selectedIndex !== null && index !== selectedIndex && sharesUnitWith(index, selectedIndex));
    button.classList.toggle("cell--same-value", index !== selectedIndex && selectedValue !== 0 && value === selectedValue);
    button.classList.toggle("cell--conflict", isConflicted(index));
    // Locked boards (game over or solved) disable every cell; focus is
    // moved to the recovery/next action in render() instead of dropping.
    button.disabled = boardLocked;
    // Roving tabindex: exactly one cell (the selected one, or the first cell
    // before any selection) is in the tab order; arrow keys reach the rest.
    button.tabIndex = (selectedIndex === null ? index === 0 : index === selectedIndex) ? 0 : -1;
    button.setAttribute("aria-selected", index === selectedIndex ? "true" : "false");

    const candidateDescription = showCandidates ? `, candidates ${candidateValues(index).join(", ")}` : "";
    // Screen-reader labels carry the correctness state: a wrong entry is
    // announced as such, not only tinted (F10).
    const incorrectDescription = incorrect ? ", incorrect" : "";
    button.setAttribute(
        "aria-label",
        `Row ${row}, column ${column}, ${given ? "given" : "entry"}${value === 0 ? ", empty" : `, digit ${value}`}${incorrectDescription}${candidateDescription}`
    );
}

function remainingCount(digit) {
    let placed = 0;
    for (let index = 0; index < 81; index += 1) {
        if (cellValue(index) === digit && solutionValue(index) === digit) {
            placed += 1;
        }
    }
    return 9 - placed;
}

function updateNumberPad() {
    for (const padButton of padDigitButtons) {
        const digit = Number(padButton.dataset.digit);
        const remaining = remainingCount(digit);
        const countElement = padButton.querySelector(".pad-button__count");
        countElement.textContent = String(remaining);
        const complete = remaining === 0;
        padButton.classList.toggle("pad-button--complete", complete);
        padButton.disabled = complete;
        padButton.setAttribute("aria-label", complete
            ? `Digit ${digit}, complete`
            : `Digit ${digit}, ${remaining} remaining`);
    }
}

function isSolved() {
    for (let index = 0; index < 81; index += 1) {
        if (cellValue(index) !== solutionValue(index)) {
            return false;
        }
    }
    return true;
}

// The loss overlay trails the third mistake by the sweep duration; under
// reduced motion the reveal is immediate and synchronous.
function scheduleLossReveal() {
    const delay = lossRevealDelayMs();
    if (delay === 0) {
        lossOverlayRevealed = true;
        return;
    }
    if (lossRevealTimeoutId === null) {
        lossRevealTimeoutId = setTimeout(() => {
            lossRevealTimeoutId = null;
            lossOverlayRevealed = true;
            render();
        }, delay);
    }
}

function render() {
    // The board locks on both end states (game over and solved) so no
    // input can mutate a finished board and the pad, keys and cells all
    // agree on what is live (F16).
    const solved = isSolved();
    boardLocked = gameLost || solved;

    for (let index = 0; index < 81; index += 1) {
        updateCell(index);
    }

    if (boardLocked) {
        stopTimer();
    }

    // One quiet stakes signal at the last allowable mistake (F3): the
    // counter turns semantic-red and says what is left. The polite live
    // region announces it.
    const mistakesCritical = mistakeCount === MISTAKE_LIMIT - 1;
    mistakeCounterElement.textContent = mistakesCritical
        ? `Mistakes ${mistakeCount}/${MISTAKE_LIMIT} — one left`
        : `Mistakes ${mistakeCount}/${MISTAKE_LIMIT}`;
    mistakeCounterElement.classList.toggle("mistake-counter--critical", mistakesCritical);
    // The notes control is deliberately subdued: a static word label whose
    // state is carried by aria-pressed plus a quiet tint, never by changing
    // its geometry (stable-geometry principle).
    notesToggleButton.setAttribute("aria-pressed", String(notesMode));
    notesToggleButton.classList.toggle("notes-toggle--active", notesMode);
    // The end of a game is a decision moment, not inline text: a loss gets
    // the floating overlay, a win promotes its notice into the celebration
    // headline on the inline win surface. The reserved message line stays
    // empty at endgame (its height is reserved either way, so geometry is
    // stable); it only ever carries non-terminal transient feedback.
    messageElement.textContent = "";
    boardElement.classList.toggle("sudoku-board--complete", solved && !gameLost);
    boardElement.classList.toggle("sudoku-board--locked", gameLost);

    // The win headline: the elapsed time as hero, the difficulty line, and
    // a short verdict that varies with performance. Idempotent, so it is
    // simply maintained on every render of a solved board.
    if (solved && !gameLost) {
        const headline = winHeadline(Math.floor(currentElapsedSeconds()), currentDifficulty, mistakeCount);
        winTimeElement.textContent = headline.time;
        winDifficultyElement.textContent = headline.difficultyLine;
        winVerdictElement.textContent = headline.verdict;
    }

    // The loss subtitle: factual and humane — difficulty and elapsed time,
    // plus a conditional closing line when the board was nearly complete.
    if (gameLost) {
        const difficultyName = DIFFICULTY_DISPLAY_NAMES[currentDifficulty] || currentDifficulty;
        lossDetailElement.textContent = "3 of 3 mistakes.";
        lossContextElement.textContent = `${difficultyName} — ${formatLossTime(Math.floor(currentElapsedSeconds()))}`;
        lossCloseElement.hidden = !(emptyCellCount(entries) < NEAR_COMPLETE_EMPTY_THRESHOLD);
    }

    // The overlay reveal trails the third mistake by the error-tint sweep.
    if (gameLost && !lossOverlayRevealed) {
        scheduleLossReveal();
    }

    // Endgame surfaces track their states on every render, so they appear
    // exactly when a game ends, never on load, and never after a new game
    // has begun (gameLost/solved are both false again by then).
    // The element follows the lost state on every render — hidden when the
    // game is not lost, and additionally hidden during the one-time sweep
    // beat before the reveal, so assistive tech and visibility always agree.
    lossOverlay.hidden = !gameLost ? true : !lossOverlayRevealed;
    winSurface.hidden = !(solved && !gameLost);

    // A solved board never restores: the save is cleared exactly once when
    // the solved state is entered (re-clearing on every render is harmless
    // but wasteful). A lost game needs no action here: its saved mistake
    // count is at the limit, which the restore validation already discards.
    if (solved && !gameLost && !wasSolved) {
        clearSavedGame(gameStorage());
    }

    // On entering an end state, focus moves to the one recovery or next
    // action instead of being dropped when the cells disable (F2). The
    // loss focus lands when the overlay actually reveals.
    if (gameLost && !wasGameLost) {
        // transition handled by scheduleLossReveal above
    }
    if (gameLost && lossOverlayRevealed && !wasLossOverlayRevealed) {
        restartButton.focus();
    }
    if (solved && !gameLost && !wasSolved) {
        winNewGameButton.focus();
        runWinEffects();
    }
    wasGameLost = gameLost;
    wasLossOverlayRevealed = gameLost && lossOverlayRevealed;
    wasSolved = solved && !gameLost;
    updateNumberPad();
}

function enterDigit(digit) {
    if (boardLocked || gamePaused || selectedIndex === null || isGiven(selectedIndex)) {
        return;
    }

    // The clock starts on the first interaction of any kind: pencilling
    // candidates is solving time too (F23).
    startTimer();
    if (notesMode) {
        toggleCandidate(selectedIndex, digit);
        render();
        return;
    }

    const row = Math.floor(selectedIndex / 9);
    const column = selectedIndex % 9;
    entries[row][column] = digit;
    clearCandidates(selectedIndex);

    if (digit !== solutionValue(selectedIndex)) {
        mistakeCount += 1;
        gameLost = mistakeCount >= MISTAKE_LIMIT;
        if (gameLost) {
            // The third mistake gets a one-time error-tint sweep on the
            // mistaken cell before the overlay opens, connecting cause and
            // effect. Compositor-only, instant under reduced motion.
            cells[selectedIndex].classList.add("cell--loss-sweep");
        }
    } else {
        clearPeerCandidates(selectedIndex, digit);
        lastPlacedIndex = selectedIndex;
    }

    scheduleSave();
    render();
}

function clearEntry() {
    if (boardLocked || gamePaused || selectedIndex === null || isGiven(selectedIndex)) {
        return;
    }

    const row = Math.floor(selectedIndex / 9);
    const column = selectedIndex % 9;
    entries[row][column] = 0;
    clearCandidates(selectedIndex);
    scheduleSave();
    render();
}

function handleKeydown(event) {
    if (gamePaused) {
        // While paused all board input is ignored (the overlay owns input).
        event.preventDefault();
        return;
    }

    if (/^[1-9]$/.test(event.key)) {
        event.preventDefault();
        enterDigit(Number(event.key));
        return;
    }

    if (event.key === "Backspace" || event.key === "Delete" || event.key === "0") {
        event.preventDefault();
        clearEntry();
        return;
    }

    if (event.key === "ArrowLeft" || event.key === "ArrowRight"
        || event.key === "ArrowUp" || event.key === "ArrowDown") {
        // Grid navigation: arrow keys move cell selection and focus without
        // wrapping past the board edges. The board uses a roving tabindex,
        // so Tab reaches one cell and arrows cover the rest (WCAG grid pattern).
        event.preventDefault();
        const current = selectedIndex === null ? 0 : selectedIndex;
        let row = Math.floor(current / 9);
        let column = current % 9;
        if (event.key === "ArrowLeft") {
            column = Math.max(0, column - 1);
        } else if (event.key === "ArrowRight") {
            column = Math.min(8, column + 1);
        } else if (event.key === "ArrowUp") {
            row = Math.max(0, row - 1);
        } else {
            row = Math.min(8, row + 1);
        }
        const next = row * 9 + column;
        selectCell(next);
        cells[next].focus();
    }
}

// Board construction: 9 rows of 9 cells so the board carries real grid
// semantics (role=grid > role=row > role=gridcell) and one tab stop per
// board (roving tabindex; arrow keys navigate).
const boardRows = [];
for (let rowIndex = 0; rowIndex < 9; rowIndex += 1) {
    const rowElement = document.createElement("div");
    rowElement.className = "board-row";
    rowElement.setAttribute("role", "row");
    boardElement.appendChild(rowElement);
    boardRows.push(rowElement);
}

for (let index = 0; index < 81; index += 1) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    const button = document.createElement("button");
    const notesElement = document.createElement("span");
    const valueElement = document.createElement("span");

    button.type = "button";
    button.className = "cell";
    button.dataset.index = String(index);
    button.setAttribute("role", "gridcell");
    button.tabIndex = index === 0 ? 0 : -1;
    notesElement.className = "cell__notes";
    notesElement.setAttribute("aria-hidden", "true");
    valueElement.className = "cell__value";
    button.append(notesElement, valueElement);

    if (column === 2 || column === 5) {
        button.classList.add("cell--block-right");
    } else if (column !== 8) {
        button.classList.add("cell--line-right");
    }

    if (row === 2 || row === 5) {
        button.classList.add("cell--block-bottom");
    } else if (row !== 8) {
        button.classList.add("cell--line-bottom");
    }

    button.addEventListener("click", () => {
        button.focus();
        selectCell(index);
    });
    button.addEventListener("focus", () => selectCell(index));
    boardRows[row].appendChild(button);
    cells.push(button);
}

function resetGameState() {
    for (let row = 0; row < 9; row += 1) {
        entries[row] = currentPuzzle[row].slice();
    }
    clearAllCandidates();
    selectedIndex = null;
    mistakeCount = 0;
    gameLost = false;
    notesMode = false;
    boardLocked = false;
    wasGameLost = false;
    wasSolved = false;
    lossOverlayRevealed = false;
    wasLossOverlayRevealed = false;
    lastPlacedIndex = null;
    clearEndgameEffects();
    // A fresh or restarted puzzle is never paused: clear any leftover pause
    // state quietly (no focus movement — focus is owned by the callers).
    gamePaused = false;
    pauseOverlay.hidden = true;
    controlPauseButton.classList.remove("control-button--active");
    controlPauseButton.setAttribute("aria-pressed", "false");
    writeShareStatus(lossShareStatusElement, "");
    writeShareStatus(winShareStatusElement, "");
    writeShareStatus(playShareStatusElement, "");
    resetTimer();
}

// After a restart or a new puzzle, land the player on the first empty
// square so the first digit is one keystroke away.
function focusFirstEmptyCell() {
    const nextEmpty = cells.findIndex((_, index) => !isGiven(index) && cellValue(index) === 0);
    if (nextEmpty !== -1) {
        selectCell(nextEmpty);
        cells[nextEmpty].focus();
    }
}

function restartGame() {
    resetGameState();
    // The restart overwrites the save: the stored state is now this same
    // puzzle in its pristine starting position, so a reload resumes the
    // restarted game rather than the abandoned attempt.
    scheduleSave();
    render();
    focusFirstEmptyCell();
}

function applyGeneratedGame(generated) {
    currentPuzzle = generated.puzzle;
    currentSolution = generated.solution;
    currentDifficulty = generated.difficulty;
    currentGivensCount = generated.puzzle.flat().filter((value) => value !== 0).length;
    difficultyLabel.textContent = DIFFICULTY_DISPLAY_NAMES[currentDifficulty] || currentDifficulty;
    resetGameState();
    // A new game overwrites whatever was saved before: the old in-progress
    // puzzle is deliberately abandoned the moment the new one exists.
    scheduleSave();
    render();
}

function startNewGame(difficulty) {
    const requested = DIFFICULTY_DISPLAY_NAMES[difficulty] ? difficulty : DEFAULT_DIFFICULTY;
    const generated = generatePuzzle(requested);
    // The chosen difficulty is remembered so the next new-game flow opens
    // with it preselected; storage failures degrade silently.
    persistDifficulty(generated.difficulty);
    applyGeneratedGame(generated);
}

// Sharing lives only on end-of-game surfaces: a loss overlay or a solved
// surface is the only place the outcome exists to share, and the play-time
// interface carries no share affordances of any kind. Both payloads work
// fully offline: the Web Share API is used where available, and the
// clipboard fallback needs no network. Every failure degrades to a quiet
// status line — never an error, never a dead button.

function resultShareText() {
    const difficultyName = DIFFICULTY_DISPLAY_NAMES[currentDifficulty] || currentDifficulty;
    const outcome = gameLost ? "Lost" : "Solved";
    const now = new Date();
    // Short zero-padded calendar date of the share moment (local time).
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    return `Sudoku — ${difficultyName} — ${currentGivensCount} givens — ${outcome} — ${formatElapsedTime(currentElapsedSeconds())} — ${date}`;
}

function appShareUrl() {
    return window.location.href.split("#")[0];
}

function writeShareStatus(statusElement, text) {
    statusElement.textContent = text;
}

async function copyShareText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        return;
    }
    throw new Error("clipboard-unavailable");
}

async function deliverShare(statusElement, shareData) {
    writeShareStatus(statusElement, "");
    if (typeof navigator.share === "function") {
        try {
            await navigator.share(shareData);
            return;
        } catch (error) {
            if (error && error.name === "AbortError") {
                // The player closed the native share sheet; not a failure.
                return;
            }
            // A real share failure falls through to the clipboard, which is
            // inherently offline-capable.
        }
    }
    try {
        const fallbackText = shareData.url ? `${shareData.text} ${shareData.url}` : shareData.text;
        await copyShareText(fallbackText);
        writeShareStatus(statusElement, "Copied to clipboard.");
    } catch (error) {
        writeShareStatus(statusElement, "Sharing unavailable.");
    }
}

function shareResult(statusElement) {
    return deliverShare(statusElement, {
        title: "Sudoku result",
        text: resultShareText()
    });
}

// Mid-game share payload: quiet progress text, same offline delivery path
// (Web Share API, clipboard fallback, silent degradation in the status line).
function progressShareText() {
    const difficultyName = DIFFICULTY_DISPLAY_NAMES[currentDifficulty] || currentDifficulty;
    return `Sudoku — ${difficultyName} — In progress — ${formatElapsedTime(currentElapsedSeconds())}`;
}

// The single Share control shares progress and app together: the payload
// carries the progress text plus the app URL, so one quiet affordance
// offers both without adding a second button to the control row.
function shareProgress(statusElement) {
    return deliverShare(statusElement, {
        title: "Sudoku",
        text: progressShareText(),
        url: appShareUrl()
    });
}

function shareApp(statusElement) {
    return deliverShare(statusElement, {
        title: "Sudoku",
        text: "Play Sudoku",
        url: appShareUrl()
    });
}

function openDifficultyPicker(trigger) {
    // Mark the current difficulty so the player recognizes it instead of
    // recalling it (aria-current plus a visual cue from the stylesheet).
    for (const optionButton of difficultyOptionButtons) {
        optionButton.setAttribute(
            "aria-current",
            optionButton.dataset.difficulty === currentDifficulty ? "true" : "false"
        );
    }
    difficultyPickerTrigger = trigger;
    difficultyPicker.hidden = false;
    const activeOption = difficultyOptionButtons.find((button) => button.dataset.difficulty === currentDifficulty);
    (activeOption || difficultyOptionButtons[0]).focus();
}

function closeDifficultyPicker() {
    difficultyPicker.hidden = true;
    const trigger = difficultyPickerTrigger;
    difficultyPickerTrigger = null;
    if (trigger) {
        trigger.focus();
    }
}

// Dismiss the picker without moving focus: used for clicks that land
// outside it (the click target keeps its own focus).
function dismissDifficultyPicker() {
    difficultyPicker.hidden = true;
    difficultyPickerTrigger = null;
}

// New games begin from the endgame surfaces (loss overlay, win surface)
// or from the always-available play-time control row. Mid-game selection
// of a difficulty discards the in-progress game without confirmation;
// Cancel aborts with no game change.
function handleNewGameClick(event) {
    openDifficultyPicker(event.currentTarget);
}

const padDigitButtons = [];

function restoreCellFocus() {
    if (selectedIndex !== null) {
        cells[selectedIndex].focus();
    }
}

for (let digit = 1; digit <= 9; digit += 1) {
    const padButton = document.createElement("button");
    padButton.type = "button";
    padButton.className = "pad-button";
    padButton.dataset.digit = String(digit);
    padButton.setAttribute("aria-label", `Digit ${digit}`);

    const digitElement = document.createElement("span");
    digitElement.className = "pad-button__digit";
    digitElement.textContent = String(digit);
    const countElement = document.createElement("span");
    countElement.className = "pad-button__count";
    countElement.setAttribute("aria-hidden", "true");
    padButton.append(digitElement, countElement);

    padButton.addEventListener("click", () => {
        enterDigit(digit);
        restoreCellFocus();
    });
    numberPadElement.appendChild(padButton);
    padDigitButtons.push(padButton);
}

const eraseButton = document.createElement("button");
eraseButton.type = "button";
eraseButton.className = "pad-button pad-button--erase";
eraseButton.setAttribute("aria-label", "Erase cell entry");
eraseButton.textContent = "Erase";
eraseButton.addEventListener("click", () => {
    clearEntry();
    restoreCellFocus();
});
numberPadElement.appendChild(eraseButton);

// The notes toggle lives in the input cluster: after the erase button, as
// the third grid slot of the pad's last row (erase spans the first two).
numberPadElement.appendChild(notesToggleButton);

notesToggleButton.addEventListener("click", () => {
    toggleNotesMode();
    if (selectedIndex !== null) {
        cells[selectedIndex].focus();
    }
});
restartButton.addEventListener("click", restartGame);
newGameButton.addEventListener("click", handleNewGameClick);
winNewGameButton.addEventListener("click", handleNewGameClick);
lossShareResultButton.addEventListener("click", () => {
    shareResult(lossShareStatusElement);
});
lossShareAppButton.addEventListener("click", () => {
    shareApp(lossShareStatusElement);
});
winShareResultButton.addEventListener("click", () => {
    shareResult(winShareStatusElement);
});
winShareAppButton.addEventListener("click", () => {
    shareApp(winShareStatusElement);
});
difficultyCancelButton.addEventListener("click", closeDifficultyPicker);
for (const optionButton of difficultyOptionButtons) {
    optionButton.addEventListener("click", () => {
        difficultyPicker.hidden = true;
        difficultyPickerTrigger = null;
        startNewGame(optionButton.dataset.difficulty);
        focusFirstEmptyCell();
    });
}
difficultyPicker.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        event.preventDefault();
        closeDifficultyPicker();
    }
});
document.addEventListener("click", (event) => {
    if (difficultyPicker.hidden) {
        return;
    }
    if (difficultyPicker.contains(event.target)) {
        return;
    }
    // The same click that opens the picker (its trigger button) must not
    // immediately dismiss it while it bubbles on to the document.
    if (difficultyPickerTrigger && difficultyPickerTrigger.contains(event.target)) {
        return;
    }
    // The picker only ever opens on top of an endgame surface; clicking the
    // rest of the screen (overlay backdrop, board, page) dismisses it and
    // leaves the endgame surface exactly as it was.
    dismissDifficultyPicker();
});
boardElement.addEventListener("keydown", handleKeydown);

// Pause: a floating overlay following the loss-overlay pattern — non-modal,
// no focus trap. The board is visually obscured so play cannot continue;
// mistakes count and board state remain intact, and the timer stops. All
// pad and board input is ignored while paused (guards in enterDigit,
// clearEntry, toggleCandidate, toggleNotesMode, selectCell, and the
// arrow-key handler below). Resume via the Resume button or the P key.
function pauseGame() {
    if (gamePaused || gameLost || isSolved()) {
        return;
    }
    gamePaused = true;
    pauseTimerAccrual();
    pauseOverlay.hidden = false;
    controlPauseButton.classList.add("control-button--active");
    controlPauseButton.setAttribute("aria-pressed", "true");
    pauseResumeButton.focus();
}

function resumeGame() {
    if (!gamePaused) {
        return;
    }
    gamePaused = false;
    pauseOverlay.hidden = true;
    controlPauseButton.classList.remove("control-button--active");
    controlPauseButton.setAttribute("aria-pressed", "false");
    resumeTimerAccrual();
    controlPauseButton.focus();
}

function togglePause() {
    if (gamePaused) {
        resumeGame();
    } else {
        pauseGame();
    }
}

controlPauseButton.setAttribute("aria-pressed", "false");

controlPauseButton.addEventListener("click", togglePause);
pauseResumeButton.addEventListener("click", resumeGame);

controlRestartButton.addEventListener("click", () => {
    // Mid-game restart: restarts the current puzzle immediately, no
    // confirmation (resetGameState also clears any leftover pause state).
    restartGame();
});

controlNewGameButton.addEventListener("click", handleNewGameClick);

controlShareButton.addEventListener("click", () => {
    shareProgress(playShareStatusElement);
});

// P toggles pause from anywhere (except when typing focus is inside the
// difficulty picker, where Escape flow owns the keyboard).
document.addEventListener("keydown", (event) => {
    if ((event.key === "p" || event.key === "P") && difficultyPicker.hidden) {
        event.preventDefault();
        togglePause();
    }
});


// Restore a saved in-progress game into the live state. Everything here is
// already validated by readSavedGame; what cannot be validated (a lost game,
// a solved board) never reaches this function because it is either never
// written or filtered out there.
function restoreGameState(saved) {
    currentPuzzle = saved.puzzle.map((row) => row.slice());
    currentSolution = saved.solution.map((row) => row.slice());
    currentDifficulty = saved.difficulty;
    difficultyLabel.textContent = DIFFICULTY_DISPLAY_NAMES[currentDifficulty] || currentDifficulty;
    for (let row = 0; row < 9; row += 1) {
        entries[row] = saved.values[row].slice();
    }
    for (let index = 0; index < 81; index += 1) {
        candidates[index] = new Set(saved.candidates[index]);
    }
    mistakeCount = saved.mistakeCount;
    elapsedSeconds = Math.floor(saved.elapsedSeconds);
    gameLost = false;
    notesMode = false;
    boardLocked = false;
    updateTimerDisplay();
    render();
}

// First load: restore the in-progress game when a valid save exists — a
// reload, refresh, or accidental tab close never loses it. Otherwise a
// brand-new visitor lands directly in a Medium game and a returning visitor
// lands in their remembered difficulty. No controls exist during play —
// configuration lives in the end-of-game new-game flow. Any invalid or
// missing save is silently discarded and falls through to the fresh game.
const restoredGame = readSavedGame(gameStorage());
if (restoredGame) {
    restoreGameState(restoredGame);
} else {
    startNewGame(readStoredDifficulty());
}


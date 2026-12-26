"use strict";

const MISTAKE_LIMIT = 3;

const boardElement = document.getElementById("board");
const messageElement = document.getElementById("message");
const mistakeCounterElement = document.getElementById("mistake-counter");
const timerElement = document.getElementById("solve-timer");
const restartButton = document.getElementById("restart-button");
const notesToggleButton = document.getElementById("notes-toggle");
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
let gameWon = false;

// The game currently ships a single fixed puzzle; the difficulty is recorded
// in the save payload so future difficulty selection can invalidate or
// distinguish old saves cleanly.
const GAME_DIFFICULTY = "easy";

function flatPuzzle() {
    return SUDOKU_PUZZLE.flat();
}

function flatSolution() {
    return SUDOKU_SOLUTION.flat();
}

function flatEntries() {
    return entries.flat();
}

function flatCandidates() {
    return candidates.map((cellCandidates) => [...cellCandidates]);
}

function persistGameState() {
    if (gameWon || gameLost) {
        return;
    }
    const hasAnyCandidates = candidates.some((cellCandidates) => cellCandidates.size > 0);
    if (!timerHasStarted && mistakeCount === 0 && !hasAnyCandidates && flatEntries().every((value, index) => value === flatPuzzle()[index])) {
        // Nothing meaningful has happened yet; do not create a save for a fresh board.
        return;
    }
    saveGameState({
        difficulty: GAME_DIFFICULTY,
        status: "in-progress",
        puzzle: flatPuzzle(),
        solution: flatSolution(),
        entries: flatEntries(),
        candidates: flatCandidates(),
        mistakes: mistakeCount,
        elapsedSeconds: currentElapsedSeconds()
    });
}

function formatElapsedTime(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

// elapsedSeconds banks the accumulated active solving time. While the timer
// is visibly running, timerStartedAt marks when the current segment began;
// hidden/closed time is never counted because the segment is banked and the
// clock paused as soon as the page hides (and a closed page has no clock at
// all — only the banked value is persisted).
function currentElapsedSeconds() {
    if (timerStartedAt === null) {
        return elapsedSeconds;
    }
    return elapsedSeconds + Math.floor((Date.now() - timerStartedAt) / 1000);
}

function updateTimerDisplay() {
    timerElement.textContent = formatElapsedTime(currentElapsedSeconds());
}

function bankActiveSegment() {
    if (timerStartedAt !== null) {
        elapsedSeconds = currentElapsedSeconds();
        timerStartedAt = null;
    }
}

function startTimer() {
    if (timerHasStarted) {
        return;
    }

    timerHasStarted = true;
    timerStartedAt = Date.now();
    updateTimerDisplay();
    timerIntervalId = setInterval(updateTimerDisplay, 1000);
}

function pauseTimer() {
    if (!timerHasStarted || timerStartedAt === null) {
        return;
    }

    bankActiveSegment();
    if (timerIntervalId !== null) {
        clearInterval(timerIntervalId);
        timerIntervalId = null;
    }
    updateTimerDisplay();
}

function resumeTimer() {
    if (!timerHasStarted || timerStartedAt !== null || gameLost || gameWon) {
        return;
    }

    timerStartedAt = Date.now();
    updateTimerDisplay();
    timerIntervalId = setInterval(updateTimerDisplay, 1000);
}

function stopTimer() {
    if (!timerHasStarted) {
        return;
    }

    bankActiveSegment();
    if (timerIntervalId !== null) {
        clearInterval(timerIntervalId);
        timerIntervalId = null;
    }
    updateTimerDisplay();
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

function isGiven(index) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    return SUDOKU_PUZZLE[row][column] !== 0;
}

function cellValue(index) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    return entries[row][column];
}

function solutionValue(index) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    return SUDOKU_SOLUTION[row][column];
}

function selectCell(index) {
    selectedIndex = index;
    render();
}

function candidateValues(index) {
    return [...candidates[index]].sort((first, second) => first - second);
}

function toggleCandidate(index, digit) {
    if (gameLost || isGiven(index) || cellValue(index) !== 0) {
        return;
    }

    const cellCandidates = candidates[index];
    if (cellCandidates.has(digit)) {
        cellCandidates.delete(digit);
    } else {
        cellCandidates.add(digit);
    }
}

function clearCandidates(index) {
    candidates[index].clear();
}

function clearAllCandidates() {
    for (let index = 0; index < 81; index += 1) {
        clearCandidates(index);
    }
}

function toggleNotesMode() {
    notesMode = !notesMode;
    render();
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

    if (showCandidates) {
        for (let digit = 1; digit <= 9; digit += 1) {
            const noteElement = document.createElement("span");
            noteElement.className = "cell__note";
            noteElement.textContent = cellCandidates.has(digit) ? String(digit) : "";
            notesElement.appendChild(noteElement);
        }
    }

    button.classList.toggle("cell--given", given);
    button.classList.toggle("cell--correct", !given && value !== 0 && value === solutionValue(index));
    button.classList.toggle("cell--has-notes", showCandidates);
    const selectedValue = selectedIndex === null ? 0 : cellValue(selectedIndex);

    button.classList.toggle("cell--error", !given && value !== 0 && value !== solutionValue(index));
    button.classList.toggle("cell--selected", index === selectedIndex);
    button.classList.toggle("cell--same-value", selectedValue !== 0 && value === selectedValue);
    button.disabled = gameLost;

    const candidateDescription = showCandidates ? `, candidates ${candidateValues(index).join(", ")}` : "";
    button.setAttribute(
        "aria-label",
        `Row ${row}, column ${column}, ${given ? "given" : "entry"}${value === 0 ? ", empty" : `, digit ${value}`}${candidateDescription}`
    );
}

function isSolved() {
    for (let index = 0; index < 81; index += 1) {
        if (cellValue(index) !== solutionValue(index)) {
            return false;
        }
    }
    return true;
}

function render() {
    for (let index = 0; index < 81; index += 1) {
        updateCell(index);
    }

    const solved = isSolved();
    if (solved && !gameWon) {
        gameWon = true;
    }
    if (gameLost || solved) {
        stopTimer();
        // A finished game must never resurrect on reload.
        clearGameState();
    }

    mistakeCounterElement.textContent = `Mistakes: ${mistakeCount}/${MISTAKE_LIMIT}`;
    notesToggleButton.textContent = notesMode ? "Notes: on" : "Notes: off";
    notesToggleButton.setAttribute("aria-pressed", String(notesMode));
    notesToggleButton.classList.toggle("notes-toggle--active", notesMode);
    messageElement.textContent = gameLost
        ? `Game over! You made ${MISTAKE_LIMIT} mistakes.`
        : solved
            ? "Solved! Well done."
            : "";
    restartButton.hidden = !gameLost;
    messageElement.classList.toggle("status-message--game-over", gameLost);
    boardElement.classList.toggle("sudoku-board--complete", solved && !gameLost);
    boardElement.classList.toggle("sudoku-board--locked", gameLost);
}

function enterDigit(digit) {
    if (gameLost || selectedIndex === null || isGiven(selectedIndex)) {
        return;
    }

    if (notesMode) {
        toggleCandidate(selectedIndex, digit);
        render();
        persistGameState();
        return;
    }

    const row = Math.floor(selectedIndex / 9);
    const column = selectedIndex % 9;
    startTimer();
    entries[row][column] = digit;
    clearCandidates(selectedIndex);

    if (digit !== solutionValue(selectedIndex)) {
        mistakeCount += 1;
        gameLost = mistakeCount >= MISTAKE_LIMIT;
    }

    render();
    persistGameState();
}

function clearEntry() {
    if (gameLost || selectedIndex === null || isGiven(selectedIndex)) {
        return;
    }

    const row = Math.floor(selectedIndex / 9);
    const column = selectedIndex % 9;
    entries[row][column] = 0;
    clearCandidates(selectedIndex);
    render();
    persistGameState();
}

function handleKeydown(event) {
    if (/^[1-9]$/.test(event.key)) {
        event.preventDefault();
        enterDigit(Number(event.key));
        return;
    }

    if (event.key === "Backspace" || event.key === "Delete" || event.key === "0") {
        event.preventDefault();
        clearEntry();
    }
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
    boardElement.appendChild(button);
    cells.push(button);
}

function restartGame() {
    for (let row = 0; row < 9; row += 1) {
        entries[row] = SUDOKU_PUZZLE[row].slice();
    }
    clearAllCandidates();
    selectedIndex = null;
    mistakeCount = 0;
    gameLost = false;
    gameWon = false;
    notesMode = false;
    resetTimer();
    // Starting a new game overwrites the saved state with the fresh board.
    clearGameState();
    render();
}

notesToggleButton.addEventListener("click", () => {
    toggleNotesMode();
    if (selectedIndex !== null) {
        cells[selectedIndex].focus();
    }
});
restartButton.addEventListener("click", restartGame);
boardElement.addEventListener("keydown", handleKeydown);

function restoreGameState() {
    let saved = null;
    try {
        saved = loadGameState();
    } catch (error) {
        saved = null;
    }
    if (!saved) {
        return false;
    }

    // The embedded puzzle is fixed; a save can only restore onto the same
    // puzzle it was recorded from. A mismatch means the payload is stale or
    // inconsistent — discard it silently and start fresh.
    if (!saved.puzzle.every((value, index) => value === flatPuzzle()[index])) {
        clearGameState();
        return false;
    }

    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            entries[row][column] = saved.entries[row * 9 + column];
        }
    }
    for (let index = 0; index < 81; index += 1) {
        candidates[index] = new Set(saved.candidates[index]);
    }
    mistakeCount = saved.mistakes;
    gameLost = mistakeCount >= MISTAKE_LIMIT;
    gameWon = false;
    elapsedSeconds = Math.floor(saved.elapsedSeconds);

    if (!gameLost && (mistakeCount > 0 || saved.entries.some((value, index) => value !== 0 && saved.puzzle[index] === 0) || saved.elapsedSeconds > 0)) {
        // A game in progress had its timer running; resume from the banked
        // elapsed time. Time passed while the page was closed never counted.
        timerHasStarted = true;
        resumeTimer();
    }
    return true;
}

document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        // Bank the active segment before the page can be frozen or killed so
        // hidden time never accrues, and persist the exact state.
        pauseTimer();
        persistGameState();
    } else {
        resumeTimer();
    }
});

window.addEventListener("pagehide", () => {
    pauseTimer();
    persistGameState();
});

restoreGameState();
updateTimerDisplay();
render();

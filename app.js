"use strict";

const MISTAKE_LIMIT = 3;

const boardElement = document.getElementById("board");
const messageElement = document.getElementById("message");
const mistakeCounterElement = document.getElementById("mistake-counter");
const timerElement = document.getElementById("solve-timer");
const restartButton = document.getElementById("restart-button");
const notesToggleButton = document.getElementById("notes-toggle");
const numberPadElement = document.getElementById("number-pad");
const undoButton = document.getElementById("undo-button");
const redoButton = document.getElementById("redo-button");
const history = createHistory();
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

function formatElapsedTime(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function updateTimerDisplay() {
    if (timerStartedAt !== null) {
        elapsedSeconds = Math.floor((Date.now() - timerStartedAt) / 1000);
    }
    timerElement.textContent = formatElapsedTime(elapsedSeconds);
}

function startTimer() {
    if (timerHasStarted) {
        return;
    }

    timerHasStarted = true;
    timerStartedAt = Date.now();
    elapsedSeconds = 0;
    updateTimerDisplay();
    timerIntervalId = setInterval(updateTimerDisplay, 1000);
}

function stopTimer() {
    if (timerStartedAt === null) {
        return;
    }

    updateTimerDisplay();
    clearInterval(timerIntervalId);
    timerIntervalId = null;
    timerStartedAt = null;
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

    const before = snapshotCell(index);
    const cellCandidates = candidates[index];
    if (cellCandidates.has(digit)) {
        cellCandidates.delete(digit);
    } else {
        cellCandidates.add(digit);
    }
    recordMove(before, snapshotCell(index));
}

function clearCandidates(index) {
    candidates[index].clear();
}

// --- Undo/redo history -----------------------------------------------------
// A history entry captures a full-cell snapshot pair: value and notes, before
// and after a single player action. Snapshots are per-cell because every
// player action in this game affects exactly one cell.
function snapshotCell(index) {
    return {
        index,
        value: cellValue(index),
        notes: [...candidates[index]].sort((first, second) => first - second)
    };
}

function applySnapshot(snapshot) {
    const row = Math.floor(snapshot.index / 9);
    const column = snapshot.index % 9;
    entries[row][column] = snapshot.value;
    candidates[snapshot.index] = new Set(snapshot.notes);
}

function recordMove(before, after) {
    history.push({ before, after });
}

function undoMove() {
    if (gameLost) {
        return;
    }
    const entry = history.undo();
    if (!entry) {
        return;
    }
    applySnapshot(entry.before);
    selectedIndex = entry.before.index;
    render();
}

function redoMove() {
    if (gameLost) {
        return;
    }
    const entry = history.redo();
    if (!entry) {
        return;
    }
    applySnapshot(entry.after);
    selectedIndex = entry.after.index;
    render();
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

function render() {
    for (let index = 0; index < 81; index += 1) {
        updateCell(index);
    }

    const solved = isSolved();
    if (gameLost || solved) {
        stopTimer();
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
    undoButton.disabled = gameLost || !history.canUndo();
    redoButton.disabled = gameLost || !history.canRedo();
    updateNumberPad();
}

function enterDigit(digit) {
    if (gameLost || selectedIndex === null || isGiven(selectedIndex)) {
        return;
    }

    if (notesMode) {
        toggleCandidate(selectedIndex, digit);
        render();
        return;
    }

    const row = Math.floor(selectedIndex / 9);
    const column = selectedIndex % 9;
    startTimer();
    // If the same digit is re-entered with no notes present, nothing changes;
    // skip recording so undo history stays meaningful.
    const before = snapshotCell(selectedIndex);
    entries[row][column] = digit;
    clearCandidates(selectedIndex);
    const after = snapshotCell(selectedIndex);
    if (before.value !== after.value || before.notes.length > 0) {
        recordMove(before, after);
    }

    if (digit !== solutionValue(selectedIndex)) {
        mistakeCount += 1;
        gameLost = mistakeCount >= MISTAKE_LIMIT;
    }

    render();
}

function clearEntry() {
    if (gameLost || selectedIndex === null || isGiven(selectedIndex)) {
        return;
    }

    const row = Math.floor(selectedIndex / 9);
    const column = selectedIndex % 9;
    const before = snapshotCell(selectedIndex);
    entries[row][column] = 0;
    clearCandidates(selectedIndex);
    const after = snapshotCell(selectedIndex);
    if (before.value !== 0 || before.notes.length > 0) {
        recordMove(before, after);
    }
    render();
}

// Undo/redo shortcuts work regardless of which element has focus.
function handleGlobalKeydown(event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) {
        return;
    }
    const key = event.key.toLowerCase();
    if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        undoMove();
    } else if (key === "y" || (key === "z" && event.shiftKey)) {
        event.preventDefault();
        redoMove();
    }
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
    notesMode = false;
    history.clear();
    resetTimer();
    render();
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
eraseButton.textContent = "⌫";
eraseButton.addEventListener("click", () => {
    clearEntry();
    restoreCellFocus();
});
numberPadElement.appendChild(eraseButton);

notesToggleButton.addEventListener("click", () => {
    toggleNotesMode();
    if (selectedIndex !== null) {
        cells[selectedIndex].focus();
    }
});
restartButton.addEventListener("click", restartGame);
undoButton.addEventListener("click", () => {
    undoMove();
    restoreCellFocus();
});
redoButton.addEventListener("click", () => {
    redoMove();
    restoreCellFocus();
});
boardElement.addEventListener("keydown", handleKeydown);
document.addEventListener("keydown", handleGlobalKeydown);
updateTimerDisplay();
render();

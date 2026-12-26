"use strict";

const MISTAKE_LIMIT = 3;

const boardElement = document.getElementById("board");
const messageElement = document.getElementById("message");
const mistakeCounterElement = document.getElementById("mistake-counter");
const timerElement = document.getElementById("solve-timer");
const restartButton = document.getElementById("restart-button");
const notesToggleButton = document.getElementById("notes-toggle");
const numberPadElement = document.getElementById("number-pad");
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

function sharesUnit(firstIndex, secondIndex) {
    const firstRow = Math.floor(firstIndex / 9);
    const firstColumn = firstIndex % 9;
    const secondRow = Math.floor(secondIndex / 9);
    const secondColumn = secondIndex % 9;
    return firstRow === secondRow
        || firstColumn === secondColumn
        || (Math.floor(firstRow / 3) === Math.floor(secondRow / 3)
            && Math.floor(firstColumn / 3) === Math.floor(secondColumn / 3));
}

function hasConflict(index) {
    const value = cellValue(index);
    if (value === 0) {
        return false;
    }

    const row = Math.floor(index / 9);
    const column = index % 9;

    for (let position = 0; position < 9; position += 1) {
        if (position !== column && entries[row][position] === value) {
            return true;
        }
        if (position !== row && entries[position][column] === value) {
            return true;
        }
    }

    const boxRow = Math.floor(row / 3) * 3;
    const boxColumn = Math.floor(column / 3) * 3;
    for (let rowOffset = 0; rowOffset < 3; rowOffset += 1) {
        for (let columnOffset = 0; columnOffset < 3; columnOffset += 1) {
            const peerRow = boxRow + rowOffset;
            const peerColumn = boxColumn + columnOffset;
            if ((peerRow !== row || peerColumn !== column) && entries[peerRow][peerColumn] === value) {
                return true;
            }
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
    const selected = index === selectedIndex;
    const selectedValue = selectedIndex === null ? 0 : cellValue(selectedIndex);

    valueElement.textContent = value === 0 ? "" : String(value);
    notesElement.replaceChildren();

    if (showCandidates) {
        for (let digit = 1; digit <= 9; digit += 1) {
            const noteElement = document.createElement("span");
            noteElement.className = "cell__note";
            if (selectedValue !== 0 && digit === selectedValue) {
                noteElement.classList.add("cell__note--match");
            }
            noteElement.textContent = cellCandidates.has(digit) ? String(digit) : "";
            notesElement.appendChild(noteElement);
        }
    }

    button.classList.toggle("cell--given", given);
    button.classList.toggle("cell--correct", !given && value !== 0 && value === solutionValue(index));
    button.classList.toggle("cell--has-notes", showCandidates);

    button.classList.toggle("cell--error", !given && value !== 0 && value !== solutionValue(index));
    button.classList.toggle("cell--selected", selected);
    button.classList.toggle("cell--same-value", !selected && selectedValue !== 0 && value === selectedValue);
    button.classList.toggle("cell--peer", !selected && selectedIndex !== null && sharesUnit(index, selectedIndex));
    button.classList.toggle("cell--conflict", hasConflict(index));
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
    entries[row][column] = digit;
    clearCandidates(selectedIndex);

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
    entries[row][column] = 0;
    clearCandidates(selectedIndex);
    render();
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
boardElement.addEventListener("keydown", handleKeydown);
updateTimerDisplay();
render();

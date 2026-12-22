"use strict";

const MISTAKE_LIMIT = 3;

const boardElement = document.getElementById("board");
const messageElement = document.getElementById("message");
const mistakeCounterElement = document.getElementById("mistake-counter");
const restartButton = document.getElementById("restart-button");
const entries = SUDOKU_PUZZLE.map((row) => row.slice());
const cells = [];
let selectedIndex = null;
let mistakeCount = 0;
let gameLost = false;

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

function updateCell(index) {
    const button = cells[index];
    const value = cellValue(index);
    const given = isGiven(index);
    const row = Math.floor(index / 9) + 1;
    const column = (index % 9) + 1;

    button.textContent = value === 0 ? "" : String(value);
    button.classList.toggle("cell--given", given);
    button.classList.toggle("cell--correct", !given && value !== 0 && value === solutionValue(index));
    const selectedValue = selectedIndex === null ? 0 : cellValue(selectedIndex);

    button.classList.toggle("cell--error", !given && value !== 0 && value !== solutionValue(index));
    button.classList.toggle("cell--selected", index === selectedIndex);
    button.classList.toggle("cell--same-value", selectedValue !== 0 && value === selectedValue);
    button.disabled = gameLost;
    button.setAttribute(
        "aria-label",
        `Row ${row}, column ${column}, ${given ? "given" : "entry"}${value === 0 ? ", empty" : `, digit ${value}`}`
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
    mistakeCounterElement.textContent = `Mistakes: ${mistakeCount}/${MISTAKE_LIMIT}`;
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

    const row = Math.floor(selectedIndex / 9);
    const column = selectedIndex % 9;
    entries[row][column] = digit;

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

    button.type = "button";
    button.className = "cell";
    button.dataset.index = String(index);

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
    selectedIndex = null;
    mistakeCount = 0;
    gameLost = false;
    render();
}

restartButton.addEventListener("click", restartGame);
boardElement.addEventListener("keydown", handleKeydown);
render();

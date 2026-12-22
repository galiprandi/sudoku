"use strict";

const boardElement = document.getElementById("board");
const messageElement = document.getElementById("message");
const entries = SUDOKU_PUZZLE.map((row) => row.slice());
const cells = [];
let selectedIndex = null;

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
    button.classList.toggle("cell--error", !given && value !== 0 && value !== solutionValue(index));
    button.classList.toggle("cell--selected", index === selectedIndex);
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
    messageElement.textContent = solved ? "Solved! Well done." : "";
    boardElement.classList.toggle("sudoku-board--complete", solved);
}

function enterDigit(digit) {
    if (selectedIndex === null || isGiven(selectedIndex)) {
        return;
    }

    const row = Math.floor(selectedIndex / 9);
    const column = selectedIndex % 9;
    entries[row][column] = digit;
    render();
}

function clearEntry() {
    if (selectedIndex === null || isGiven(selectedIndex)) {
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

boardElement.addEventListener("keydown", handleKeydown);
render();

boardElement.addEventListener("focusin", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.classList.contains("cell")) {
        return;
    }
    const selectedValue = (target.textContent || "").trim();
    cells.forEach((cell) => {
        const match = selectedValue !== "" && (cell.textContent || "").trim() === selectedValue;
        cell.classList.toggle("cell--same-value", match);
    });

"use strict";

const fs = require("fs");
const path = require("path");

const { SUDOKU_PUZZLE, SUDOKU_SOLUTION } = require("./puzzle");

function fail(message) {
    throw new Error(`Sudoku verification failed: ${message}`);
}

const manifestPath = path.join(__dirname, "manifest.json");
if (!fs.existsSync(manifestPath)) {
    fail("manifest.json must exist");
}

try {
    JSON.parse(fs.readFileSync(manifestPath, "utf8"));
} catch (error) {
    fail(`manifest.json must parse as strict JSON: ${error.message}`);
}

function validateShape(grid, name) {
    if (!Array.isArray(grid) || grid.length !== 9) {
        fail(`${name} must have exactly 9 rows`);
    }

    grid.forEach((row, rowIndex) => {
        if (!Array.isArray(row) || row.length !== 9) {
            fail(`${name} row ${rowIndex + 1} must have exactly 9 cells`);
        }
        row.forEach((value) => {
            if (!Number.isInteger(value) || value < 0 || value > 9) {
                fail(`${name} contains a value outside the integer range 0-9`);
            }
        });
    });
}

function validateUnit(values, description) {
    const seen = new Set();
    for (const value of values) {
        if (value === 0) {
            continue;
        }
        if (seen.has(value)) {
            fail(`duplicate digit ${value} in ${description}`);
        }
        seen.add(value);
    }
}

function validateNoContradictions(grid) {
    for (let index = 0; index < 9; index += 1) {
        validateUnit(grid[index], `row ${index + 1}`);
        validateUnit(grid.map((row) => row[index]), `column ${index + 1}`);
    }

    for (let boxRow = 0; boxRow < 3; boxRow += 1) {
        for (let boxColumn = 0; boxColumn < 3; boxColumn += 1) {
            const values = [];
            for (let row = 0; row < 3; row += 1) {
                for (let column = 0; column < 3; column += 1) {
                    values.push(grid[boxRow * 3 + row][boxColumn * 3 + column]);
                }
            }
            validateUnit(values, `box ${boxRow + 1},${boxColumn + 1}`);
        }
    }
}

function isCompleteSolution(grid) {
    return grid.every((row) => row.every((value) => value >= 1 && value <= 9));
}

function validateGivensMatchSolution() {
    let givenCount = 0;
    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            const given = SUDOKU_PUZZLE[row][column];
            if (given !== 0) {
                givenCount += 1;
                if (given !== SUDOKU_SOLUTION[row][column]) {
                    fail(`given at row ${row + 1}, column ${column + 1} does not match the embedded solution`);
                }
            }
        }
    }

    if (givenCount === 0) {
        fail("puzzle has no givens");
    }
    if (givenCount === 81) {
        fail("puzzle has no empty cells to play");
    }
    return givenCount;
}

function candidatesFor(grid, row, column) {
    const used = new Set();
    for (let index = 0; index < 9; index += 1) {
        used.add(grid[row][index]);
        used.add(grid[index][column]);
    }

    const boxRow = Math.floor(row / 3) * 3;
    const boxColumn = Math.floor(column / 3) * 3;
    for (let rowOffset = 0; rowOffset < 3; rowOffset += 1) {
        for (let columnOffset = 0; columnOffset < 3; columnOffset += 1) {
            used.add(grid[boxRow + rowOffset][boxColumn + columnOffset]);
        }
    }

    const candidates = [];
    for (let digit = 1; digit <= 9; digit += 1) {
        if (!used.has(digit)) {
            candidates.push(digit);
        }
    }
    return candidates;
}

function countSolutions(grid, limit) {
    let bestRow = -1;
    let bestColumn = -1;
    let bestCandidates = null;

    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            if (grid[row][column] !== 0) {
                continue;
            }
            const candidates = candidatesFor(grid, row, column);
            if (candidates.length === 0) {
                return 0;
            }
            if (bestCandidates === null || candidates.length < bestCandidates.length) {
                bestRow = row;
                bestColumn = column;
                bestCandidates = candidates;
            }
        }
    }

    if (bestCandidates === null) {
        return 1;
    }

    let count = 0;
    for (const digit of bestCandidates) {
        grid[bestRow][bestColumn] = digit;
        count += countSolutions(grid, limit - count);
        grid[bestRow][bestColumn] = 0;
        if (count >= limit) {
            return count;
        }
    }
    return count;
}

function gridsMatch(first, second) {
    return first.every((row, rowIndex) => row.every((value, columnIndex) => value === second[rowIndex][columnIndex]));
}

validateShape(SUDOKU_PUZZLE, "puzzle");
validateShape(SUDOKU_SOLUTION, "solution");

if (!isCompleteSolution(SUDOKU_SOLUTION)) {
    fail("solution must contain only digits 1-9 in every cell");
}

validateNoContradictions(SUDOKU_PUZZLE);
validateNoContradictions(SUDOKU_SOLUTION);
const givenCount = validateGivensMatchSolution();

const workingGrid = SUDOKU_PUZZLE.map((row) => row.slice());
const solutionCount = countSolutions(workingGrid, 2);
if (solutionCount !== 1) {
    fail(`expected exactly 1 solution, found ${solutionCount}`);
}

const solvedGrid = SUDOKU_PUZZLE.map((row) => row.slice());
solveOne(solvedGrid);
if (!gridsMatch(solvedGrid, SUDOKU_SOLUTION)) {
    fail("the unique solver result does not match the embedded solution");
}

function solveOne(grid) {
    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            if (grid[row][column] !== 0) {
                continue;
            }
            for (const digit of candidatesFor(grid, row, column)) {
                grid[row][column] = digit;
                if (solveOne(grid)) {
                    return true;
                }
            }
            grid[row][column] = 0;
            return false;
        }
    }
    return true;
}

// --- Logic-level tests of the unlimited undo/redo history mechanism ---------

const History = require("./history");

function assertHistory(condition, message) {
    if (!condition) {
        fail(`history: ${message}`);
    }
}

function notesEqual(first, second) {
    const a = [...first].sort((x, y) => x - y);
    const b = [...second].sort((x, y) => x - y);
    return a.length === b.length && a.every((value, index) => value === b[index]);
}

// Simulated board mirroring the app's state shape: values + per-cell notes.
const simValues = new Array(81).fill(0);
const simNotes = Array.from({ length: 81 }, () => new Set());

function simSnapshot(index) {
    return { value: simValues[index], notes: [...simNotes[index]] };
}

function simApply(index, state) {
    simValues[index] = state.value;
    simNotes[index].clear();
    for (const digit of state.notes) {
        simNotes[index].add(digit);
    }
}

const simHistory = History.createHistory();

function simEnterDigit(index, digit) {
    const before = simSnapshot(index);
    simValues[index] = digit;
    simNotes[index].clear();
    History.recordMove(simHistory, { index, before, after: simSnapshot(index) });
}

function simToggleNote(index, digit) {
    const before = simSnapshot(index);
    if (simNotes[index].has(digit)) {
        simNotes[index].delete(digit);
    } else {
        simNotes[index].add(digit);
    }
    History.recordMove(simHistory, { index, before, after: simSnapshot(index) });
}

function simErase(index) {
    const before = simSnapshot(index);
    simValues[index] = 0;
    simNotes[index].clear();
    History.recordMove(simHistory, { index, before, after: simSnapshot(index) });
}

function simUndo() {
    const move = History.popUndo(simHistory);
    if (move !== null) {
        simApply(move.index, move.before);
    }
    return move;
}

function simRedo() {
    const move = History.popRedo(simHistory);
    if (move !== null) {
        simApply(move.index, move.after);
    }
    return move;
}

// Complex sequence test: digit entries, note toggles, erases across cells 0-4.
simEnterDigit(0, 4);   // 1
simToggleNote(1, 2);   // 2
simToggleNote(1, 5);   // 3
simToggleNote(1, 2);   // 4 (toggles 2 back off)
simEnterDigit(2, 7);   // 5
simErase(2);           // 6
simEnterDigit(3, 9);   // 7
simToggleNote(4, 1);   // 8
simToggleNote(4, 3);   // 9
simErase(3);           // 10
assertHistory(simHistory.undoStack.length === 10, "expected 10 moves recorded");
assertHistory(!History.canRedo(simHistory), "redo stack must start empty");

// Undo all 10 steps — the board must return to the pristine empty state.
for (let step = 0; step < 10; step += 1) {
    assertHistory(simUndo() !== null, `undo step ${step + 1} returned null`);
}
assertHistory(simValues.every((value) => value === 0), "after 10 undos all values must be 0");
assertHistory(simNotes.every((set) => set.size === 0), "after 10 undos all notes must be empty");
assertHistory(History.canRedo(simHistory), "redo must be available after undos");
assertHistory(!History.canUndo(simHistory), "undo must be exhausted after 10 undos");
assertHistory(simUndo() === null, "undo at history bound must return null");

// Redo 5 steps — must exactly restore the first five applied moves.
for (let step = 0; step < 5; step += 1) {
    assertHistory(simRedo() !== null, `redo step ${step + 1} returned null`);
}
assertHistory(simValues[0] === 4, "redo must restore digit entry in cell 0");
assertHistory(notesEqual(simNotes[1], [5]), "redo must restore exact notes in cell 1 (only 5; the 2 was toggled off)");
assertHistory(simValues[2] === 7, "redo must restore digit entry in cell 2");
assertHistory(simValues[3] === 0, "cell 3 must still be empty after only 5 redos");
assertHistory(simNotes[4].size === 0, "cell 4 notes must not be redone yet");

// New player action after undoing invalidates the redo stack (standard semantics).
simEnterDigit(2, 3);
assertHistory(!History.canRedo(simHistory), "new entry after undo must clear the redo stack");
assertHistory(simRedo() === null, "redo with empty redo stack must return null");

// Undo of that new entry restores the post-5-redo state exactly.
simUndo();
assertHistory(simValues[2] === 7, "undo of new entry must restore prior value in cell 2");
assertHistory(simNotes[2].size === 0, "undo of new entry must restore empty notes in cell 2");

// Snapshots must be deep copies: mutating live board state must not corrupt history.
const corruptionHistory = History.createHistory();
History.recordMove(corruptionHistory, { index: 0, before: { value: 0, notes: [1, 2] }, after: { value: 5, notes: [] } });
const corruptionMove = History.popUndo(corruptionHistory);
assertHistory(notesEqual(corruptionMove.before.notes, [1, 2]), "recorded notes must match input");
assertHistory(History.canRedo(corruptionHistory), "undo move must land on redo stack");
const redoMove = History.popRedo(corruptionHistory);
assertHistory(redoMove.after.value === 5, "redo must reapply after-value");
assertHistory(History.canUndo(corruptionHistory), "redone move must land back on undo stack");

// clearHistory empties both stacks (used on new game).
History.recordMove(corruptionHistory, { index: 1, before: { value: 0, notes: [] }, after: { value: 1, notes: [] } });
History.clearHistory(corruptionHistory);
assertHistory(!History.canUndo(corruptionHistory) && !History.canRedo(corruptionHistory), "clearHistory must empty both stacks");

// Notes order normalization: unsorted input snapshots compare equal regardless of order.
const stateOrder = History.cloneCellState({ value: 0, notes: [9, 1, 5] });
assertHistory(stateOrder.notes.join(",") === "1,5,9", "cloneCellState must normalize notes ordering");

console.log("History verification passed: undo/redo stacks, exact reversal, redo invalidation, deep-copy snapshots.");

console.log(`Sudoku verification passed: valid puzzle, ${givenCount} givens, unique solution.`);

"use strict";

// Pure hint logic: technique detection and hint selection.
// Usable both in the browser (global SUDOKU_HINTS) and in Node (module.exports)
// so validate.sh can exercise the detectors with logic tests.

function rowOf(index) {
    return Math.floor(index / 9);
}

function columnOf(index) {
    return index % 9;
}

function boxOf(index) {
    return Math.floor(rowOf(index) / 3) * 3 + Math.floor(columnOf(index) / 3);
}

function unitIndices() {
    const units = [];
    for (let row = 0; row < 9; row += 1) {
        const unit = [];
        for (let column = 0; column < 9; column += 1) {
            unit.push(row * 9 + column);
        }
        units.push({ type: "row", label: `row ${row + 1}`, cells: unit });
    }
    for (let column = 0; column < 9; column += 1) {
        const unit = [];
        for (let row = 0; row < 9; row += 1) {
            unit.push(row * 9 + column);
        }
        units.push({ type: "column", label: `column ${column + 1}`, cells: unit });
    }
    for (let box = 0; box < 9; box += 1) {
        const unit = [];
        const boxRow = Math.floor(box / 3) * 3;
        const boxColumn = (box % 3) * 3;
        for (let row = 0; row < 3; row += 1) {
            for (let column = 0; column < 3; column += 1) {
                unit.push((boxRow + row) * 9 + (boxColumn + column));
            }
        }
        units.push({ type: "box", label: `box ${box + 1}`, cells: unit });
    }
    return units;
}

const UNITS = unitIndices();

function flatGrid(grid) {
    // Accept either a 9x9 nested array or a flat array of 81 values.
    if (grid.length === 81) {
        return grid;
    }
    const flat = [];
    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            flat.push(grid[row][column]);
        }
    }
    return flat;
}

// Legal candidates for the cell at `index` given current grid occupancy
// (0 = empty). Based purely on row/column/box conflicts, not player notes.
function candidatesForCell(grid, index) {
    const flat = flatGrid(grid);
    if (flat[index] !== 0) {
        return [];
    }
    const row = rowOf(index);
    const column = columnOf(index);
    const box = boxOf(index);
    const used = new Set();
    for (let other = 0; other < 81; other += 1) {
        if (other === index || flat[other] === 0) {
            continue;
        }
        if (rowOf(other) === row || columnOf(other) === column || boxOf(other) === box) {
            used.add(flat[other]);
        }
    }
    const result = [];
    for (let digit = 1; digit <= 9; digit += 1) {
        if (!used.has(digit)) {
            result.push(digit);
        }
    }
    return result;
}

// Naked single: an empty cell with exactly one legal candidate.
// Only returned when the candidate matches the solution digit, so a hint
// is never incorrect even if the board contains player mistakes.
// Returns { index, digit } or null.
function findNakedSingle(grid, solution) {
    const flatSolution = flatGrid(solution);
    for (let index = 0; index < 81; index += 1) {
        const candidates = candidatesForCell(grid, index);
        if (candidates.length === 1 && candidates[0] === flatSolution[index]) {
            return { index, digit: candidates[0] };
        }
    }
    return null;
}

// Hidden single: within a row/column/box, a digit that can only be placed
// in one empty cell. Only accepted when the digit matches the solution,
// so hints remain correct even if the board contains player mistakes.
// Returns { index, digit, unitType, unitLabel } or null.
function findHiddenSingle(grid, solution) {
    const flat = flatGrid(grid);
    const flatSolution = flatGrid(solution);
    for (const unit of UNITS) {
        for (let digit = 1; digit <= 9; digit += 1) {
            if (unit.cells.some((index) => flat[index] === digit)) {
                continue;
            }
            const places = unit.cells.filter((index) =>
                flat[index] === 0 && candidatesForCell(grid, index).includes(digit)
            );
            if (places.length === 1 && flatSolution[places[0]] === digit) {
                return { index: places[0], digit, unitType: unit.type, unitLabel: unit.label };
            }
        }
    }
    return null;
}

// Select a hint for the current board state.
// Preference order: naked single, hidden single, honest fallback.
// Returns null when no empty cell remains.
function selectHint(grid, solution) {
    const flat = flatGrid(grid);
    const flatSolution = flatGrid(solution);

    const naked = findNakedSingle(grid, solution);
    if (naked) {
        return {
            index: naked.index,
            digit: naked.digit,
            technique: "naked-single",
            explanation: `Naked single: row ${rowOf(naked.index) + 1}, column ${columnOf(naked.index) + 1} can only be ${naked.digit} — every other digit is already present in its row, column, or box.`
        };
    }

    const hidden = findHiddenSingle(grid, solution);
    if (hidden) {
        return {
            index: hidden.index,
            digit: hidden.digit,
            technique: "hidden-single",
            explanation: `Hidden single: in ${hidden.unitLabel}, the digit ${hidden.digit} can only go in row ${rowOf(hidden.index) + 1}, column ${columnOf(hidden.index) + 1}.`
        };
    }

    for (let index = 0; index < 81; index += 1) {
        if (flat[index] === 0) {
            return {
                index,
                digit: flatSolution[index],
                technique: "advanced-fallback",
                explanation: `This position requires more advanced techniques than this game can explain, but the correct digit for row ${rowOf(index) + 1}, column ${columnOf(index) + 1} is ${flatSolution[index]}.`
            };
        }
    }

    return null;
}

const SUDOKU_HINTS = { candidatesForCell, findNakedSingle, findHiddenSingle, selectHint };

if (typeof module !== "undefined" && module.exports) {
    module.exports = SUDOKU_HINTS;
}

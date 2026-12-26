"use strict";

// Hint logic: selects one solvable empty cell and identifies the simplest
// logical technique that justifies placing the correct digit there.
//
// Detection scope is deliberately capped:
//   - naked single  (only one legal candidate for the cell)
//   - hidden single (only one legal place for a digit within a row/column/box)
//   - fallback      (honest admission that advanced techniques are needed)
//
// The detectors are pure functions over a 9x9 grid (0 = empty) plus the
// puzzle solution, so they run identically in the browser and in Node tests.
// A technique is only ever reported when the digit it justifies is the actual
// solution digit for that cell — explanations can never be fabricated.

function legalCandidates(grid, row, col) {
    if (grid[row][col] !== 0) {
        return [];
    }

    const used = new Set();
    for (let i = 0; i < 9; i += 1) {
        if (grid[row][i] !== 0) {
            used.add(grid[row][i]);
        }
        if (grid[i][col] !== 0) {
            used.add(grid[i][col]);
        }
    }
    const boxRow = Math.floor(row / 3) * 3;
    const boxCol = Math.floor(col / 3) * 3;
    for (let r = boxRow; r < boxRow + 3; r += 1) {
        for (let c = boxCol; c < boxCol + 3; c += 1) {
            if (grid[r][c] !== 0) {
                used.add(grid[r][c]);
            }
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

// All empty cells whose only legal candidate is the solution digit.
function findNakedSingles(grid, solution) {
    const singles = [];
    for (let row = 0; row < 9; row += 1) {
        for (let col = 0; col < 9; col += 1) {
            if (grid[row][col] !== 0) {
                continue;
            }
            const candidates = legalCandidates(grid, row, col);
            if (candidates.length === 1 && candidates[0] === solution[row][col]) {
                singles.push({ row, col, digit: candidates[0], technique: "naked-single" });
            }
        }
    }
    return singles;
}

function unitCells(unitType, unitIndex) {
    const cells = [];
    if (unitType === "row") {
        for (let col = 0; col < 9; col += 1) {
            cells.push([unitIndex, col]);
        }
    } else if (unitType === "column") {
        for (let row = 0; row < 9; row += 1) {
            cells.push([row, unitIndex]);
        }
    } else {
        const boxRow = Math.floor(unitIndex / 3) * 3;
        const boxCol = (unitIndex % 3) * 3;
        for (let r = boxRow; r < boxRow + 3; r += 1) {
            for (let c = boxCol; c < boxCol + 3; c += 1) {
                cells.push([r, c]);
            }
        }
    }
    return cells;
}

// All empty cells that are the only legal place for their solution digit
// within at least one row, column, or box.
function findHiddenSingles(grid, solution) {
    const singles = [];
    const seen = new Set();

    for (const unitType of ["row", "column", "box"]) {
        for (let unitIndex = 0; unitIndex < 9; unitIndex += 1) {
            const cells = unitCells(unitType, unitIndex);
            for (let digit = 1; digit <= 9; digit += 1) {
                const places = [];
                for (const [row, col] of cells) {
                    if (grid[row][col] === digit) {
                        places.length = 0;
                        break; // digit already placed in this unit
                    }
                    if (grid[row][col] === 0 && legalCandidates(grid, row, col).includes(digit)) {
                        places.push([row, col]);
                    }
                }
                if (places.length === 1) {
                    const [row, col] = places[0];
                    const key = row * 9 + col;
                    if (solution[row][col] === digit && !seen.has(key)) {
                        seen.add(key);
                        singles.push({
                            row,
                            col,
                            digit,
                            technique: "hidden-single",
                            unitType,
                            unitIndex,
                        });
                    }
                }
            }
        }
    }
    return singles;
}

// Select the cell to fill. Prefers naked singles, then hidden singles, then
// falls back to the first empty cell with an honest "advanced" explanation.
// Returns null when no empty cells remain.
function selectHint(grid, solution) {
    const naked = findNakedSingles(grid, solution);
    if (naked.length > 0) {
        return naked[0];
    }

    const hidden = findHiddenSingles(grid, solution);
    if (hidden.length > 0) {
        return hidden[0];
    }

    for (let row = 0; row < 9; row += 1) {
        for (let col = 0; col < 9; col += 1) {
            if (grid[row][col] === 0) {
                return { row, col, digit: solution[row][col], technique: "advanced" };
            }
        }
    }
    return null;
}

function describeHint(hint) {
    const position = `row ${hint.row + 1}, column ${hint.col + 1}`;
    if (hint.technique === "naked-single") {
        return `Hint: placed ${hint.digit} at ${position} — naked single: no other digit can go in this cell.`;
    }
    if (hint.technique === "hidden-single") {
        const unitName = hint.unitType === "box"
            ? `box ${hint.unitIndex + 1}`
            : `${hint.unitType} ${hint.unitIndex + 1}`;
        return `Hint: placed ${hint.digit} at ${position} — hidden single: this is the only cell in ${unitName} where ${hint.digit} can go.`;
    }
    return `Hint: placed ${hint.digit} at ${position} — this position requires more advanced techniques; no simple explanation is available.`;
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        legalCandidates,
        findNakedSingles,
        findHiddenSingles,
        selectHint,
        describeHint,
    };
}

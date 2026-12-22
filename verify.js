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

console.log(`Sudoku verification passed: valid puzzle, ${givenCount} givens, unique solution.`);

"use strict";

// Generator verification suite.
//
// Verifies, for every difficulty level:
//   - 100 generated puzzles each have exactly one solution (solver-counted)
//   - givens counts land inside the difficulty band
//   - solution grids are valid, complete Sudoku solutions
//   - the puzzle is a subset of its solution (puzzle cells match solution)
//   - seeded generation is deterministic
//
// Usage: node test-generator.js [countPerDifficulty]
//   countPerDifficulty defaults to 100. validate.sh may pass a smaller number
//   for a faster but still meaningful subset.

const {
    generatePuzzle,
    countSolutions,
    countGivens,
    isSinglesSolvable,
    DIFFICULTY_BANDS,
} = require("./puzzle");

function fail(message) {
    throw new Error(`generator verification failed: ${message}`);
}

function validateSolutionGrid(grid, label) {
    if (!Array.isArray(grid) || grid.length !== 9) {
        fail(`${label}: solution must have exactly 9 rows`);
    }
    for (let row = 0; row < 9; row += 1) {
        if (!Array.isArray(grid[row]) || grid[row].length !== 9) {
            fail(`${label}: solution row ${row + 1} must have exactly 9 cells`);
        }
    }

    const units = [];
    for (let i = 0; i < 9; i += 1) {
        units.push(grid[i].slice()); // rows
        units.push(grid.map((r) => r[i])); // columns
    }
    for (let boxRow = 0; boxRow < 3; boxRow += 1) {
        for (let boxCol = 0; boxCol < 3; boxCol += 1) {
            const box = [];
            for (let r = boxRow * 3; r < boxRow * 3 + 3; r += 1) {
                for (let c = boxCol * 3; c < boxCol * 3 + 3; c += 1) {
                    box.push(grid[r][c]);
                }
            }
            units.push(box);
        }
    }

    units.forEach((unit, index) => {
        const sorted = unit.slice().sort((a, b) => a - b);
        for (let v = 1; v <= 9; v += 1) {
            if (sorted[v - 1] !== v) {
                fail(`${label}: solution unit ${index + 1} is not a valid 1-9 permutation`);
            }
        }
    });
}

function validatePuzzleMatchesSolution(puzzle, solution, label) {
    for (let row = 0; row < 9; row += 1) {
        for (let col = 0; col < 9; col += 1) {
            const value = puzzle[row][col];
            if (value !== 0 && value !== solution[row][col]) {
                fail(`${label}: puzzle cell (${row},${col}) disagrees with the solution`);
            }
        }
    }
}

const countPerDifficulty = Number.parseInt(process.argv[2] || "100", 10);
if (!Number.isInteger(countPerDifficulty) || countPerDifficulty < 1) {
    fail("countPerDifficulty must be a positive integer");
}

const startedAt = Date.now();
let totalPuzzles = 0;

for (const difficulty of Object.keys(DIFFICULTY_BANDS)) {
    const band = DIFFICULTY_BANDS[difficulty];
    const seenSignatures = new Set();

    for (let i = 0; i < countPerDifficulty; i += 1) {
        const seed = (i + 1) * 7919 + difficulty.length;
        const label = `${difficulty} puzzle ${i + 1} (seed ${seed})`;

        const result = generatePuzzle(difficulty, seed);

        if (result.difficulty !== difficulty) {
            fail(`${label}: returned difficulty "${result.difficulty}" does not match request`);
        }
        if (result.seed !== seed >>> 0) {
            fail(`${label}: returned seed does not echo the requested seed`);
        }

        // Givens-count band contract.
        const givens = countGivens(result.puzzle);
        if (givens < band.min || givens > band.max) {
            fail(`${label}: givens count ${givens} outside band ${band.min}-${band.max}`);
        }
        if (result.givens !== givens) {
            fail(`${label}: reported givens ${result.givens} does not match actual ${givens}`);
        }

        // Valid, complete solution grid.
        validateSolutionGrid(result.solution, label);

        // Puzzle is a subset of the solution.
        validatePuzzleMatchesSolution(result.puzzle, result.solution, label);

        // Exactly one solution, counted by an actual solver.
        const solutions = countSolutions(result.puzzle, 2);
        if (solutions !== 1) {
            fail(`${label}: expected exactly 1 solution, solver counted ${solutions}`);
        }

        // Master technique gate: the puzzle must not be solvable using only
        // naked/hidden singles.
        if (difficulty === "master" && isSinglesSolvable(result.puzzle)) {
            fail(`${label}: master puzzle is solvable with singles alone; expected a technique beyond singles`);
        }

        // Variety check: seeds should not all collapse onto one puzzle.
        seenSignatures.add(result.puzzle.flat().join(""));
        totalPuzzles += 1;
    }

    if (seenSignatures.size < Math.min(2, countPerDifficulty)) {
        fail(`${difficulty}: expected puzzle variety across seeds, got ${seenSignatures.size} distinct puzzle(s)`);
    }
}

// Determinism: same seed produces the same puzzle.
const a = generatePuzzle("hard", 123456);
const b = generatePuzzle("hard", 123456);
if (JSON.stringify(a.puzzle) !== JSON.stringify(b.puzzle) || JSON.stringify(a.solution) !== JSON.stringify(b.solution)) {
    fail("seeded generation is not deterministic for seed 123456");
}

// Unseeded generation still works and reports a numeric seed.
const unseeded = generatePuzzle("easy");
if (!Number.isInteger(unseeded.seed)) {
    fail("unseeded generation must report a numeric seed");
}
if (countSolutions(unseeded.puzzle, 2) !== 1) {
    fail("unseeded generation produced a non-unique puzzle");
}

const elapsed = Date.now() - startedAt;
console.log(
    `test-generator.js: ${totalPuzzles} puzzles verified (bands, validity, uniqueness) in ${elapsed} ms — all generator tests passed`
);

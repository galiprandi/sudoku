"use strict";

// Hint-system verification suite.
//
// Verifies:
//   - naked-single detector: flags only cells whose sole legal candidate is
//     the solution digit, and never misses the crafted canonical cases
//   - hidden-single detector: flags only cells that are the unique legal
//     place for their solution digit in some row/column/box
//   - selectHint prefers naked over hidden over the honest fallback
//   - every hint digit matches the puzzle solution, for generated puzzles at
//     every difficulty, across many stages of completion
//   - explanations never fabricate: a "naked-single" claim is re-verified
//     against an independent candidate computation, same for hidden single,
//     and the fallback message admits advanced techniques
//
// Usage: node test-hint.js

const {
    legalCandidates,
    findNakedSingles,
    findHiddenSingles,
    selectHint,
    describeHint,
} = require("./hint");
const { SUDOKU_PUZZLE, SUDOKU_SOLUTION } = require("./puzzle");
const { generatePuzzle, DIFFICULTY_BANDS } = require("./generator");

function fail(message) {
    throw new Error(`hint verification failed: ${message}`);
}

function assert(condition, message) {
    if (!condition) {
        fail(message);
    }
}

// --- Independent oracle: brute-force candidate computation -----------------

function oracleCandidates(grid, row, col) {
    if (grid[row][col] !== 0) {
        return [];
    }
    const result = [];
    for (let digit = 1; digit <= 9; digit += 1) {
        let legal = true;
        for (let i = 0; i < 9 && legal; i += 1) {
            if (grid[row][i] === digit || grid[i][col] === digit) {
                legal = false;
            }
        }
        const boxRow = Math.floor(row / 3) * 3;
        const boxCol = Math.floor(col / 3) * 3;
        for (let r = boxRow; r < boxRow + 3 && legal; r += 1) {
            for (let c = boxCol; c < boxCol + 3 && legal; c += 1) {
                if (grid[r][c] === digit) {
                    legal = false;
                }
            }
        }
        if (legal) {
            result.push(digit);
        }
    }
    return result;
}

// --- Crafted unit tests ----------------------------------------------------

// Empty board interior row/col construction: build a grid where cell (0,2)
// has exactly one legal candidate.
function craftedNakedSingleGrid() {
    // Take the full solution and clear exactly one cell: that cell then has
    // exactly one legal candidate (its solution digit) — a naked single.
    const grid = SUDOKU_SOLUTION.map((row) => row.slice());
    grid[0][2] = 0;
    return grid;
}

function craftedHiddenSingleGrid() {
    // Start from a nearly-complete grid and empty two cells in the same row
    // such that for one of them the digit is forced within the row only.
    // Simplest reliable construction: take the solution, clear cells (0,2)
    // and (0,3). Then block candidates of (0,3) so that digit 4 (solution of
    // (0,2)) still fits only in (0,2) inside row 0? Instead verify hidden
    // single against the actual game puzzle below; here we just construct a
    // grid where the detector must find at least the cleared cells that are
    // unique placements.
    const grid = SUDOKU_SOLUTION.map((row) => row.slice());
    grid[0][2] = 0;
    grid[0][3] = 0;
    return grid;
}

// Naked single: exactly one candidate and it matches the solution.
{
    const grid = craftedNakedSingleGrid();
    const singles = findNakedSingles(grid, SUDOKU_SOLUTION);
    assert(
        singles.some((s) => s.row === 0 && s.col === 2 && s.digit === 4),
        "naked single detector must find the crafted naked single at (0,2)"
    );
    // Every reported naked single must be a true naked single per the oracle.
    for (const single of singles) {
        const oracle = oracleCandidates(grid, single.row, single.col);
        assert(oracle.length === 1, `naked single at (${single.row},${single.col}) is not single per oracle`);
        assert(oracle[0] === single.digit, "naked single digit disagrees with oracle");
        assert(single.digit === SUDOKU_SOLUTION[single.row][single.col], "naked single digit is not the solution digit — fabricated explanation");
    }
}

// A full grid (no empties) must produce no naked singles.
{
    const singles = findNakedSingles(SUDOKU_SOLUTION, SUDOKU_SOLUTION);
    assert(singles.length === 0, "a complete grid must yield no naked singles");
}

// Hidden single: on the crafted grid both cleared cells are hidden singles
// candidates-wise, but crucially every reported hidden single must satisfy
// the independent oracle: unique place in at least one unit AND correct digit.
function verifyHiddenSinglesAgainstOracle(grid, solution, label) {
    const hidden = findHiddenSingles(grid, solution);
    for (const single of hidden) {
        assert(
            single.digit === solution[single.row][single.col],
            `${label}: hidden single digit at (${single.row},${single.col}) is not the solution digit — fabricated explanation`
        );
        // Re-verify uniqueness in the claimed unit with the oracle.
        const cells = [];
        if (single.unitType === "row") {
            for (let col = 0; col < 9; col += 1) cells.push([single.unitIndex, col]);
        } else if (single.unitType === "column") {
            for (let row = 0; row < 9; row += 1) cells.push([row, single.unitIndex]);
        } else {
            const boxRow = Math.floor(single.unitIndex / 3) * 3;
            const boxCol = (single.unitIndex % 3) * 3;
            for (let r = boxRow; r < boxRow + 3; r += 1) {
                for (let c = boxCol; c < boxCol + 3; c += 1) {
                    cells.push([r, c]);
                }
            }
        }
        const places = cells.filter(([row, col]) =>
            grid[row][col] === 0 && oracleCandidates(grid, row, col).includes(single.digit)
        );
        assert(
            places.length === 1 && places[0][0] === single.row && places[0][1] === single.col,
            `${label}: hidden single claim at (${single.row},${single.col}) in ${single.unitType} ${single.unitIndex} fails independent verification`
        );
    }
    return hidden;
}

{
    const grid = craftedHiddenSingleGrid();
    const hidden = verifyHiddenSinglesAgainstOracle(grid, SUDOKU_SOLUTION, "crafted hidden single");
    assert(hidden.length > 0, "hidden single detector must find singles in the crafted grid");
}

// Hidden single must not fire on a complete grid.
{
    assert(findHiddenSingles(SUDOKU_SOLUTION, SUDOKU_SOLUTION).length === 0, "complete grid must yield no hidden singles");
}

// legalCandidates agrees with oracle on arbitrary grid states.
{
    const grid = SUDOKU_PUZZLE.map((row) => row.slice());
    for (let row = 0; row < 9; row += 1) {
        for (let col = 0; col < 9; col += 1) {
            const expected = oracleCandidates(grid, row, col);
            const actual = legalCandidates(grid, row, col);
            assert(
                JSON.stringify(expected) === JSON.stringify(actual),
                `legalCandidates mismatch at (${row},${col})`
            );
        }
    }
}

// --- Selection preference and correctness on generated puzzles -------------

let fallbackSeen = 0;
let nakedSeen = 0;
let hiddenSeen = 0;
let totalHints = 0;

for (const difficulty of Object.keys(DIFFICULTY_BANDS)) {
    for (let i = 0; i < 5; i += 1) {
        const seed = (i + 1) * 31337 + difficulty.length;
        const { puzzle, solution } = generatePuzzle(difficulty, seed);
        const grid = puzzle.map((row) => row.slice());

        // Repeatedly apply hints until the grid is full, verifying correctness
        // and explanation honesty at every step.
        let guard = 0;
        while (guard < 82) {
            guard += 1;
            const hint = selectHint(grid, solution);
            if (hint === null) {
                break;
            }
            totalHints += 1;

            // The digit must always be the solution digit.
            assert(
                hint.digit === solution[hint.row][hint.col],
                `${difficulty} seed ${seed}: hint digit is not the solution digit`
            );
            // Target cell must be empty.
            assert(grid[hint.row][hint.col] === 0, `${difficulty} seed ${seed}: hint targets a filled cell`);

            if (hint.technique === "naked-single") {
                nakedSeen += 1;
                const oracle = oracleCandidates(grid, hint.row, hint.col);
                assert(
                    oracle.length === 1 && oracle[0] === hint.digit,
                    `${difficulty} seed ${seed}: naked-single claim is false — fabricated explanation`
                );
                // Selection preference: naked singles are only chosen when no
                // verification contradicts; implicit since the detector itself
                // produced it.
            } else if (hint.technique === "hidden-single") {
                hiddenSeen += 1;
                // No naked single may exist when a hidden single is selected.
                assert(
                    findNakedSingles(grid, solution).length === 0,
                    `${difficulty} seed ${seed}: hidden single selected while a naked single exists`
                );
                verifyHiddenSinglesAgainstOracle(grid, solution, `${difficulty} seed ${seed}`);
            } else {
                assert(hint.technique === "advanced", `${difficulty} seed ${seed}: unknown technique "${hint.technique}"`);
                fallbackSeen += 1;
                // Fallback honesty: neither simple technique must apply anywhere.
                assert(
                    findNakedSingles(grid, solution).length === 0 && findHiddenSingles(grid, solution).length === 0,
                    `${difficulty} seed ${seed}: fallback selected while a simple technique exists — explanation is a lie of omission`
                );
                const message = describeHint(hint);
                assert(/advanced/i.test(message), "fallback message must honestly mention advanced techniques");
            }

            const explanation = describeHint(hint);
            assert(typeof explanation === "string" && explanation.length > 0, "explanation must be non-empty");
            assert(
                explanation.includes(String(hint.digit)),
                "explanation must name the placed digit"
            );

            grid[hint.row][hint.col] = hint.digit;
        }

        // After filling everything, selectHint must return null (endgame safety).
        assert(selectHint(grid, solution) === null, `${difficulty} seed ${seed}: selectHint must return null on a complete grid`);
    }
}

assert(nakedSeen > 0, "expected at least one naked single across generated puzzles");
assert(totalHints > 100, `expected many hints, got ${totalHints}`);

console.log(
    `test-hint.js: ${totalHints} hints verified (${nakedSeen} naked, ${hiddenSeen} hidden, ${fallbackSeen} fallback) — all hint tests passed`
);

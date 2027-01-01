"use strict";

// Puzzle data and puzzle generator for Sudoku.
//
// This file consolidates what used to live in generator.js so that every
// runtime asset referenced by index.html is part of the deployable artifact
// contract. It contains:
//   1. The static fallback puzzle (SUDOKU_PUZZLE/SUDOKU_SOLUTION), used only
//      if puzzle generation is unavailable at runtime.
//   2. The full client-side generator (generatePuzzle and helpers) with
//      guaranteed unique solutions and difficulty calibration.

const SUDOKU_PUZZLE = [
    [5, 3, 0, 0, 7, 0, 0, 0, 0],
    [6, 0, 0, 1, 9, 5, 0, 0, 0],
    [0, 9, 8, 0, 0, 0, 0, 6, 0],
    [8, 0, 0, 0, 6, 0, 0, 0, 3],
    [4, 0, 0, 8, 0, 3, 0, 0, 1],
    [7, 0, 0, 0, 2, 0, 0, 0, 6],
    [0, 6, 0, 0, 0, 0, 2, 8, 0],
    [0, 0, 0, 4, 1, 9, 0, 0, 5],
    [0, 0, 0, 0, 8, 0, 0, 7, 9]
];

const SUDOKU_SOLUTION = [
    [5, 3, 4, 6, 7, 8, 9, 1, 2],
    [6, 7, 2, 1, 9, 5, 3, 4, 8],
    [1, 9, 8, 3, 4, 2, 5, 6, 7],
    [8, 5, 9, 7, 6, 1, 4, 2, 3],
    [4, 2, 6, 8, 5, 3, 7, 9, 1],
    [7, 1, 3, 9, 2, 4, 8, 5, 6],
    [9, 6, 1, 5, 3, 7, 2, 8, 4],
    [2, 8, 7, 4, 1, 9, 6, 3, 5],
    [3, 4, 5, 2, 8, 6, 1, 7, 9]
];

// ---------------------------------------------------------------------------
// Puzzle generator
// ---------------------------------------------------------------------------

// Sudoku puzzle generator with guaranteed unique solutions and difficulty
// calibration. Pure JavaScript, no dependencies, runs client-side or in Node.

// ---------------------------------------------------------------------------
// Seeded randomness: mulberry32 PRNG. Small, fast, deterministic.
// ---------------------------------------------------------------------------

function createRng(seed) {
    let state = seed >>> 0;
    return function rng() {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function defaultSeed() {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
        const buffer = new Uint32Array(1);
        crypto.getRandomValues(buffer);
        return buffer[0];
    }
    return Date.now() >>> 0;
}

// ---------------------------------------------------------------------------
// Grid helpers
// ---------------------------------------------------------------------------

function emptyGrid() {
    return Array.from({ length: 9 }, () => new Array(9).fill(0));
}

function copyGrid(grid) {
    return grid.map((row) => row.slice());
}

function isValidPlacement(grid, row, col, value) {
    for (let i = 0; i < 9; i += 1) {
        if (grid[row][i] === value) return false;
        if (grid[i][col] === value) return false;
    }
    const boxRow = Math.floor(row / 3) * 3;
    const boxCol = Math.floor(col / 3) * 3;
    for (let r = boxRow; r < boxRow + 3; r += 1) {
        for (let c = boxCol; c < boxCol + 3; c += 1) {
            if (grid[r][c] === value) return false;
        }
    }
    return true;
}

function shuffled(values, rng) {
    const result = values.slice();
    for (let i = result.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = result[i];
        result[i] = result[j];
        result[j] = tmp;
    }
    return result;
}

// ---------------------------------------------------------------------------
// Full-solution generation: randomized backtracking.
// ---------------------------------------------------------------------------

function fillGrid(grid, rng) {
    for (let row = 0; row < 9; row += 1) {
        for (let col = 0; col < 9; col += 1) {
            if (grid[row][col] === 0) {
                const candidates = shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
                for (const value of candidates) {
                    if (isValidPlacement(grid, row, col, value)) {
                        grid[row][col] = value;
                        if (fillGrid(grid, rng)) return true;
                        grid[row][col] = 0;
                    }
                }
                return false;
            }
        }
    }
    return true;
}

function generateSolution(rng) {
    const grid = emptyGrid();
    fillGrid(grid, rng);
    return grid;
}

// ---------------------------------------------------------------------------
// Solver: counts solutions up to a limit (default 2) via backtracking with
// minimum-remaining-candidates cell selection for speed.
// ---------------------------------------------------------------------------

function countSolutions(grid, limit = 2) {
    const work = copyGrid(grid);
    let count = 0;

    function solve() {
        if (count >= limit) return;

        // Find the empty cell with the fewest candidates.
        let bestRow = -1;
        let bestCol = -1;
        let bestCandidates = null;

        for (let row = 0; row < 9; row += 1) {
            for (let col = 0; col < 9; col += 1) {
                if (work[row][col] !== 0) continue;
                const candidates = [];
                for (let value = 1; value <= 9; value += 1) {
                    if (isValidPlacement(work, row, col, value)) {
                        candidates.push(value);
                    }
                }
                if (candidates.length === 0) return; // dead end
                if (bestCandidates === null || candidates.length < bestCandidates.length) {
                    bestCandidates = candidates;
                    bestRow = row;
                    bestCol = col;
                    if (candidates.length === 1) break;
                }
            }
            if (bestCandidates !== null && bestCandidates.length === 1) break;
        }

        if (bestCandidates === null) {
            // No empty cells: a complete solution was found.
            count += 1;
            return;
        }

        for (const value of bestCandidates) {
            work[bestRow][bestCol] = value;
            solve();
            work[bestRow][bestCol] = 0;
            if (count >= limit) return;
        }
    }

    solve();
    return count;
}

function hasUniqueSolution(grid) {
    return countSolutions(grid, 2) === 1;
}

// ---------------------------------------------------------------------------
// Puzzle carving: remove cells in random order while the puzzle keeps exactly
// one solution, until the givens count lands inside the difficulty band.
// ---------------------------------------------------------------------------

const DIFFICULTY_BANDS = {
    easy: { min: 40, max: 45 },
    medium: { min: 32, max: 36 },
    hard: { min: 28, max: 31 },
    expert: { min: 24, max: 27 },
    // Master shares the expert givens band on purpose: its difficulty is not
    // fewer givens but a technique gate — the puzzle must be impossible to
    // solve with naked/hidden singles alone (enforced during generation).
    master: { min: 22, max: 27 },
};

// ---------------------------------------------------------------------------
// Singles-only solver: determines whether a grid can be solved using only
// naked singles (a cell with exactly one candidate) and hidden singles (a
// digit with exactly one possible cell inside a row/column/box). Used as the
// Master difficulty technique gate.
// ---------------------------------------------------------------------------

function candidatesFor(grid, row, col) {
    const candidates = [];
    for (let value = 1; value <= 9; value += 1) {
        if (isValidPlacement(grid, row, col, value)) {
            candidates.push(value);
        }
    }
    return candidates;
}

function isSinglesSolvable(grid) {
    const work = copyGrid(grid);

    // Iterate until the grid is full or a pass makes no progress.
    for (;;) {
        let progress = false;
        let emptyCount = 0;
        let contradiction = false;

        // Naked singles.
        for (let row = 0; row < 9; row += 1) {
            for (let col = 0; col < 9; col += 1) {
                if (work[row][col] !== 0) continue;
                emptyCount += 1;
                const candidates = candidatesFor(work, row, col);
                if (candidates.length === 0) {
                    contradiction = true;
                } else if (candidates.length === 1) {
                    work[row][col] = candidates[0];
                    progress = true;
                }
            }
        }

        // Hidden singles: for every unit and digit, if the digit has exactly
        // one possible cell in that unit, place it.
        const units = [];
        for (let i = 0; i < 9; i += 1) {
            units.push(Array.from({ length: 9 }, (_, j) => [i, j])); // row
            units.push(Array.from({ length: 9 }, (_, j) => [j, i])); // column
        }
        for (let boxRow = 0; boxRow < 3; boxRow += 1) {
            for (let boxCol = 0; boxCol < 3; boxCol += 1) {
                const box = [];
                for (let r = boxRow * 3; r < boxRow * 3 + 3; r += 1) {
                    for (let c = boxCol * 3; c < boxCol * 3 + 3; c += 1) {
                        box.push([r, c]);
                    }
                }
                units.push(box);
            }
        }

        for (const unit of units) {
            for (let value = 1; value <= 9; value += 1) {
                if (unit.some(([r, c]) => work[r][c] === value)) continue;
                const spots = unit.filter(([r, c]) => work[r][c] === 0 && isValidPlacement(work, r, c, value));
                if (spots.length === 1) {
                    const [r, c] = spots[0];
                    if (work[r][c] === 0) {
                        work[r][c] = value;
                        progress = true;
                    }
                }
            }
        }

        // Recount empties after placements.
        emptyCount = 0;
        for (let row = 0; row < 9; row += 1) {
            for (let col = 0; col < 9; col += 1) {
                if (work[row][col] === 0) emptyCount += 1;
            }
        }

        if (emptyCount === 0) return true;
        if (contradiction || !progress) return false;
    }
}

function countGivens(grid) {
    let count = 0;
    for (let row = 0; row < 9; row += 1) {
        for (let col = 0; col < 9; col += 1) {
            if (grid[row][col] !== 0) count += 1;
        }
    }
    return count;
}

function carvePuzzle(solution, band, rng) {
    const puzzle = copyGrid(solution);
    const targetMin = band.min;
    const targetMax = band.max;
    // Pick a specific target within the band for variety across puzzles.
    const target = targetMin + Math.floor(rng() * (targetMax - targetMin + 1));

    // Cell visit order, shuffled. Multiple passes: each pass tries removing
    // every still-filled cell once, keeping removals that preserve uniqueness.
    const order = shuffled(
        Array.from({ length: 81 }, (_, i) => i),
        rng
    );

    let givens = 81;
    const maxPasses = 4;

    for (let pass = 0; pass < maxPasses && givens > targetMax; pass += 1) {
        let removedThisPass = false;
        for (const index of order) {
            if (givens <= target) break;
            const row = Math.floor(index / 9);
            const col = index % 9;
            if (puzzle[row][col] === 0) continue;

            const backup = puzzle[row][col];
            puzzle[row][col] = 0;
            if (hasUniqueSolution(puzzle)) {
                givens -= 1;
                removedThisPass = true;
            } else {
                puzzle[row][col] = backup;
            }
        }
        if (!removedThisPass) break;
        if (givens >= targetMin && givens <= targetMax) break;
    }

    return { puzzle, givens };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Generate a Sudoku puzzle with a guaranteed unique solution.
 *
 * @param {string} difficulty - one of "easy", "medium", "hard", "expert", "master"
 * @param {number} [seed] - optional numeric seed for deterministic output
 * @returns {{puzzle: number[][], solution: number[][], difficulty: string, seed: number, givens: number}}
 */
function generatePuzzle(difficulty = "medium", seed) {
    const key = String(difficulty).toLowerCase();
    const band = DIFFICULTY_BANDS[key];
    if (!band) {
        throw new Error(
            `generatePuzzle: unknown difficulty "${difficulty}"; expected one of ${Object.keys(DIFFICULTY_BANDS).join(", ")}`
        );
    }

    const actualSeed = typeof seed === "number" && Number.isFinite(seed) ? seed >>> 0 : defaultSeed();
    const rng = createRng(actualSeed);

    // Retry whole generations if carving stalls above the band. In practice
    // this is rare, but a bounded retry loop keeps generation fast. Master
    // additionally rejects puzzles solvable with singles alone, so it gets a
    // higher attempt budget to keep generation reliable.
    const requiresBeyondSingles = key === "master";
    const maxAttempts = requiresBeyondSingles ? 25 : 10;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        const solution = generateSolution(rng);
        const { puzzle, givens } = carvePuzzle(solution, band, rng);
        if (givens >= band.min && givens <= band.max) {
            if (requiresBeyondSingles && isSinglesSolvable(puzzle)) {
                // Technique gate: a Master puzzle must require at least one
                // technique beyond naked/hidden singles. Keep retrying.
                continue;
            }
            return {
                puzzle,
                solution,
                difficulty: key,
                seed: actualSeed,
                givens,
            };
        }
    }

    throw new Error(`generatePuzzle: unable to hit the ${key} givens band after ${maxAttempts} attempts`);
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        SUDOKU_PUZZLE,
        SUDOKU_SOLUTION,
        generatePuzzle,
        generateSolution,
        countSolutions,
        hasUniqueSolution,
        isSinglesSolvable,
        countGivens,
        createRng,
        DIFFICULTY_BANDS,
    };
}

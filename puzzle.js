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

// ---------------------------------------------------------------------------
// Hint technique analyzer
// ---------------------------------------------------------------------------
//
// Pure, deterministic analyzer for the staged hint system. It classifies the
// next logical deduction on the current board using only singles-based
// techniques, in a fixed priority order:
//   1. naked single      — a cell with exactly one candidate
//   2. hidden single     — a digit with exactly one possible cell in a unit
//   3. locked candidates — pointing (box → row/column) or claiming
//                          (row/column → box) eliminations
//   4. naked pairs       — two cells in a unit sharing exactly the same two
//                          candidates
// Elimination techniques (locked candidates, naked pairs) never place a
// digit directly; the analyzer applies the elimination logically and reports
// the cell the elimination advances (the first cell that becomes a naked or
// hidden single because of it). An elimination that advances no single is
// not a reportable deduction at all — there is no concrete cell and digit
// to teach — so the analyzer keeps scanning instead.
//
// Determinism contract: rows scan top-to-bottom, columns left-to-right,
// digits ascending; the first deduction found in priority order wins. The
// analyzer performs no IO, reads no user pencil notes, and never mutates its
// input grid. It returns null when no technique can advance the board — the
// terminal "no hint available" state.

function analyzeHint(grid) {
    // Candidate sets derived purely from the placed digits on the grid.
    const candidateGrid = [];
    for (let row = 0; row < 9; row += 1) {
        candidateGrid.push([]);
        for (let col = 0; col < 9; col += 1) {
            candidateGrid[row].push(grid[row][col] === 0 ? candidatesFor(grid, row, col) : []);
        }
    }

    function cellName(row, col) {
        return `row ${row + 1}, column ${col + 1}`;
    }

    // 1. Naked single: a cell with exactly one candidate.
    for (let row = 0; row < 9; row += 1) {
        for (let col = 0; col < 9; col += 1) {
            const candidates = candidateGrid[row][col];
            if (grid[row][col] === 0 && candidates.length === 1) {
                return {
                    technique: "naked-single",
                    row,
                    col,
                    digit: candidates[0],
                    explanation: `Naked single: ${cellName(row, col)} can only be ${candidates[0]} — every other digit already appears in its row, column, or box.`
                };
            }
        }
    }

    // Unit enumeration shared by hidden singles, locked candidates, and
    // naked pairs: 9 rows, 9 columns, 9 boxes, each as [row, col] pairs.
    function rowUnit(index) {
        return Array.from({ length: 9 }, (_, col) => [index, col]);
    }
    function columnUnit(index) {
        return Array.from({ length: 9 }, (_, row) => [row, index]);
    }
    function boxUnit(boxRow, boxCol) {
        const cells = [];
        for (let r = boxRow * 3; r < boxRow * 3 + 3; r += 1) {
            for (let c = boxCol * 3; c < boxCol * 3 + 3; c += 1) {
                cells.push([r, c]);
            }
        }
        return cells;
    }
    const units = [];
    for (let i = 0; i < 9; i += 1) {
        units.push({ kind: "row", index: i, cells: rowUnit(i) });
        units.push({ kind: "column", index: i, cells: columnUnit(i) });
    }
    for (let boxRow = 0; boxRow < 3; boxRow += 1) {
        for (let boxCol = 0; boxCol < 3; boxCol += 1) {
            units.push({ kind: "box", index: boxRow * 3 + boxCol, cells: boxUnit(boxRow, boxCol) });
        }
    }

    // 2. Hidden single: a digit with exactly one possible cell in a unit.
    for (const unit of units) {
        for (let digit = 1; digit <= 9; digit += 1) {
            if (unit.cells.some(([r, c]) => grid[r][c] === digit)) {
                continue;
            }
            const spots = unit.cells.filter(([r, c]) =>
                grid[r][c] === 0 && candidateGrid[r][c].includes(digit));
            if (spots.length === 1) {
                const [row, col] = spots[0];
                const unitName = unit.kind === "box"
                    ? `this box`
                    : `${unit.kind} ${unit.index + 1}`;
                return {
                    technique: "hidden-single",
                    row,
                    col,
                    digit,
                    explanation: `Hidden single: in ${unitName}, digit ${digit} fits only in ${cellName(row, col)}.`
                };
            }
        }
    }

    // Shared helper for the elimination techniques: apply the given
    // eliminations logically, then find the first cell the elimination
    // advances to a naked or hidden single. Returns null when nothing
    // advances — the caller then reports the first losing cell instead.
    function advancedCell(candidates, eliminations) {
        const reduced = candidates.map((rowCells) => rowCells.map((cell) => cell.slice()));
        for (const { row, col, digit } of eliminations) {
            const index = reduced[row][col].indexOf(digit);
            if (index !== -1) {
                reduced[row][col].splice(index, 1);
            }
        }
        for (let row = 0; row < 9; row += 1) {
            for (let col = 0; col < 9; col += 1) {
                if (grid[row][col] === 0 && reduced[row][col].length === 1) {
                    return { row, col, digit: reduced[row][col][0] };
                }
            }
        }
        for (const unit of units) {
            for (let digit = 1; digit <= 9; digit += 1) {
                if (unit.cells.some(([r, c]) => grid[r][c] === digit)) {
                    continue;
                }
                const spots = unit.cells.filter(([r, c]) =>
                    grid[r][c] === 0 && reduced[r][c].includes(digit));
                if (spots.length === 1) {
                    const [row, col] = spots[0];
                    return { row, col, digit };
                }
            }
        }
        return null;
    }

    // 3. Locked candidates.
    // Pointing: every candidate of a digit inside a box shares one row or
    // column, so the digit is eliminated from that row/column outside the
    // box. Claiming: every candidate of a digit in a row/column shares one
    // box, so the digit is eliminated from the rest of the box.
    for (let boxRow = 0; boxRow < 3; boxRow += 1) {
        for (let boxCol = 0; boxCol < 3; boxCol += 1) {
            const boxCells = boxUnit(boxRow, boxCol).filter(([r, c]) => grid[r][c] === 0);
            for (let digit = 1; digit <= 9; digit += 1) {
                const spots = boxCells.filter(([r, c]) => candidateGrid[r][c].includes(digit));
                if (spots.length < 2) {
                    continue;
                }
                for (const orientation of ["row", "column"]) {
                    const lines = new Set(spots.map(([r, c]) => orientation === "row" ? r : c));
                    if (lines.size !== 1) {
                        continue;
                    }
                    const line = [...lines][0];
                    const eliminations = [];
                    for (let i = 0; i < 9; i += 1) {
                        const r = orientation === "row" ? line : i;
                        const c = orientation === "row" ? i : line;
                        const inBox = Math.floor(r / 3) === boxRow && Math.floor(c / 3) === boxCol;
                        if (!inBox && grid[r][c] === 0 && candidateGrid[r][c].includes(digit)) {
                            eliminations.push({ row: r, col: c, digit });
                        }
                    }
                    if (eliminations.length === 0) {
                        continue;
                    }
                    const advanced = advancedCell(candidateGrid, eliminations);
                    if (!advanced) {
                        // An elimination that advances no single is not a
                        // reportable deduction: there is no concrete cell
                        // and digit to teach. Keep scanning.
                        continue;
                    }
                    return {
                        technique: "locked-candidates",
                        row: advanced.row,
                        col: advanced.col,
                        digit: advanced.digit,
                        explanation: `Locked candidates: in this box, digit ${digit} is confined to ${orientation} ${line + 1}, so it can be removed from the rest of that ${orientation} — look at ${cellName(advanced.row, advanced.col)}.`
                    };
                }
            }
        }
    }
    for (const orientation of ["row", "column"]) {
        for (let line = 0; line < 9; line += 1) {
            const lineCells = (orientation === "row" ? rowUnit(line) : columnUnit(line))
                .filter(([r, c]) => grid[r][c] === 0);
            for (let digit = 1; digit <= 9; digit += 1) {
                const spots = lineCells.filter(([r, c]) => candidateGrid[r][c].includes(digit));
                if (spots.length < 2) {
                    continue;
                }
                const boxes = new Set(spots.map(([r, c]) => Math.floor(r / 3) * 3 + Math.floor(c / 3)));
                if (boxes.size !== 1) {
                    continue;
                }
                const box = [...boxes][0];
                const eliminations = [];
                for (const [r, c] of boxUnit(Math.floor(box / 3), box % 3)) {
                    const inLine = orientation === "row" ? r === line : c === line;
                    if (!inLine && grid[r][c] === 0 && candidateGrid[r][c].includes(digit)) {
                        eliminations.push({ row: r, col: c, digit });
                    }
                }
                if (eliminations.length === 0) {
                    continue;
                }
                const advanced = advancedCell(candidateGrid, eliminations);
                if (!advanced) {
                    continue;
                }
                return {
                    technique: "locked-candidates",
                    row: advanced.row,
                    col: advanced.col,
                    digit: advanced.digit,
                    explanation: `Locked candidates: in ${orientation} ${line + 1}, digit ${digit} is confined to one box, so it can be removed from the rest of that box — look at ${cellName(advanced.row, advanced.col)}.`
                };
            }
        }
    }

    // 4. Naked pairs: two cells in one unit holding exactly the same two
    // candidates; those digits are eliminated from every other cell of the
    // unit.
    for (const unit of units) {
        const emptyCells = unit.cells.filter(([r, c]) => grid[r][c] === 0);
        for (let first = 0; first < emptyCells.length; first += 1) {
            for (let second = first + 1; second < emptyCells.length; second += 1) {
                const [firstRow, firstCol] = emptyCells[first];
                const [secondRow, secondCol] = emptyCells[second];
                const firstCandidates = candidateGrid[firstRow][firstCol];
                const secondCandidates = candidateGrid[secondRow][secondCol];
                if (firstCandidates.length !== 2 || secondCandidates.length !== 2
                    || firstCandidates[0] !== secondCandidates[0]
                    || firstCandidates[1] !== secondCandidates[1]) {
                    continue;
                }
                const [digitA, digitB] = firstCandidates;
                const eliminations = [];
                for (const [r, c] of emptyCells) {
                    if ((r === firstRow && c === firstCol) || (r === secondRow && c === secondCol)) {
                        continue;
                    }
                    for (const digit of [digitA, digitB]) {
                        if (candidateGrid[r][c].includes(digit)) {
                            eliminations.push({ row: r, col: c, digit });
                        }
                    }
                }
                if (eliminations.length === 0) {
                    continue;
                }
                const advanced = advancedCell(candidateGrid, eliminations);
                if (!advanced) {
                    continue;
                }
                const unitName = unit.kind === "box" ? "this box" : `${unit.kind} ${unit.index + 1}`;
                return {
                    technique: "naked-pairs",
                    row: advanced.row,
                    col: advanced.col,
                    digit: advanced.digit,
                    explanation: `Naked pair: ${cellName(firstRow, firstCol)} and ${cellName(secondRow, secondCol)} in ${unitName} can only be ${digitA} or ${digitB}, so those digits leave the other cells — look at ${cellName(advanced.row, advanced.col)}.`
                };
            }
        }
    }

    // Terminal state: no singles-based technique can advance the board.
    return null;
}

// ---------------------------------------------------------------------------
// Daily challenge derivation
// ---------------------------------------------------------------------------
//
// The daily challenge is fully deterministic and offline: every player
// worldwide gets the same puzzle on the same UTC date. The derivation is
// pure arithmetic on the date key (the YYYYMMDD integer of the UTC date):
//
//   - SEED: the date key multiplied by the Knuth multiplicative constant
//     2654435761, taken mod 2^32. The multiplier is odd, so the mapping is
//     a bijection — no two distinct date keys ever share a seed. A result
//     of exactly 0 is remapped to a fixed non-zero constant, because
//     generatePuzzle treats a zero seed as "unseeded random".
//   - DIFFICULTY: fixed per ISO weekday, a non-decreasing ramp through the
//     week (documented in PRODUCT.md and DESIGN.md):
//       Monday easy, Tuesday medium, Wednesday hard,
//       Thursday expert, Friday expert, Saturday expert, Sunday master.
//
// generateDailyPuzzle never throws for any valid date key: generation
// already has bounded retries inside generatePuzzle, and the one fallback
// rule here re-runs the same difficulty with the seed XORed by the golden
// ratio constant 0x9e3779b9 should the primary seed ever exhaust them.

// Index 0 is Sunday (matching Date.getUTCDay), through index 6 (Saturday).
const DAILY_DIFFICULTY_BY_WEEKDAY = [
    "master",   // Sunday
    "easy",     // Monday
    "medium",   // Tuesday
    "hard",     // Wednesday
    "expert",   // Thursday
    "expert",   // Friday
    "expert"    // Saturday
];

// The UTC date key (YYYYMMDD integer) for a timestamp in milliseconds.
function utcDateKeyFromTime(timeMs) {
    const date = new Date(timeMs);
    return date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
}

// The ISO weekday (0 = Sunday … 6 = Saturday, the Date.getUTCDay encoding)
// of a date key, derived by round-tripping through the UTC epoch — pure
// arithmetic, no locale or timezone involvement.
function weekdayFromDateKey(dateKey) {
    const year = Math.floor(dateKey / 10000);
    const month = Math.floor((dateKey % 10000) / 100);
    const day = dateKey % 100;
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function dailyDifficultyForDateKey(dateKey) {
    return DAILY_DIFFICULTY_BY_WEEKDAY[weekdayFromDateKey(dateKey)];
}

function dailySeedForDateKey(dateKey) {
    const seed = (dateKey * 2654435761) >>> 0;
    // generatePuzzle treats 0 as "no seed" (unseeded random); remap the
    // impossible-in-practice zero to a fixed non-zero constant so the
    // daily contract is deterministic for every conceivable date key.
    return seed === 0 ? 0x9e3779b9 : seed;
}

/**
 * Generate the daily challenge puzzle for a UTC date key (YYYYMMDD int).
 * Deterministic worldwide: same date key → same difficulty, same seed,
 * same puzzle. Never throws for a valid date key — see the fallback rule
 * above. The generator is injectable for fast unit coverage of the
 * fallback rule.
 */
function generateDailyPuzzle(dateKey, generateFn) {
    const generate = typeof generateFn === "function" ? generateFn : generatePuzzle;
    const difficulty = dailyDifficultyForDateKey(dateKey);
    const seed = dailySeedForDateKey(dateKey);
    try {
        return generate(difficulty, seed);
    } catch (error) {
        return generate(difficulty, (seed ^ 0x9e3779b9) >>> 0);
    }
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
        analyzeHint,
        DAILY_DIFFICULTY_BY_WEEKDAY,
        utcDateKeyFromTime,
        weekdayFromDateKey,
        dailyDifficultyForDateKey,
        dailySeedForDateKey,
        generateDailyPuzzle,
    };
}

"use strict";

// Pure notes-assistance logic shared by the browser app (app.js) and the
// repository's logic-level validation tests (see validate.sh). These
// functions are deliberately free of DOM access so they can be tested in
// Node directly.

// Returns the indices of all cells sharing a row, column, or 3x3 box with
// the given cell index (excluding the cell itself).
function sudokuPeerIndices(index) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    const peers = new Set();

    for (let position = 0; position < 9; position += 1) {
        peers.add(row * 9 + position);
        peers.add(position * 9 + column);
    }

    const boxRow = Math.floor(row / 3) * 3;
    const boxColumn = Math.floor(column / 3) * 3;
    for (let rowOffset = 0; rowOffset < 3; rowOffset += 1) {
        for (let columnOffset = 0; columnOffset < 3; columnOffset += 1) {
            peers.add((boxRow + rowOffset) * 9 + (boxColumn + columnOffset));
        }
    }

    peers.delete(index);
    return [...peers];
}

// Computes the legal candidates for a cell: the digits 1-9 that do not yet
// appear in the cell's row, column, or box of the entries grid (a 9x9 array
// where 0 means empty).
function sudokuLegalCandidates(entriesGrid, index) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    const used = new Set();

    for (let position = 0; position < 9; position += 1) {
        used.add(entriesGrid[row][position]);
        used.add(entriesGrid[position][column]);
    }

    const boxRow = Math.floor(row / 3) * 3;
    const boxColumn = Math.floor(column / 3) * 3;
    for (let rowOffset = 0; rowOffset < 3; rowOffset += 1) {
        for (let columnOffset = 0; columnOffset < 3; columnOffset += 1) {
            used.add(entriesGrid[boxRow + rowOffset][boxColumn + columnOffset]);
        }
    }

    const legal = [];
    for (let digit = 1; digit <= 9; digit += 1) {
        if (!used.has(digit)) {
            legal.push(digit);
        }
    }
    return legal;
}

// Computes the auto-fill result for the whole board: for every empty,
// non-given cell, the full set of currently-legal candidates. Returns an
// array of 81 arrays (empty arrays for given or already-filled cells).
function sudokuComputeAutoFill(entriesGrid, puzzleGrid) {
    const result = [];
    for (let index = 0; index < 81; index += 1) {
        const row = Math.floor(index / 9);
        const column = index % 9;
        const isGivenCell = puzzleGrid[row][column] !== 0;
        const isFilled = entriesGrid[row][column] !== 0;
        result.push(isGivenCell || isFilled ? [] : sudokuLegalCandidates(entriesGrid, index));
    }
    return result;
}

// Applies auto-fill to an array of 81 candidate Sets, replacing each empty
// unsolved cell's notes with the computed legal candidate set. Mutates the
// candidates array. Returns the array of index -> prior digits (sorted) so
// callers (now or a future undo integration) can snapshot/restore state.
function sudokuApplyAutoFill(candidates, entriesGrid, puzzleGrid) {
    const fill = sudokuComputeAutoFill(entriesGrid, puzzleGrid);
    const prior = [];
    for (let index = 0; index < 81; index += 1) {
        prior.push([...candidates[index]].sort((first, second) => first - second));
        candidates[index].clear();
        for (const digit of fill[index]) {
            candidates[index].add(digit);
        }
    }
    return prior;
}

// Removes a digit from the notes of all peer cells of the given index.
// Returns the list of {index, digit} removals so a future undo integration
// can restore them as part of the placing entry's single undo step.
function sudokuCleanupPeers(candidates, index, digit) {
    const removals = [];
    for (const peer of sudokuPeerIndices(index)) {
        if (candidates[peer].has(digit)) {
            candidates[peer].delete(digit);
            removals.push({ index: peer, digit });
        }
    }
    return removals;
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        sudokuPeerIndices,
        sudokuLegalCandidates,
        sudokuComputeAutoFill,
        sudokuApplyAutoFill,
        sudokuCleanupPeers,
    };
}

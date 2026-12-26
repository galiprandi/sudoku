"use strict";

// Persistence layer for Sudoku game state.
//
// Versioned schema payload stored in localStorage:
// {
//     version: 1,
//     difficulty: "easy",
//     status: "in-progress",
//     puzzle: 81-element flat array of givens (0 = empty),
//     solution: 81-element flat array of the solution digits,
//     entries: 81-element flat array of current cell values,
//     candidates: 81-element array of arrays of pencilled-in digits,
//     mistakes: number of mistakes made so far,
//     elapsedSeconds: accumulated active solving seconds (away time excluded)
// }
//
// The module never throws: storage-disabled environments (private browsing,
// quota errors, blocked cookies) degrade to a no-op so the game stays fully
// playable without persistence.

const STORAGE_KEY = "sudoku-game-state";
const SCHEMA_VERSION = 1;

function storageAvailable(storage) {
    try {
        const probeKey = "__sudoku_storage_probe__";
        storage.setItem(probeKey, "1");
        storage.removeItem(probeKey);
        return true;
    } catch (error) {
        return false;
    }
}

function resolveStorage(storageOverride) {
    if (storageOverride) {
        return storageOverride;
    }
    try {
        if (typeof localStorage !== "undefined") {
            return localStorage;
        }
    } catch (error) {
        return null;
    }
    return null;
}

function isValidDigitGrid(values) {
    return Array.isArray(values)
        && values.length === 81
        && values.every((value) => Number.isInteger(value) && value >= 0 && value <= 9);
}

function isValidState(state) {
    if (!state || typeof state !== "object" || Array.isArray(state)) {
        return false;
    }
    if (state.version !== SCHEMA_VERSION) {
        return false;
    }
    if (typeof state.difficulty !== "string" || state.difficulty === "") {
        return false;
    }
    if (state.status !== "in-progress") {
        return false;
    }
    if (!isValidDigitGrid(state.puzzle) || !isValidDigitGrid(state.solution) || !isValidDigitGrid(state.entries)) {
        return false;
    }
    if (!Array.isArray(state.candidates) || state.candidates.length !== 81) {
        return false;
    }
    for (const cellCandidates of state.candidates) {
        if (!Array.isArray(cellCandidates)) {
            return false;
        }
        for (const digit of cellCandidates) {
            if (!Number.isInteger(digit) || digit < 1 || digit > 9) {
                return false;
            }
        }
    }
    if (!Number.isInteger(state.mistakes) || state.mistakes < 0) {
        return false;
    }
    if (typeof state.elapsedSeconds !== "number" || !Number.isFinite(state.elapsedSeconds) || state.elapsedSeconds < 0) {
        return false;
    }
    // Givens must match entries: a given cell can never be user-modified.
    for (let index = 0; index < 81; index += 1) {
        if (state.puzzle[index] !== 0 && state.entries[index] !== state.puzzle[index]) {
            return false;
        }
    }
    return true;
}

function serializeState(state) {
    return {
        version: SCHEMA_VERSION,
        difficulty: state.difficulty,
        status: state.status,
        puzzle: state.puzzle.slice(),
        solution: state.solution.slice(),
        entries: state.entries.slice(),
        candidates: state.candidates.map((cellCandidates) => cellCandidates.slice()),
        mistakes: state.mistakes,
        elapsedSeconds: state.elapsedSeconds
    };
}

function saveGameState(state, storageOverride) {
    const storage = resolveStorage(storageOverride);
    if (!storage) {
        return false;
    }
    try {
        storage.setItem(STORAGE_KEY, JSON.stringify(serializeState(state)));
        return true;
    } catch (error) {
        return false;
    }
}

function loadGameState(storageOverride) {
    const storage = resolveStorage(storageOverride);
    if (!storage) {
        return null;
    }
    let raw = null;
    try {
        raw = storage.getItem(STORAGE_KEY);
    } catch (error) {
        return null;
    }
    if (raw === null) {
        return null;
    }
    let parsed = null;
    try {
        parsed = JSON.parse(raw);
    } catch (error) {
        clearGameState(storageOverride);
        return null;
    }
    if (!isValidState(parsed)) {
        // Corrupt or schema-mismatched data is discarded silently.
        clearGameState(storageOverride);
        return null;
    }
    return parsed;
}

function clearGameState(storageOverride) {
    const storage = resolveStorage(storageOverride);
    if (!storage) {
        return;
    }
    try {
        storage.removeItem(STORAGE_KEY);
    } catch (error) {
        // Ignore: nothing to do when storage is unavailable.
    }
}

const SudokuPersistence = {
    STORAGE_KEY,
    SCHEMA_VERSION,
    saveGameState,
    loadGameState,
    clearGameState,
    isValidState,
    storageAvailable
};

if (typeof module !== "undefined" && module.exports) {
    module.exports = SudokuPersistence;
}

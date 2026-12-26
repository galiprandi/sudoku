"use strict";

// Mechanical round-trip tests for the persistence layer, executed by
// validate.sh in plain Node with an in-memory localStorage stand-in.

const assert = require("assert");
const {
    STORAGE_KEY,
    SCHEMA_VERSION,
    saveGameState,
    loadGameState,
    clearGameState,
    isValidState,
    storageAvailable
} = require("./persistence");

function createMemoryStorage() {
    const data = new Map();
    return {
        getItem: (key) => (data.has(key) ? data.get(key) : null),
        setItem: (key, value) => data.set(key, String(value)),
        removeItem: (key) => data.delete(key)
    };
}

function createThrowingStorage() {
    return {
        getItem: () => { throw new Error("storage disabled"); },
        setItem: () => { throw new Error("storage disabled"); },
        removeItem: () => { throw new Error("storage disabled"); }
    };
}

function consistentState() {
    // A minimal valid payload: one given at index 0, one user entry at index
    // 80, candidates pencilled at index 40.
    return {
        version: SCHEMA_VERSION,
        difficulty: "easy",
        status: "in-progress",
        puzzle: (() => { const grid = Array(81).fill(0); grid[0] = 3; return grid; })(),
        solution: Array.from({ length: 81 }, (_, index) => (index % 9) + 1),
        entries: (() => { const grid = Array(81).fill(0); grid[0] = 3; grid[80] = 5; return grid; })(),
        candidates: Array.from({ length: 81 }, (_, index) => (index === 40 ? [1, 4, 9] : [])),
        mistakes: 2,
        elapsedSeconds: 754
    };
}

// 1. Save/load round-trip preserves every field exactly.
{
    const storage = createMemoryStorage();
    const state = consistentState();
    assert.strictEqual(saveGameState(state, storage), true, "save should succeed with working storage");
    const loaded = loadGameState(storage);
    assert.deepStrictEqual(loaded, state, "round-trip must restore the exact saved state");
}

// 2. Clearing removes the save.
{
    const storage = createMemoryStorage();
    saveGameState(consistentState(), storage);
    clearGameState(storage);
    assert.strictEqual(loadGameState(storage), null, "cleared state must not load");
    assert.strictEqual(storage.getItem(STORAGE_KEY), null, "storage key must be removed");
}

// 3. Corrupt JSON is discarded silently.
{
    const storage = createMemoryStorage();
    storage.setItem(STORAGE_KEY, "{not json!");
    assert.strictEqual(loadGameState(storage), null, "corrupt JSON must not load");
    assert.strictEqual(storage.getItem(STORAGE_KEY), null, "corrupt payload must be discarded");
}

// 4. Schema version mismatch is discarded silently.
{
    const storage = createMemoryStorage();
    const state = consistentState();
    state.version = SCHEMA_VERSION + 1;
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    assert.strictEqual(loadGameState(storage), null, "future schema version must not load");
    assert.strictEqual(storage.getItem(STORAGE_KEY), null, "mismatched payload must be discarded");
}

// 5. Structurally invalid payloads are rejected by validation.
{
    const base = consistentState();
    const mutations = [
        (s) => { s.entries = s.entries.slice(0, 80); },
        (s) => { s.candidates[3] = [0]; },
        (s) => { s.candidates[3] = [10]; },
        (s) => { s.mistakes = -1; },
        (s) => { s.elapsedSeconds = -5; },
        (s) => { s.elapsedSeconds = NaN; },
        (s) => { s.difficulty = ""; },
        (s) => { s.status = "won"; },
        (s) => { s.entries[0] = 7; }, // given cell overwritten — inconsistent
    ];
    for (const mutate of mutations) {
        const copy = JSON.parse(JSON.stringify(base));
        mutate(copy);
        assert.strictEqual(isValidState(copy), false, "invalid payload must fail validation");
    }
    assert.strictEqual(isValidState(base), true, "valid payload must pass validation");
    assert.strictEqual(isValidState(null), false);
    assert.strictEqual(isValidState("string"), false);
}

// 6. Storage-disabled environments degrade gracefully: no throws, no persistence.
{
    const throwing = createThrowingStorage();
    assert.strictEqual(saveGameState(consistentState(), throwing), false, "save must report failure without throwing");
    assert.strictEqual(loadGameState(throwing), null, "load must return null without throwing");
    clearGameState(throwing); // must not throw
    assert.strictEqual(storageAvailable(throwing), false, "probe must detect unavailable storage");
    assert.strictEqual(storageAvailable(createMemoryStorage()), true, "probe must accept working storage");
}

// 7. Serialization is defensive: mutating the original after saving does not leak.
{
    const storage = createMemoryStorage();
    const state = consistentState();
    saveGameState(state, storage);
    state.entries[80] = 9;
    state.candidates[40] = [2];
    const loaded = loadGameState(storage);
    assert.strictEqual(loaded.entries[80], 5, "saved snapshot must be isolated from later mutation");
    assert.deepStrictEqual(loaded.candidates[40], [1, 4, 9]);
}

console.log("persistence round-trip tests passed");

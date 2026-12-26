"use strict";

// Logic-level tests for the undo/redo history mechanism.

const { createHistory } = require("./history");

function fail(message) {
    throw new Error(`history test failed: ${message}`);
}

function assert(condition, message) {
    if (!condition) {
        fail(message);
    }
}

// --- Basic push/undo/redo ---------------------------------------------------
{
    const history = createHistory();
    assert(!history.canUndo(), "fresh history must not be undoable");
    assert(!history.canRedo(), "fresh history must not be redoable");
    assert(history.undo() === null, "undo on empty history returns null");
    assert(history.redo() === null, "redo on empty history returns null");

    history.push({ id: 1 });
    assert(history.canUndo(), "after push, undo must be available");
    assert(!history.canRedo(), "after push, redo must not be available");

    const undone = history.undo();
    assert(undone && undone.id === 1, "undo must return the pushed entry");
    assert(!history.canUndo(), "after undoing the only entry, undo unavailable");
    assert(history.canRedo(), "after undo, redo must be available");

    const redone = history.redo();
    assert(redone && redone.id === 1, "redo must return the same entry");
    assert(history.canUndo(), "after redo, undo available again");
    assert(!history.canRedo(), "after full redo, redo unavailable");
}

// --- Complex sequence: 10 undos, 5 redos, new push clears redo tail ---------
{
    const history = createHistory();
    for (let i = 1; i <= 12; i += 1) {
        history.push({ id: i });
    }
    assert(history.size() === 12, "history must contain 12 entries");

    // Undo 10 steps: position now at 2.
    const undos = [];
    for (let i = 0; i < 10; i += 1) {
        undos.push(history.undo());
    }
    assert(undos.every((entry) => entry !== null), "10 undos must all succeed");
    assert(undos[0].id === 12, "first undo must return newest entry");
    assert(undos[9].id === 3, "tenth undo must return entry 3");
    assert(history.getPosition() === 2, "position must be 2 after 10 undos");

    // Redo 5 steps: position now at 7.
    const redos = [];
    for (let i = 0; i < 5; i += 1) {
        redos.push(history.redo());
    }
    assert(redos[0].id === 3, "first redo must reapply entry 3");
    assert(redos[4].id === 7, "fifth redo must reapply entry 7");
    assert(history.getPosition() === 7, "position must be 7 after 5 redos");
    assert(history.canRedo(), "redo must still be available before new push");

    // New player action invalidates the redo tail (entries 8-12 dropped).
    history.push({ id: 100 });
    assert(!history.canRedo(), "new push must clear the redo stack");
    assert(history.size() === 8, "redo tail entries must be truncated");
    assert(history.getPosition() === 8, "position must be at the end");

    // Undo must still walk back through entries 7..1 in exact order.
    const sequence = [];
    let entry = history.undo();
    while (entry !== null) {
        sequence.push(entry.id);
        entry = history.undo();
    }
    const expected = [100, 7, 6, 5, 4, 3, 2, 1];
    assert(
        sequence.length === expected.length && sequence.every((id, i) => id === expected[i]),
        `undo sequence must be exact, got ${sequence.join(",")}`
    );
    assert(!history.canUndo(), "at start of history, undo unavailable");
}

// --- Unlimited depth ----------------------------------------------------------
{
    const history = createHistory();
    for (let i = 0; i < 1000; i += 1) {
        history.push({ id: i });
    }
    assert(history.size() === 1000, "history must not cap depth");
    for (let i = 0; i < 1000; i += 1) {
        assert(history.undo() !== null, "every undo step must succeed");
    }
    assert(history.undo() === null, "undo past the start returns null");
}

// --- Clear --------------------------------------------------------------------
{
    const history = createHistory();
    history.push({ id: 1 });
    history.push({ id: 2 });
    history.clear();
    assert(!history.canUndo() && !history.canRedo(), "clear resets undo/redo");
    assert(history.size() === 0 && history.getPosition() === 0, "clear resets counters");
}

console.log("test-history.js: all history tests passed");

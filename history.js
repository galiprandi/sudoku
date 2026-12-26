"use strict";

/*
 * Move history for unlimited undo/redo.
 *
 * A move records the exact before/after state of the single cell it touched:
 *   { index, before: { value, notes }, after: { value, notes } }
 * where `notes` is a sorted array of candidate digits. Snapshot semantics keep
 * reversal exact regardless of how the move was produced (digit entry, erase,
 * note toggle, or any future bulk operation).
 *
 * The module is environment-agnostic: it attaches to `module.exports` in Node
 * (so validate.sh can exercise the logic) and to `window.SudokuHistory` in the
 * browser.
 */
(function factory(root) {
    function normalizeNotes(notes) {
        return [...notes].sort((first, second) => first - second);
    }

    function cloneCellState(state) {
        return { value: state.value, notes: normalizeNotes(state.notes) };
    }

    function createHistory() {
        return {
            undoStack: [],
            redoStack: [],
        };
    }

    function clearHistory(history) {
        history.undoStack.length = 0;
        history.redoStack.length = 0;
    }

    function recordMove(history, move) {
        history.undoStack.push({
            index: move.index,
            before: cloneCellState(move.before),
            after: cloneCellState(move.after),
        });
        // Standard semantics: a new player action invalidates the redo stack.
        history.redoStack.length = 0;
    }

    function canUndo(history) {
        return history.undoStack.length > 0;
    }

    function canRedo(history) {
        return history.redoStack.length > 0;
    }

    // Pops the most recent move for undoing. The caller applies `move.before`
    // to the board; the move is pushed onto the redo stack here so ordering is
    // guaranteed correct regardless of caller behavior.
    function popUndo(history) {
        if (!canUndo(history)) {
            return null;
        }
        const move = history.undoStack.pop();
        history.redoStack.push(move);
        return move;
    }

    // Pops the most recent undone move for redoing. The caller applies
    // `move.after` to the board.
    function popRedo(history) {
        if (!canRedo(history)) {
            return null;
        }
        const move = history.redoStack.pop();
        history.undoStack.push(move);
        return move;
    }

    const api = {
        createHistory,
        clearHistory,
        recordMove,
        canUndo,
        canRedo,
        popUndo,
        popRedo,
        cloneCellState,
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    } else {
        root.SudokuHistory = api;
    }
})(typeof window !== "undefined" ? window : globalThis);

"use strict";

// Generic undo/redo history stack.
// Each entry is an opaque object supplied by the caller, typically holding
// "before" and "after" snapshots of the mutated state. The stack implements
// standard semantics: pushing a new entry after undoing truncates the redo
// tail.
function createHistory() {
    const entries = [];
    let position = 0; // number of entries currently applied

    return {
        push(entry) {
            entries.length = position; // drop any redo tail
            entries.push(entry);
            position = entries.length;
        },
        canUndo() {
            return position > 0;
        },
        canRedo() {
            return position < entries.length;
        },
        // Returns the entry to reverse, or null when at the start of history.
        undo() {
            if (position === 0) {
                return null;
            }
            position -= 1;
            return entries[position];
        },
        // Returns the entry to reapply, or null when at the end of history.
        redo() {
            if (position >= entries.length) {
                return null;
            }
            const entry = entries[position];
            position += 1;
            return entry;
        },
        clear() {
            entries.length = 0;
            position = 0;
        },
        size() {
            return entries.length;
        },
        getPosition() {
            return position;
        }
    };
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = { createHistory };
}

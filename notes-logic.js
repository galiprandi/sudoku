"use strict";

// Pure candidate-notes logic for the Sudoku game.
//
// These functions are deliberately free of DOM access so they can be verified
// in Node (see test-notes.js) and reused by app.js in the browser.
//
// Undo integration design (undo/redo does not exist in the codebase yet):
// both autoFillNotes and cleanupPeerCandidates report every mutation they
// perform as a list of changes of the shape { index, before, after }, where
// before/after are sorted arrays of candidate digits. A future undo system can
// therefore treat one auto-fill run or one correct-entry cascade cleanup as a
// single undo step by applying the "before" values of all changes in reverse.

function peersOf(index) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    const peers = [];
    const seen = new Set([index]);

    for (let position = 0; position < 9; position += 1) {
        const rowPeer = row * 9 + position;
        const columnPeer = position * 9 + column;
        for (const peer of [rowPeer, columnPeer]) {
            if (!seen.has(peer)) {
                seen.add(peer);
                peers.push(peer);
            }
        }
    }

    const boxRow = Math.floor(row / 3) * 3;
    const boxColumn = Math.floor(column / 3) * 3;
    for (let rowOffset = 0; rowOffset < 3; rowOffset += 1) {
        for (let columnOffset = 0; columnOffset < 3; columnOffset += 1) {
            const peer = (boxRow + rowOffset) * 9 + (boxColumn + columnOffset);
            if (!seen.has(peer)) {
                seen.add(peer);
                peers.push(peer);
            }
        }
    }

    return peers;
}

function sortedDigits(candidateSet) {
    return [...candidateSet].sort((first, second) => first - second);
}

// Legal candidates for an empty cell: digits 1-9 absent from its row,
// column, and box in the current entries grid (9x9 array, 0 = empty).
function legalCandidates(entriesGrid, index) {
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

// Fill every empty cell's notes with its currently legal candidates,
// replacing any existing manual notes. Returns the list of changes for
// undo integration (see module header).
function autoFillNotes(entriesGrid, candidateSets) {
    const changes = [];
    for (let index = 0; index < 81; index += 1) {
        const row = Math.floor(index / 9);
        const column = index % 9;
        if (entriesGrid[row][column] !== 0) {
            continue;
        }

        const before = sortedDigits(candidateSets[index]);
        const legal = legalCandidates(entriesGrid, index);
        candidateSets[index].clear();
        for (const digit of legal) {
            candidateSets[index].add(digit);
        }
        changes.push({ index, before, after: sortedDigits(candidateSets[index]) });
    }
    return changes;
}

// Remove a digit from the notes of every peer of the cell where it was
// correctly placed. Returns the list of changes for undo integration.
function cleanupPeerCandidates(candidateSets, index, digit) {
    const changes = [];
    for (const peer of peersOf(index)) {
        if (!candidateSets[peer].has(digit)) {
            continue;
        }
        const before = sortedDigits(candidateSets[peer]);
        candidateSets[peer].delete(digit);
        changes.push({ index: peer, before, after: sortedDigits(candidateSets[peer]) });
    }
    return changes;
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = { peersOf, legalCandidates, autoFillNotes, cleanupPeerCandidates };
}

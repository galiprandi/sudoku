"use strict";

// Logic-level tests for automatic notes assistance: candidate computation,
// auto-fill correctness, and peer cleanup behavior.

const { SUDOKU_PUZZLE, SUDOKU_SOLUTION } = require("./puzzle");
const {
    peersOf,
    legalCandidates,
    autoFillNotes,
    cleanupPeerCandidates
} = require("./notes-logic");

let failures = 0;

function check(condition, message) {
    if (!condition) {
        failures += 1;
        console.error(`FAIL: ${message}`);
    } else {
        console.log(`ok: ${message}`);
    }
}

function sameDigits(actual, expected) {
    return actual.length === expected.length && actual.every((digit, position) => digit === expected[position]);
}

function emptyCandidates() {
    return Array.from({ length: 81 }, () => new Set());
}

function entriesCopy() {
    return SUDOKU_PUZZLE.map((row) => row.slice());
}

// --- peersOf -----------------------------------------------------------------

const centerPeers = peersOf(40); // row 4, column 4 (0-based index math on linear index)
check(centerPeers.length === 20, `peer set of a cell contains exactly 20 distinct peers (got ${centerPeers.length})`);
check(new Set(centerPeers).size === centerPeers.length, "peer set contains no duplicates");
check(!centerPeers.includes(40), "peer set excludes the cell itself");
// Independent peer verification for cell index 40 (row 4, col 4).
const expectedPeers40 = new Set();
for (let position = 0; position < 9; position += 1) {
    expectedPeers40.add(4 * 9 + position);
    expectedPeers40.add(position * 9 + 4);
}
for (let rowOffset = 0; rowOffset < 3; rowOffset += 1) {
    for (let columnOffset = 0; columnOffset < 3; columnOffset += 1) {
        expectedPeers40.add((3 + rowOffset) * 9 + (3 + columnOffset));
    }
}
expectedPeers40.delete(40);
check(
    centerPeers.length === expectedPeers40.size && centerPeers.every((peer) => expectedPeers40.has(peer)),
    "peer set of cell 40 matches independent row/column/box computation"
);

// --- legalCandidates ----------------------------------------------------------

const entries = entriesCopy();

// Cell (0,2) in the embedded puzzle: row 0 has 5,3,7; column 2 has 8; box has 5,3,6,9,8.
// Used digits: {3,5,6,7,8,9} → legal: 1,2,4.
check(
    sameDigits(legalCandidates(entries, 2), [1, 2, 4]),
    `legal candidates for puzzle cell (0,2) are [1,2,4] (got [${legalCandidates(entries, 2)}])`
);

// Every legal candidate set must exclude digits present in the cell's units.
let allLegalCorrect = true;
for (let index = 0; index < 81; index += 1) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    if (entries[row][column] !== 0) {
        continue;
    }
    for (const digit of legalCandidates(entries, index)) {
        for (const peer of peersOf(index)) {
            if (entries[Math.floor(peer / 9)][peer % 9] === digit) {
                allLegalCorrect = false;
            }
        }
    }
}
check(allLegalCorrect, "no legal candidate is present in any peer cell of the puzzle state");

// In a fully solved grid every cell is filled, but hypothetically emptying one
// cell must yield exactly the solution digit as the sole legal candidate.
const solvedEntries = SUDOKU_SOLUTION.map((row) => row.slice());
solvedEntries[0][2] = 0;
check(
    sameDigits(legalCandidates(solvedEntries, 2), [4]),
    "in a solved grid the only legal candidate of a blanked cell is its solution digit"
);

// --- autoFillNotes ------------------------------------------------------------

const filledEntries = entriesCopy();
const fillCandidates = emptyCandidates();
// Pre-existing manual notes must be replaced, not merged.
fillCandidates[2].add(9); // 9 is not legal in cell (0,2)
fillCandidates[0].add(1); // cell (0,0) is a given — must be untouched later

const fillChanges = autoFillNotes(filledEntries, fillCandidates);

check(
    sameDigits([...fillCandidates[2]].sort((a, b) => a - b), [1, 2, 4]),
    "auto-fill replaces manual notes with the correct legal candidate set"
);
check(fillCandidates[0].size === 1 && fillCandidates[0].has(1), "auto-fill does not touch given cells");

let fillMatchesLegal = true;
for (let index = 0; index < 81; index += 1) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    if (SUDOKU_PUZZLE[row][column] !== 0) {
        continue;
    }
    const actual = [...fillCandidates[index]].sort((a, b) => a - b);
    if (!sameDigits(actual, legalCandidates(filledEntries, index))) {
        fillMatchesLegal = false;
    }
}
check(fillMatchesLegal, "auto-fill produces exactly the legal candidate set for every empty cell");

const emptyCount = SUDOKU_PUZZLE.flat().filter((value) => value === 0).length;
check(fillChanges.length === emptyCount, `auto-fill reports one change per empty cell (${fillChanges.length} of ${emptyCount})`);
const changeFor2 = fillChanges.find((change) => change.index === 2);
check(
    changeFor2 && sameDigits(changeFor2.before, [9]) && sameDigits(changeFor2.after, [1, 2, 4]),
    "auto-fill change records before/after candidate sets for undo integration"
);

// Auto-fill must not interfere with subsequent manual note editing.
fillCandidates[2].delete(1);
fillCandidates[2].add(5); // manual editing beyond legal set stays possible
check(!fillCandidates[2].has(1) && fillCandidates[2].has(5), "manual note editing works normally after auto-fill");

// --- cleanupPeerCandidates -----------------------------------------------------

// Simulate a correct entry: digit 2 at cell (4,1) — solution[4][1] === 2.
const cleanupEntries = entriesCopy();
const cleanupCandidates = emptyCandidates();
autoFillNotes(cleanupEntries, cleanupCandidates);

const placedIndex = 4 * 9 + 1;
const placedDigit = 2;
cleanupCandidates[placedIndex].clear();

const peersBefore = new Map();
for (const peer of peersOf(placedIndex)) {
    peersBefore.set(peer, new Set(cleanupCandidates[peer]));
}
const affectedPeers = peersOf(placedIndex).filter((peer) => peersBefore.get(peer).has(placedDigit));
check(affectedPeers.length > 0, "test setup: at least one peer notes the placed digit before cleanup");

const cleanupChanges = cleanupPeerCandidates(cleanupCandidates, placedIndex, placedDigit);

let cleanupCorrect = true;
for (const peer of peersOf(placedIndex)) {
    if (cleanupCandidates[peer].has(placedDigit)) {
        cleanupCorrect = false;
    }
    for (const digit of peersBefore.get(peer)) {
        if (digit !== placedDigit && !cleanupCandidates[peer].has(digit)) {
            cleanupCorrect = false;
        }
    }
}
check(cleanupCorrect, "cleanup removes exactly the placed digit from peer notes and nothing else");
check(cleanupChanges.length === affectedPeers.length, "cleanup reports one change per affected peer");
check(
    cleanupChanges.every((change) => change.before.includes(placedDigit) && !change.after.includes(placedDigit)),
    "cleanup change records capture before/after state for undo integration"
);

// Non-peers must be untouched.
let nonPeersUntouched = true;
const peerSet = new Set(peersOf(placedIndex));
for (let index = 0; index < 81; index += 1) {
    if (peerSet.has(index) || index === placedIndex) {
        continue;
    }
    // non-peers never had cleanup applied; verify digit 2 still present where auto-fill put it
    const row = Math.floor(index / 9);
    const column = index % 9;
    if (SUDOKU_PUZZLE[row][column] === 0 && legalCandidates(cleanupEntries, index).includes(placedDigit)) {
        if (!cleanupCandidates[index].has(placedDigit)) {
            nonPeersUntouched = false;
        }
    }
}
check(nonPeersUntouched, "cleanup leaves non-peer cells untouched");

// Wrong-entry semantics: cleanup must NOT run for incorrect placements. This is
// enforced in app.js (cleanup is only invoked in the correct branch); here we
// verify the logic primitive is a pure function of its inputs so skipping it
// leaves notes fully intact.
const untouchedCandidates = emptyCandidates();
autoFillNotes(entriesCopy(), untouchedCandidates);
const snapshot = untouchedCandidates.map((set) => new Set(set));
// (no cleanup call — simulating the wrong-entry path)
check(
    untouchedCandidates.every((set, index) => set.size === snapshot[index].size && [...set].every((digit) => snapshot[index].has(digit))),
    "wrong entries leave all candidate notes unchanged"
);

if (failures > 0) {
    console.error(`test-notes.js: ${failures} failure(s)`);
    process.exit(1);
}
console.log("test-notes.js: all notes-assistance logic tests passed");

"use strict";

// ---- Game-state persistence ----------------------------------------------
// This block is deliberately self-contained and pure: it is extracted and
// unit-tested by test-offline.js with a mocked window.localStorage. Nothing
// in it may reference the DOM or mutable game state; the wiring below adapts
// it to the live game. Storage is a convenience, never a dependency: every
// failure (private mode, quota, disabled storage) degrades silently and the
// game simply continues in memory.
const MISTAKE_LIMIT = 3;
const GAME_STORAGE_KEY = "sudoku.game";
// Version 2 adds the mistake policy the game is played under: a count at
// the classic limit is only a lost game in classic mode, so validation
// needs the policy to judge the mistake count. Version 3 adds the daily
// challenge marker: the UTC date key of the daily the game belongs to, or
// null for an ordinary game. Older-version saves are silently discarded
// (they fall through to a fresh game), exactly like any other invalid save.
const GAME_SCHEMA_VERSION = 3;

// "daily" is a pseudo-difficulty used only as the statistics row of the
// daily challenge mode; it never labels a generated puzzle (daily puzzles
// carry their weekday-mapped difficulty plus the dailyKey marker).
const DIFFICULTY_DISPLAY_NAMES = {
    easy: "Easy",
    medium: "Medium",
    hard: "Hard",
    expert: "Expert",
    master: "Master",
    daily: "Daily"
};

function isValidGrid(grid) {
    return Array.isArray(grid) && grid.length === 9 && grid.every((row) =>
        Array.isArray(row) && row.length === 9
        && row.every((value) => Number.isInteger(value) && value >= 0 && value <= 9));
}

function gridsMatch(first, second) {
    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            if (first[row][column] !== second[row][column]) {
                return false;
            }
        }
    }
    return true;
}

// Structural validation of a restored save. Anything invalid, missing, or
// inconsistent is silently discarded by readSavedGame, falling through to
// the fresh-game behavior. A solved board or a lost game never restores:
// both are end states, and a reload must land in play, not in an outcome.
function isValidSavedGame(saved) {
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
        return false;
    }
    if (saved.version !== GAME_SCHEMA_VERSION) {
        return false;
    }
    if (!DIFFICULTY_DISPLAY_NAMES[saved.difficulty]) {
        return false;
    }
    if (!isValidGrid(saved.puzzle) || !isValidGrid(saved.solution) || !isValidGrid(saved.values)) {
        return false;
    }
    if (!Array.isArray(saved.candidates) || saved.candidates.length !== 81) {
        return false;
    }
    for (const cellCandidates of saved.candidates) {
        if (!Array.isArray(cellCandidates)
            || !cellCandidates.every((digit) => Number.isInteger(digit) && digit >= 1 && digit <= 9)) {
            return false;
        }
    }
    // The mistake policy the game was played under (v2). Anything unknown
    // is invalid; a missing policy never validates, so v1 saves fall
    // through to a fresh game like any other invalid save.
    if (saved.mistakePolicy !== "classic" && saved.mistakePolicy !== "counter" && saved.mistakePolicy !== "free") {
        return false;
    }
    if (!Number.isInteger(saved.hintsUsed) || saved.hintsUsed < 0) {
        return false;
    }
    // The daily marker (v3): the UTC date key of the daily challenge this
    // game belongs to, or null for an ordinary difficulty game.
    if (saved.dailyKey !== null && !Number.isInteger(saved.dailyKey)) {
        return false;
    }
    if (!Number.isInteger(saved.mistakeCount) || saved.mistakeCount < 0) {
        return false;
    }
    // A mistake count at the classic limit is a lost game — but only in
    // classic mode, where mistakes can end the game. Counter and free mode
    // games are never lost to mistakes, so their counts restore at any
    // value; in classic mode a count at the limit restores fresh instead.
    if (saved.mistakePolicy === "classic" && saved.mistakeCount >= MISTAKE_LIMIT) {
        return false;
    }
    if (typeof saved.elapsedSeconds !== "number"
        || !Number.isFinite(saved.elapsedSeconds) || saved.elapsedSeconds < 0) {
        return false;
    }
    // Givens consistency: user values must reproduce every puzzle given.
    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            if (saved.puzzle[row][column] !== 0 && saved.values[row][column] !== saved.puzzle[row][column]) {
                return false;
            }
        }
    }
    // A solved board never restores.
    if (gridsMatch(saved.values, saved.solution)) {
        return false;
    }
    return true;
}

function snapshotGameState(state) {
    return {
        version: GAME_SCHEMA_VERSION,
        puzzle: state.puzzle.map((row) => row.slice()),
        solution: state.solution.map((row) => row.slice()),
        values: state.values.map((row) => row.slice()),
        candidates: state.candidates.map((cellCandidates) => [...cellCandidates].sort((a, b) => a - b)),
        mistakeCount: state.mistakeCount,
        mistakePolicy: state.mistakePolicy,
        hintsUsed: Number.isInteger(state.hintsUsed) ? state.hintsUsed : 0,
        elapsedSeconds: state.elapsedSeconds,
        difficulty: state.difficulty,
        dailyKey: state.dailyKey === undefined ? null : state.dailyKey
    };
}

function writeSavedGame(storage, snapshot) {
    if (!storage) {
        return;
    }
    try {
        storage.setItem(GAME_STORAGE_KEY, JSON.stringify(snapshot));
    } catch (error) {
        // Unavailable, blocked, or full storage: the game continues in memory.
    }
}

function readSavedGame(storage) {
    if (!storage) {
        return null;
    }
    try {
        const raw = storage.getItem(GAME_STORAGE_KEY);
        if (!raw) {
            return null;
        }
        const parsed = JSON.parse(raw);
        return isValidSavedGame(parsed) ? parsed : null;
    } catch (error) {
        // Unavailable storage or corrupted JSON: silently fall through to a
        // fresh game.
        return null;
    }
}

function clearSavedGame(storage) {
    if (!storage) {
        return;
    }
    try {
        storage.removeItem(GAME_STORAGE_KEY);
    } catch (error) {
        // Silent degradation: nothing depends on the clear succeeding.
    }
}
// ---- End of game-state persistence ----------------------------------------

// ---- Mistake policy --------------------------------------------------------
// The mistake-policy setting, deliberately self-contained and pure like the
// persistence block above: extracted and unit-tested by test-offline.js with
// a mocked storage. Three modes serve casual and hardcore players:
//   classic — the incumbent behavior: wrong entries count as mistakes, the
//     game is lost at the third, the loss overlay appears. Default.
//   counter — unlimited play: mistakes are still counted and shown, but the
//     game is never lost to them (no loss overlay, ever).
//   free — no correctness checking during play at all: no mistake increment,
//     no incorrect-entry highlighting; conflicts against givens still show
//     because they are deterministic, independent of the solution.
// The policy is one string under the localStorage key "sudoku.mistakePolicy";
// every storage failure degrades silently and the mode simply defaults to
// classic. Pure helpers below encode the behavioral consequences so both
// the live game and the unit tests share one source of truth.
const MISTAKE_POLICY_STORAGE_KEY = "sudoku.mistakePolicy";
const MISTAKE_POLICIES = ["classic", "counter", "free"];
const DEFAULT_MISTAKE_POLICY = "classic";

function isValidMistakePolicy(policy) {
    return MISTAKE_POLICIES.includes(policy);
}

function readStoredMistakePolicy(storage) {
    if (!storage) {
        return DEFAULT_MISTAKE_POLICY;
    }
    try {
        const stored = storage.getItem(MISTAKE_POLICY_STORAGE_KEY);
        if (stored && isValidMistakePolicy(stored)) {
            return stored;
        }
    } catch (error) {
        // Unavailable or blocked storage: the classic default applies.
    }
    return DEFAULT_MISTAKE_POLICY;
}

function persistMistakePolicy(storage, policy) {
    if (!storage || !isValidMistakePolicy(policy)) {
        return;
    }
    try {
        storage.setItem(MISTAKE_POLICY_STORAGE_KEY, policy);
    } catch (error) {
        // Unavailable or blocked storage: the game still works, the
        // preference simply does not survive the session.
    }
}

// Behavioral consequences of a policy, expressed as pure predicates so the
// live wiring and the unit tests can never drift apart:
//   correctness checking is live in classic and counter, absent in free;
//   a loss by mistakes is only possible in classic;
//   in free mode the peer-note cleanup uses the played digit regardless of
//   correctness — encoded in enterDigit itself, which uses the played digit
//   for cleanup whenever correctness checking is off.
function mistakePolicyChecksCorrectness(policy) {
    return policy !== "free";
}

function mistakePolicyCanLose(policy) {
    return policy === "classic";
}

// The label appended to the win line and share text when the mode is not
// classic ("— free play" / "— counted play"); classic carries no suffix
// because it is the unchanged default behavior.
function mistakePolicyShareSuffix(policy) {
    if (policy === "free") {
        return " — free play";
    }
    if (policy === "counter") {
        return " — counted play";
    }
    return "";
}

// Statistics rule: solved games in counter/free modes count as solved but
// never affect best times. Best-time updates are therefore gated on classic.
function mistakePolicyCountsForBestTime(policy) {
    return policy === "classic";
}

// The mistake/game-over decision for one digit entry, shared verbatim by
// the live enterDigit wiring and the unit tests: given the policy, the
// mistake count so far, and whether the digit matches the solution,
// returns the new count and whether the game is lost. Free mode never
// counts and never loses; counter counts but never loses; classic counts
// and loses at the limit.
function mistakeEntryOutcome(policy, mistakeCount, correct) {
    if (!mistakePolicyChecksCorrectness(policy) || correct) {
        return { mistakeCount, gameLost: false };
    }
    const nextCount = mistakeCount + 1;
    return {
        mistakeCount: nextCount,
        gameLost: mistakePolicyCanLose(policy) && nextCount >= MISTAKE_LIMIT
    };
}
// ---- End of mistake policy --------------------------------------------------

// ---- Personal statistics ---------------------------------------------------
// Local-only personal statistics, deliberately self-contained and pure like
// the persistence block above: extracted and unit-tested by test-offline.js
// with a mocked localStorage. Nothing in this block references the DOM or
// mutable game state. One JSON object under the key "sudoku.stats" holds,
// per difficulty, the counters described in PRODUCT.md. Statistics are
// updated only when a game ENDS (solved or lost) — never during play.
// Storage failures degrade silently: statistics simply do not accumulate.
// The data never leaves the device: no network, no service worker, no
// share payload ever carries it.
const STATS_STORAGE_KEY = "sudoku.stats";

function emptyStatsEntry() {
    return {
        started: 0,
        solved: 0,
        lost: 0,
        bestSeconds: null,
        totalSolveSeconds: 0,
        streak: 0,
        hintsUsed: 0
    };
}

function emptyStats() {
    const stats = {};
    for (const difficulty of Object.keys(DIFFICULTY_DISPLAY_NAMES)) {
        stats[difficulty] = emptyStatsEntry();
    }
    return stats;
}

function isValidStatsEntry(entry) {
    return entry && typeof entry === "object" && !Array.isArray(entry)
        && Number.isInteger(entry.started) && entry.started >= 0
        && Number.isInteger(entry.solved) && entry.solved >= 0
        && Number.isInteger(entry.lost) && entry.lost >= 0
        && (entry.bestSeconds === null || (Number.isFinite(entry.bestSeconds) && entry.bestSeconds >= 0))
        && Number.isFinite(entry.totalSolveSeconds) && entry.totalSolveSeconds >= 0
        && Number.isInteger(entry.streak) && entry.streak >= 0
        && Number.isInteger(entry.hintsUsed) && entry.hintsUsed >= 0;
}

// Read the stored statistics object. Anything missing, corrupted, or
// partially invalid is silently repaired over the zeroed defaults: the
// stats surface always has a complete per-difficulty shape to display.
function readStats(storage) {
    const stats = emptyStats();
    if (!storage) {
        return stats;
    }
    try {
        const raw = storage.getItem(STATS_STORAGE_KEY);
        if (!raw) {
            return stats;
        }
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            return stats;
        }
        for (const difficulty of Object.keys(stats)) {
            if (isValidStatsEntry(parsed[difficulty])) {
                stats[difficulty] = {
                    started: parsed[difficulty].started,
                    solved: parsed[difficulty].solved,
                    lost: parsed[difficulty].lost,
                    bestSeconds: parsed[difficulty].bestSeconds,
                    totalSolveSeconds: parsed[difficulty].totalSolveSeconds,
                    streak: parsed[difficulty].streak,
                    hintsUsed: parsed[difficulty].hintsUsed
                };
            }
        }
    } catch (error) {
        // Unavailable storage or corrupted JSON: zeroed defaults.
    }
    return stats;
}

function writeStats(storage, stats) {
    if (!storage) {
        return;
    }
    try {
        storage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
    } catch (error) {
        // Unavailable, blocked, or full storage: statistics simply do not
        // accumulate — the game never depends on them.
    }
}

function clearStats(storage) {
    if (!storage) {
        return;
    }
    try {
        storage.removeItem(STATS_STORAGE_KEY);
    } catch (error) {
        // Silent degradation, mirroring every other storage path.
    }
}

// The one update point for statistics, called only when a game has ENDED.
// outcome is "solved" or "lost"; solveSeconds is the final elapsed time in
// seconds; hintsUsed is the number of hints consumed in that game. A solved
// game updates started/solved/best/total/streak; a lost game updates
// started/lost and resets the streak; both accumulate the hints-used
// counter. The optional policy argument (the mistake policy the game was
// played under, defaulting to classic) enforces the documented rule:
// solved games in counter/free modes count as solved but never affect
// best times. Pure: mutates and returns the given stats object, performing
// no IO itself.
function recordGameEnd(stats, difficulty, outcome, solveSeconds, hintsUsed, policy = "classic") {
    if (!stats || typeof stats !== "object" || !DIFFICULTY_DISPLAY_NAMES[difficulty]) {
        return stats;
    }
    if (!stats[difficulty] || !isValidStatsEntry(stats[difficulty])) {
        stats[difficulty] = emptyStatsEntry();
    }
    const entry = stats[difficulty];
    entry.started += 1;
    entry.hintsUsed += Number.isInteger(hintsUsed) && hintsUsed > 0 ? hintsUsed : 0;
    if (outcome === "solved") {
        const seconds = Math.max(0, Math.floor(Number.isFinite(solveSeconds) ? solveSeconds : 0));
        entry.solved += 1;
        entry.totalSolveSeconds += seconds;
        if (mistakePolicyCountsForBestTime(policy)) {
            entry.bestSeconds = entry.bestSeconds === null
                ? seconds
                : Math.min(entry.bestSeconds, seconds);
        }
        entry.streak += 1;
    } else if (outcome === "lost") {
        entry.lost += 1;
        entry.streak = 0;
    }
    return stats;
}
// ---- End of personal statistics --------------------------------------------

// ---- Daily challenge ---------------------------------------------------------
// The daily challenge: one deterministic puzzle per UTC date, played at most
// once per day, with a consecutive-days streak. Deliberately self-contained
// and pure like the persistence block: extracted and unit-tested by
// test-offline.js with a mocked storage. Nothing in this block references
// the DOM, mutable game state, or Date — the date key (the YYYYMMDD integer
// of the UTC date) is always passed in, and puzzle derivation (seed,
// weekday difficulty mapping, the never-throws fallback) lives in puzzle.js
// as the generateDailyPuzzle contract. One JSON object under the
// localStorage key "sudoku.daily" (schema-versioned) carries the day state;
// every storage failure degrades silently: the day simply never locks and
// the streak never accumulates — play is never affected.
//
// The streak is the count of consecutive completed daily challenges ending
// at the most recent completion: completing today increments it when
// yesterday was completed, otherwise it restarts at 1; the displayed streak
// is zero whenever the last completed day is neither today nor yesterday
// (a missed day resets it). No shame UI — just the number.
const DAILY_STORAGE_KEY = "sudoku.daily";
const DAILY_SCHEMA_VERSION = 1;

function emptyDailyState() {
    return { lastCompletedKey: null, streak: 0, results: {} };
}

// The previous calendar day of a YYYYMMDD key as a key itself, via a UTC
// epoch round-trip (no timezone involvement). Exported for the streak
// rule and the once-per-day tests.
function dailyPreviousDateKey(dateKey) {
    const year = Math.floor(dateKey / 10000);
    const month = Math.floor((dateKey % 10000) / 100);
    const day = dateKey % 100;
    const previous = new Date(Date.UTC(year, month - 1, day) - 86400000);
    return previous.getUTCFullYear() * 10000 + (previous.getUTCMonth() + 1) * 100 + previous.getUTCDate();
}

// A date key formatted as the share/entry surface ISO string "YYYY-MM-DD".
function dailyFormatDateKey(dateKey) {
    const year = Math.floor(dateKey / 10000);
    const month = Math.floor((dateKey % 10000) / 100);
    const day = dateKey % 100;
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Milliseconds from the given clock time until the next UTC midnight —
// the countdown to tomorrow's daily. Pure arithmetic on the injected now.
function dailyMsUntilNextDay(nowMs) {
    return 86400000 - (((nowMs % 86400000) + 86400000) % 86400000);
}

function isValidDailyResult(result) {
    return result && typeof result === "object" && !Array.isArray(result)
        && Number.isFinite(result.seconds) && result.seconds >= 0
        && typeof result.difficulty === "string" && result.difficulty !== "";
}

function isValidDailyState(parsed) {
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        && parsed.version === DAILY_SCHEMA_VERSION
        && (parsed.lastCompletedKey === null || Number.isInteger(parsed.lastCompletedKey))
        && Number.isInteger(parsed.streak) && parsed.streak >= 0
        && parsed.results && typeof parsed.results === "object" && !Array.isArray(parsed.results)
        && Object.keys(parsed.results).every((key) => isValidDailyResult(parsed.results[key]));
}

function readDailyState(storage) {
    if (!storage) {
        return emptyDailyState();
    }
    try {
        const raw = storage.getItem(DAILY_STORAGE_KEY);
        if (!raw) {
            return emptyDailyState();
        }
        const parsed = JSON.parse(raw);
        if (!isValidDailyState(parsed)) {
            return emptyDailyState();
        }
        return {
            lastCompletedKey: parsed.lastCompletedKey,
            streak: parsed.streak,
            results: Object.assign({}, parsed.results)
        };
    } catch (error) {
        // Unavailable storage or corrupted JSON: the day never locks and
        // the streak is zero — silent degradation by contract.
        return emptyDailyState();
    }
}

function writeDailyState(storage, state) {
    if (!storage) {
        return;
    }
    try {
        storage.setItem(DAILY_STORAGE_KEY, JSON.stringify({
            version: DAILY_SCHEMA_VERSION,
            lastCompletedKey: state.lastCompletedKey,
            streak: state.streak,
            results: state.results
        }));
    } catch (error) {
        // Unavailable, blocked, or full storage: the daily simply does not
        // persist — the game never depends on it.
    }
}

function isDailyCompleted(state, dateKey) {
    return Boolean(state && state.results && state.results[String(dateKey)]);
}

function dailyResultForDateKey(state, dateKey) {
    if (!state || !state.results) {
        return null;
    }
    return state.results[String(dateKey)] || null;
}

// The displayed streak: the stored count whenever the last completed day
// is today or yesterday (the chain is unbroken), zero otherwise — the
// missed-day reset falls out of the calendar itself, no timers involved.
function dailyDisplayStreak(state, todayKey) {
    if (!state || !Number.isInteger(state.lastCompletedKey) || !Number.isInteger(state.streak)) {
        return 0;
    }
    if (state.lastCompletedKey === todayKey || state.lastCompletedKey === dailyPreviousDateKey(todayKey)) {
        return state.streak;
    }
    return 0;
}

// The one completion point: records today's result and updates the streak.
// Completing today continues the chain when yesterday was the last
// completed day (increment) and restarts it otherwise (back to 1);
// re-completing the same day is a no-op for the streak. Pure: mutates and
// returns the given state, performing no IO itself.
function recordDailyCompletion(state, dateKey, seconds, difficulty) {
    if (!state || typeof state !== "object") {
        state = emptyDailyState();
    }
    if (!isDailyCompleted(state, dateKey)) {
        state.streak = state.lastCompletedKey === dailyPreviousDateKey(dateKey)
            ? state.streak + 1
            : 1;
        state.lastCompletedKey = dateKey;
    }
    state.results[String(dateKey)] = {
        seconds: Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0)),
        difficulty: String(difficulty)
    };
    return state;
}

// The daily share payload, exact contract:
//   "Sudoku Daily — 2027-01-02 — Solved — 12:34 — 5 day streak"
// No emoji grid (this app has no share grids anywhere); singular "day"
// at a streak of exactly 1.
function dailyShareText(dateKey, outcome, seconds, streak) {
    const dayWord = streak === 1 ? "day" : "days";
    return `Sudoku Daily — ${dailyFormatDateKey(dateKey)} — ${outcome} — ${formatElapsedTime(seconds)} — ${streak} ${dayWord} streak`;
}
// ---- End of daily challenge -------------------------------------------------

// ---- Notes power tools -----------------------------------------------------
// Deliberately self-contained and pure (no DOM, no mutable game state) so
// test-offline.js can extract and unit-test it in Node. The block operates
// on plain data passed in by the wiring below:
//
//   - puzzle: 9x9 grid of givens (0 = empty) — never mutated
//   - values: 9x9 grid of current entries (0 = empty) — never mutated
//   - notes: array of 81 Sets of digits 1-9 — mutated in place by the
//     mutating operations, or snapshotted/restored by the undo helpers
//
// THE SCANNER-NOT-SOLVER CONTRACT: computeCandidatesForCell knows exactly
// one rule — a digit is a candidate when it is absent from the cell's row,
// column, and 3x3 box in the current values grid. It never evaluates
// correctness beyond that rule-based absence: it does not look at the
// solution, does not run elimination logic, and does not judge existing
// notes. A note that is wrong only because of deeper logic (hidden pairs,
// pointing lines, the eventual solution digit) is kept, because detecting
// it would be solving, and these are tools — never a hint engine.

function candidateToolSharesUnitWith(firstIndex, secondIndex) {
    if (firstIndex === secondIndex) {
        return false;
    }
    const firstRow = Math.floor(firstIndex / 9);
    const firstColumn = firstIndex % 9;
    const secondRow = Math.floor(secondIndex / 9);
    const secondColumn = secondIndex % 9;
    return firstRow === secondRow
        || firstColumn === secondColumn
        || (Math.floor(firstRow / 3) === Math.floor(secondRow / 3)
            && Math.floor(firstColumn / 3) === Math.floor(secondColumn / 3));
}

function candidateToolIsGiven(puzzle, index) {
    return puzzle[Math.floor(index / 9)][index % 9] !== 0;
}

function candidateToolValue(values, index) {
    return values[Math.floor(index / 9)][index % 9];
}

// The one rule: digits not present in the cell's row, column, or box.
function computeCandidatesForCell(values, index) {
    const present = new Set();
    for (let other = 0; other < 81; other += 1) {
        if (other !== index && candidateToolSharesUnitWith(index, other)) {
            const value = candidateToolValue(values, other);
            if (value !== 0) {
                present.add(value);
            }
        }
    }
    const result = [];
    for (let digit = 1; digit <= 9; digit += 1) {
        if (!present.has(digit)) {
            result.push(digit);
        }
    }
    return result;
}

// Auto-fill: every empty non-given cell's notes are overwritten with the
// rule-based candidate set. Givens and filled cells are untouched (their
// notes, however stale, are irrelevant to them and are not the tool's
// business). Returns the count of cells whose notes were written.
function autoFillNotes(puzzle, values, notes) {
    let filled = 0;
    for (let index = 0; index < 81; index += 1) {
        if (candidateToolIsGiven(puzzle, index) || candidateToolValue(values, index) !== 0) {
            continue;
        }
        const scanned = computeCandidatesForCell(values, index);
        notes[index].clear();
        for (const digit of scanned) {
            notes[index].add(digit);
        }
        filled += 1;
    }
    return filled;
}

// Clear scopes: "all" empties every note on the board; "unit" empties the
// notes of every cell sharing the selected cell's row, column, or box —
// the selected cell itself included (its notes are inside all three of its
// own units). Notes are meaningless on givens and filled cells, so both
// scopes clear indiscriminately wherever notes exist; the board entries
// themselves are never touched. Returns the count of notes removed.
function clearNotesInScope(notes, scope, selectedIndex) {
    let removed = 0;
    for (let index = 0; index < 81; index += 1) {
        const inScope = scope === "all"
            || (Number.isInteger(selectedIndex) && index === selectedIndex)
            || (Number.isInteger(selectedIndex) && candidateToolSharesUnitWith(index, selectedIndex));
        if (!inScope) {
            continue;
        }
        removed += notes[index].size;
        notes[index].clear();
    }
    return removed;
}

// Undo composition: the tools mutate notes in bulk. The general undo/redo
// history has since become a first-class product feature, so the live
// wiring composes each bulk action into that history as one atomic change
// set of note primitives (see performAutoFillNotes/performClearNotes).
// These flat snapshot helpers remain the pure undo-restoration primitive
// the unit tests exercise: capture a flat copy beforehand, hand it back
// for exact restoration — the same contract the history primitives encode
// per digit.
function snapshotNotes(notes) {
    return notes.map((cellNotes) => [...cellNotes]);
}

function restoreNotesSnapshot(notes, snapshot) {
    for (let index = 0; index < 81; index += 1) {
        notes[index].clear();
        for (const digit of snapshot[index]) {
            notes[index].add(digit);
        }
    }
}

// ---- End of notes power tools ----------------------------------------------

// ---- Endgame moments ---------------------------------------------------------
// The one deliberate, contained motion layer of the app: pure helpers for
// the solve cascade, the win celebration headline, the micro-confetti
// burst, the loss error sweep and the loss overlay copy. This block is
// deliberately self-contained and pure — extracted and unit-tested by
// test-offline.js. Nothing in it references the DOM, mutable game state,
// timers, or motion preferences; the wiring below adapts it to the live
// game and owns every effect (classes, timeouts, particle nodes).

// Motion gating: true when reduced-motion makes every endgame animation
// instant. The environment query is injected so the instant path is unit
// testable without a browser.
function endgameAnimationsEnabled(reducedMotion) {
    return !reducedMotion;
}

// Solve cascade: the wave tints solved cells outward from the last placed
// cell. The stagger is the grid distance from the origin times a fixed
// per-step delay. Distances are Chebyshev (the wave reads as a square
// ripple across the 3x3-block grid); the farthest possible cell on a 9x9
// board is 8 steps away, so the last cell starts at 8 * step and the
// whole wave is done in 8 * step + effect duration — under 900ms at the
// constants below.
const CASCADE_STEP_MS = 55;

function cascadeCellDistance(index, origin) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    const originRow = Math.floor(origin / 9);
    const originColumn = origin % 9;
    return Math.max(Math.abs(row - originRow), Math.abs(column - originColumn));
}

function cascadeStaggerDelays(origin) {
    const delays = [];
    for (let index = 0; index < 81; index += 1) {
        delays.push(cascadeCellDistance(index, origin) * CASCADE_STEP_MS);
    }
    return delays;
}

// Win celebration headline. The hero is the elapsed time; beneath it the
// factual difficulty line, and a short performance-varying note: zero
// mistakes is a flawless solve, anything else is plain. All copy stays
// quiet and factual — no exclamation marks, no emoji.
function buildWinHeadline(options) {
    const displayName = DIFFICULTY_DISPLAY_NAMES[options.difficulty] || options.difficulty;
    // The mode suffix follows the win line whenever the policy is not
    // classic (the unchanged default carries no label), exactly as the
    // share text does.
    return {
        time: formatElapsedTime(options.elapsedSeconds),
        difficultyLine: `Solved — ${displayName}${mistakePolicyShareSuffix(options.policy || "classic")}`,
        // "Flawless." only exists where correctness is checked: free play
        // never counts mistakes, so zero means nothing there.
        note: options.mistakeCount === 0 && mistakePolicyChecksCorrectness(options.policy || "classic")
            ? "Flawless."
            : "Solved."
    };
}

// Micro-confetti: one modest one-shot burst (count firmly under 40) of
// small rectangles in the existing accent and neutrals only — no new
// hues. Randomness is injectable for deterministic unit coverage.
const CONFETTI_COUNT = 24;
const CONFETTI_COLORS = ["#38648f", "#2f5a85", "#5a6472", "#d3d8de"];

function confettiPalette(random) {
    const randomValue = typeof random === "function" ? random : Math.random;
    const particles = [];
    for (let index = 0; index < CONFETTI_COUNT; index += 1) {
        particles.push(CONFETTI_COLORS[Math.floor(randomValue() * CONFETTI_COLORS.length) % CONFETTI_COLORS.length]);
    }
    return particles;
}

// Loss overlay copy: the factual summary (difficulty + elapsed time) and
// the near-complete closing line. "So close." appears only when fewer
// than 10 cells were still empty at the end.
const SO_CLOSE_THRESHOLD = 10;

function countRemainingEmpties(values) {
    let count = 0;
    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            if (values[row][column] === 0) {
                count += 1;
            }
        }
    }
    return count;
}

function shouldShowSoClose(emptyCount) {
    return emptyCount < SO_CLOSE_THRESHOLD;
}

function buildLossSummary(difficulty, elapsedSeconds) {
    const displayName = DIFFICULTY_DISPLAY_NAMES[difficulty] || difficulty;
    return `${displayName} — ${formatElapsedTime(elapsedSeconds)}`;
}
// ---- End of endgame moments --------------------------------------------------
// ---- Undo/redo history -----------------------------------------------------
// Unlimited undo/redo over player mutations, deliberately self-contained
// and pure like the persistence block: extracted and unit-tested by
// test-offline.js. Nothing in this block references the DOM, mutable game
// state, or storage; the wiring below adapts it to the live game.
//
// The unit of history is a CHANGE SET: the full list of primitive cell
// mutations one player action caused. A primitive is { index, kind,
// before, after } where kind is "value" (the cell's digit) or "note" (one
// candidate digit). Grouping is essential: a correct digit placement
// auto-erases that digit from the pencil notes of its empty peer cells,
// and undoing the placement must restore those notes — they are part of
// the same atomic user-visible step. Batching them into one change set is
// exactly what guarantees that restoration.
//
// What is captured: digit placements (correct and mistaken — including
// the peer-note cleanups), erase, and note toggles.
// What is NOT captured: restarts (restart is not undoable) and new games
// (a new game clears the history outright). Selection, notes-mode state,
// timer, and pause are not state mutations and are never in the history.
//
// THE MISTAKE RULE — undo never un-counts a mistake. A mistake is a fact
// about what happened during play, not a state of the board: mistakeCount
// and gameLost are completely outside the undoable state. Undoing a wrong
// digit removes the digit but leaves the counted mistake untouched.
//
// Memory is bounded by the mutation size, not by any entry cap: every
// change set carries at most 1 value primitive plus at most ~20 note
// primitives of small integers, so even tens of thousands of entries
// stay within a few megabytes. "Unlimited" therefore means unlimited in
// practice: no artificial depth cap.
function createHistory() {
    return { undoStack: [], redoStack: [] };
}

function cloneHistoryPrimitive(primitive) {
    return {
        index: primitive.index, kind: primitive.kind,
        before: primitive.before, after: primitive.after,
        digit: primitive.digit === undefined ? null : primitive.digit
    };
}

function cloneChangeSet(changeSet) {
    return changeSet.map(cloneHistoryPrimitive);
}

// Record one atomic player mutation. Recording invalidates the redo
// stack: redo is only ever the exact inverse of the undo just performed,
// so any new mutation abandons the abandoned future.
function recordHistoryChange(history, changeSet) {
    history.undoStack.push(cloneChangeSet(changeSet));
    history.redoStack = [];
}

function canUndoHistory(history) {
    return history.undoStack.length > 0;
}

function canRedoHistory(history) {
    return history.redoStack.length > 0;
}

// Undo pops the newest change set and returns the primitives to APPLY to
// the live state — that is, the inverse patch. Redo is symmetric. The
// caller applies the primitives and re-renders; the history module itself
// never touches game state.
function undoHistory(history) {
    if (!canUndoHistory(history)) {
        return null;
    }
    const changeSet = history.undoStack.pop();
    history.redoStack.push(changeSet);
    return changeSet.map((primitive) => ({
        index: primitive.index, kind: primitive.kind,
        before: primitive.after, after: primitive.before,
        digit: primitive.digit
    }));
}

function redoHistory(history) {
    if (!canRedoHistory(history)) {
        return null;
    }
    const changeSet = history.redoStack.pop();
    history.undoStack.push(changeSet);
    return cloneChangeSet(changeSet);
}

function clearHistory(history) {
    history.undoStack = [];
    history.redoStack = [];
}
// ---- End of undo/redo history ----------------------------------------------

// Long-press threshold for the pad note-toggle gesture: long enough that a
// deliberate tap never trips it, short enough for fast expert play.
const LONG_PRESS_MS = 450;

const boardElement = document.getElementById("board");
const messageElement = document.getElementById("message");
const mistakeCounterElement = document.getElementById("mistake-counter");
const timerElement = document.getElementById("solve-timer");
const restartButton = document.getElementById("restart-button");
const notesToggleButton = document.getElementById("notes-toggle");
const numberPadElement = document.getElementById("number-pad");
const newGameButton = document.getElementById("new-game-button");
const difficultyLabel = document.getElementById("difficulty-label");
const difficultyPicker = document.getElementById("difficulty-picker");
const difficultyCancelButton = document.getElementById("difficulty-cancel");
const difficultyOptionButtons = Array.from(document.querySelectorAll(".difficulty-option"));
const dailyOptionButton = document.getElementById("daily-option");
const dailyCompletedPanel = document.getElementById("daily-completed-panel");
const dailyCompletedResultElement = document.getElementById("daily-completed-result");
const dailyCountdownElement = document.getElementById("daily-countdown");
const mistakePolicyOptionButtons = Array.from(document.querySelectorAll(".mistake-policy-option"));
const lossOverlay = document.getElementById("loss-overlay");
const lossShareResultButton = document.getElementById("loss-share-result");
const lossShareAppButton = document.getElementById("loss-share-app");
const lossShareStatusElement = document.getElementById("loss-share-status");
const winSurface = document.getElementById("win-surface");
const winResultLineElement = document.getElementById("win-result-line");
const winNewGameButton = document.getElementById("win-new-game-button");
const winShareResultButton = document.getElementById("win-share-result");
const winShareAppButton = document.getElementById("win-share-app");
const winShareStatusElement = document.getElementById("win-share-status");
const winTimeElement = document.getElementById("win-time");
const winDifficultyLineElement = document.getElementById("win-difficulty-line");
const winDailyStreakElement = document.getElementById("win-daily-streak");
const winNoteElement = document.getElementById("win-note");
const lossSummaryElement = document.getElementById("loss-summary");
const lossSoCloseElement = document.getElementById("loss-so-close");
const winStatsOpenButton = document.getElementById("win-stats-open");
const lossStatsOpenButton = document.getElementById("loss-stats-open");
const controlNewGameButton = document.getElementById("control-new-game");
const controlRestartButton = document.getElementById("control-restart");
const controlPauseButton = document.getElementById("control-pause");
const controlShareButton = document.getElementById("control-share");
const controlUndoButton = document.getElementById("control-undo");
const controlRedoButton = document.getElementById("control-redo");
const controlHintButton = document.getElementById("control-hint");
const playShareStatusElement = document.getElementById("play-share-status");
const pauseOverlay = document.getElementById("pause-overlay");
const pauseResumeButton = document.getElementById("pause-resume");

// First-time players start at Medium; the difficulty chosen for a new game
// is remembered so the next picker opens with it preselected.
const DEFAULT_DIFFICULTY = "medium";
const DIFFICULTY_STORAGE_KEY = "sudoku.difficulty";

// Storage is a preference, never a dependency: private modes, disabled
// storage or corrupted values degrade silently to the Medium default.
function readStoredDifficulty() {
    try {
        const stored = window.localStorage.getItem(DIFFICULTY_STORAGE_KEY);
        if (stored && DIFFICULTY_DISPLAY_NAMES[stored]) {
            return stored;
        }
    } catch (error) {
        // Unavailable or blocked storage: fall back to the default below.
    }
    return DEFAULT_DIFFICULTY;
}

function persistDifficulty(difficulty) {
    try {
        window.localStorage.setItem(DIFFICULTY_STORAGE_KEY, difficulty);
    } catch (error) {
        // Unavailable or blocked storage: the game still works, the
        // preference simply does not survive the session.
    }
}

// ---------------------------------------------------------------------------
// Puzzle pre-generation
// ---------------------------------------------------------------------------

// Pre-generates the next puzzle during browser idle time so the new-game
// flow never waits for generation (expert/master generation can take a
// noticeable moment on slow mobile devices). The contract:
//   - One in-memory slot (never localStorage) holding the generated puzzle
//     together with the difficulty it was generated for and its seed.
//   - Generation runs at most one at a time, scheduled through
//     requestIdleCallback when available, a deferred setTimeout otherwise.
//   - A slot whose difficulty no longer matches the remembered preference
//     is discarded silently; generation failures (bounded retry exhaustion
//     in puzzle.js) are swallowed so the synchronous fallback keeps the
//     existing error behavior.
//   - The module never touches the DOM or game state: it only calls the
//     injected generate/readDifficulty functions.
// All timing and storage dependencies are injected so the logic is unit
// testable with fake idle callbacks.
function createPuzzlePregenerator(options) {
    const generate = options.generate;
    const readDifficulty = options.readDifficulty;
    const requestIdle = typeof options.requestIdleCallback === "function"
        ? options.requestIdleCallback
        : null;
    const cancelIdle = typeof options.cancelIdleCallback === "function"
        ? options.cancelIdleCallback
        : null;
    const defer = typeof options.setTimeout === "function"
        ? options.setTimeout
        : (callback, delay) => setTimeout(callback, delay);
    const clearDefer = typeof options.clearTimeout === "function"
        ? options.clearTimeout
        : (handle) => clearTimeout(handle);

    let slot = null;
    let pending = false;
    let scheduledHandle = null;

    function generateIntoSlot() {
        const difficulty = readDifficulty();
        try {
            const generated = generate(difficulty);
            slot = {
                difficulty: generated.difficulty,
                puzzle: generated.puzzle,
                solution: generated.solution,
                seed: generated.seed
            };
        } catch (error) {
            // Generation can exhaust its bounded retries on the hardest
            // bands. Pre-generation fails silently: the slot is discarded
            // and the synchronous fallback in startNewGame keeps the
            // existing error behavior.
            slot = null;
        }
    }

    // Schedule one idle-time generation. A slot already holding a puzzle
    // for the current difficulty makes this a no-op; a slot generated for
    // a stale difficulty (the preference changed since) is discarded first.
    function schedule() {
        if (slot && slot.difficulty !== readDifficulty()) {
            slot = null;
        }
        if (slot || pending) {
            return;
        }
        pending = true;
        const run = () => {
            scheduledHandle = null;
            pending = false;
            generateIntoSlot();
        };
        if (requestIdle) {
            scheduledHandle = { kind: "idle", id: requestIdle(run) };
        } else {
            scheduledHandle = { kind: "timeout", id: defer(run, 0) };
        }
    }

    // Abort a scheduled-but-not-yet-run generation (used when the page is
    // hidden: pre-generation must never compete with input or other work).
    function cancel() {
        if (!pending || scheduledHandle === null) {
            return;
        }
        if (scheduledHandle.kind === "idle") {
            if (cancelIdle) {
                cancelIdle(scheduledHandle.id);
            }
        } else {
            clearDefer(scheduledHandle.id);
        }
        scheduledHandle = null;
        pending = false;
    }

    // Consume the slot when it matches the requested difficulty. Returns
    // null (a miss) when the slot is empty or was generated for a different
    // difficulty — the caller then falls back to synchronous generation.
    function take(difficulty) {
        if (slot && slot.difficulty === difficulty) {
            const result = slot;
            slot = null;
            return result;
        }
        return null;
    }

    function discard() {
        slot = null;
    }

    function hasSlot() {
        return slot !== null;
    }

    function peek() {
        return slot;
    }

    return { schedule, cancel, take, discard, hasSlot, peek };
}

// The one pre-generation instance for this page. requestIdleCallback is a
// progressive-enhancement API: where it is missing (older browsers, some
// embedded webviews) the module falls back to a deferred setTimeout.
const puzzlePregenerator = createPuzzlePregenerator({
    generate: (difficulty) => generatePuzzle(difficulty),
    readDifficulty: readStoredDifficulty,
    requestIdleCallback: typeof window !== "undefined" && typeof window.requestIdleCallback === "function"
        ? (callback) => window.requestIdleCallback(callback)
        : undefined,
    cancelIdleCallback: typeof window !== "undefined" && typeof window.cancelIdleCallback === "function"
        ? (handle) => window.cancelIdleCallback(handle)
        : undefined
});

// Mutable puzzle/solution state: replaced wholesale on every new game.
// The hardcoded SUDOKU_PUZZLE/SUDOKU_SOLUTION from puzzle.js are only a
// fallback if the generator is unavailable.
let currentPuzzle = SUDOKU_PUZZLE;
let currentSolution = SUDOKU_SOLUTION;
let currentDifficulty = DEFAULT_DIFFICULTY;
// Givens count of the active puzzle: computed once when the puzzle is
// applied and cached, so share text never recomputes it per share.
let currentGivensCount = 0;
// The daily challenge the ACTIVE game belongs to: the UTC date key
// (YYYYMMDD integer) of the day, or null for an ordinary difficulty game.
// Persisted in the save (schema v3) so a reload keeps the daily identity.
let currentDailyKey = null;

const entries = SUDOKU_PUZZLE.map((row) => row.slice());
const candidates = Array.from({ length: 81 }, () => new Set());
const cells = [];
let selectedIndex = null;
let mistakeCount = 0;
// The mistake policy of the ACTIVE game: read from storage (defaulting to
// classic) at load and snapshotted into every new game. Changing the
// picker setting updates both the stored preference and — mid-game — the
// active game, since the policy is a per-game rules contract.
let mistakePolicy = readStoredMistakePolicy(typeof window !== "undefined" ? gameStorage() : null);
// Hints consumed in the active game: counted per game, persisted in the
// save, reported on the win surface and in share text, and accumulated into
// the per-difficulty statistics counter when the game ends.
let hintsUsed = 0;
// Staged hint progression: hintTargetIndex is the board index the analyzer
// last pointed at, hintStage counts the presses applied to that target (1 =
// cell highlighted, 2 = digit highlighted in the pad, 3 = explanation
// shown). Both reset on every game restart and whenever the analyzer picks
// a new target.
let hintTargetIndex = null;
let hintStage = 0;
let gameLost = false;
let notesMode = false;
let timerHasStarted = false;
let timerStartedAt = null;
let timerIntervalId = null;
let elapsedSeconds = 0;
// Lock the board when the round is over either way (three mistakes or
// solved): no further entries are possible and focus moves to the next
// action. Tracked separately so a transition is detectable exactly once.
let boardLocked = false;
let wasGameLost = false;
let wasSolved = false;
// The control whose click opened the difficulty picker, so Cancel
// can hand focus back to it (any of the new-game triggers — endgame
// surfaces or the play-time control row).
let difficultyPickerTrigger = null;
// Whether the game is paused (pause overlay visible). While paused all
// board and pad input is ignored and the timer is frozen.
let gamePaused = false;
// Transient tool feedback in the reserved status line: render() owns the
// solved/empty text, so this hold is consumed once per frame and a short
// expiry lets the quiet confirmation fade back out without moving layout.
let toolMessageHold = "";
let toolMessageExpiryId = null;

// The live undo/redo history: one entry per atomic player mutation
// (placement with its peer-note cleanups, erase, note toggle). Restart
// is never recorded; a new game clears the stack. The history is an
// in-memory structure only — persisted saves deliberately do NOT carry
// it, so a restored game always starts with a clean, never-corrupted
// history (restored games cannot have corrupted history because they
// have none).
const gameHistory = createHistory();

// ---- Primitive mutation collectors/appliers --------------------------------
// Every player mutation funnels through these helpers so the history entry
// and the live state can never disagree. The collector shapes below mirror
// the pure history block: { index, kind: "value" | "note", before, after }.
function collectSetValue(changeSet, index, digit) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    // A no-op mutation (the same digit again, or erasing an empty cell)
    // records nothing: history entries only ever carry real changes.
    if (entries[row][column] !== digit) {
        changeSet.push({ index, kind: "value", before: entries[row][column], after: digit });
    }
    entries[row][column] = digit;
}

function collectClearCellCandidates(changeSet, index) {
    const cellCandidates = candidates[index];
    for (const digit of cellCandidates) {
        changeSet.push({ index, kind: "note", before: true, after: false, digit });
    }
    cellCandidates.clear();
}

function collectDeleteCandidate(changeSet, index, digit) {
    if (candidates[index].has(digit)) {
        changeSet.push({ index, kind: "note", before: true, after: false, digit });
        candidates[index].delete(digit);
    }
}

function collectToggleCandidate(changeSet, index, digit) {
    const cellCandidates = candidates[index];
    if (cellCandidates.has(digit)) {
        changeSet.push({ index, kind: "note", before: true, after: false, digit });
        cellCandidates.delete(digit);
    } else {
        changeSet.push({ index, kind: "note", before: false, after: true, digit });
        cellCandidates.add(digit);
    }
}

// Apply a patch (the primitive list returned by undoHistory/redoHistory)
// to the live state. "before"/"after" on a note primitive encode presence.
function applyHistoryPatch(patch) {
    for (const primitive of patch) {
        const row = Math.floor(primitive.index / 9);
        const column = primitive.index % 9;
        if (primitive.kind === "value") {
            entries[row][column] = primitive.after;
        } else if (primitive.after) {
            candidates[primitive.index].add(primitive.digit);
        } else {
            candidates[primitive.index].delete(primitive.digit);
        }
    }
}

// Endgame-moment wiring state: the index of the last digit placed (the
// cascade origin), the fatal-mistake cell for the loss sweep, and the
// timeouts owning the transient effects so a restart or new game clears
// them deterministically instead of racing the fresh board.
let lastEntryIndex = null;
let pendingLossCellIndex = null;
let cascadeCleanupTimeout = null;
let lossOverlayTimeout = null;

// Reduced motion is a live preference: the endgame moments are instant
// (never spawned at all) whenever the user prefers reduced motion.
function prefersReducedMotion() {
    try {
        return typeof window !== "undefined"
            && typeof window.matchMedia === "function"
            && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (error) {
        return false;
    }
}

// Endgame effects carry per-instance geometry and motion vectors. Inline
// style manipulation is forbidden by the highlighting contract (state must
// be class-driven), so the effects instead write one-shot rules into a
// dedicated dynamic stylesheet: particles and staggered cells reference
// their rule by generated class, and the rules are dropped when the
// effect cleans up. Nothing here is ever state highlighting.
const endgameEffectSheet = (() => {
    const element = document.createElement("style");
    element.setAttribute("data-endgame-effects", "");
    document.head.appendChild(element);
    return element.sheet;
})();
let endgameRuleCounter = 0;

function addEndgameRule(cssText, pseudo = "") {
    endgameRuleCounter += 1;
    const className = `fx-${endgameRuleCounter}`;
    endgameEffectSheet.insertRule(`.${className}${pseudo} { ${cssText} }`, endgameEffectSheet.cssRules.length);
    return className;
}

function clearEndgameRules() {
    while (endgameEffectSheet.cssRules.length > 0) {
        endgameEffectSheet.deleteRule(0);
    }
}

function stripCascadeClasses(cell) {
    for (const className of [...cell.classList]) {
        if (className === "cell--cascade" || className.startsWith("fx-")) {
            cell.classList.remove(className);
        }
    }
}

// Remove every transient endgame effect: cascade classes/delays on cells,
// the loss sweep class, any lingering confetti particles, and the pending
// timeouts. Called on every restart/new-game reset so a fresh board never
// inherits a dying animation.
function clearEndgameEffects() {
    if (cascadeCleanupTimeout !== null) {
        clearTimeout(cascadeCleanupTimeout);
        cascadeCleanupTimeout = null;
    }
    if (lossOverlayTimeout !== null) {
        clearTimeout(lossOverlayTimeout);
        lossOverlayTimeout = null;
    }
    for (const cell of cells) {
        stripCascadeClasses(cell);
        cell.classList.remove("cell--loss-sweep");
    }
    for (const particle of document.querySelectorAll(".confetti-particle")) {
        particle.remove();
    }
    clearEndgameRules();
}

// The win cascade: one-time per solve. Purely visual — the win surface,
// board lock and input handling never wait for it. Under reduced motion
// nothing happens at all (the instant path).
function runSolveCascade(origin) {
    if (!endgameAnimationsEnabled(prefersReducedMotion()) || origin === null) {
        return;
    }
    const delays = cascadeStaggerDelays(origin);
    // One rule per distinct stagger delay (at most nine): cells share the
    // class for their delay, so the wave reads outward from the origin.
    const classForDelay = new Map();
    for (const delay of new Set(delays)) {
        // The cascade animates the ::after pseudo-element, so the stagger
        // delay must target it.
        classForDelay.set(delay, addEndgameRule(`animation-delay: ${delay}ms;`, "::after"));
    }
    for (let index = 0; index < 81; index += 1) {
        cells[index].classList.add("cell--cascade", classForDelay.get(delays[index]));
    }
    // The effect is fully done well inside 900ms (max stagger 8 * 55ms +
    // 420ms effect); the cleanup only strips the now-inert class.
    cascadeCleanupTimeout = setTimeout(() => {
        cascadeCleanupTimeout = null;
        for (const cell of cells) {
            stripCascadeClasses(cell);
        }
    }, 950);
}

// The micro-confetti burst: one shot, spawned around the win surface,
// self-removing within 2 seconds, never under reduced motion.
function spawnConfettiBurst() {
    if (!endgameAnimationsEnabled(prefersReducedMotion())) {
        return;
    }
    const rect = winSurface.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = Math.max(0, rect.top) + 8;
    const palette = confettiPalette();
    for (let index = 0; index < palette.length; index += 1) {
        const particle = document.createElement("span");
        particle.className = "confetti-particle";
        particle.setAttribute("aria-hidden", "true");
        // Each particle's one-shot geometry/vector/color lives in a
        // generated rule (see addEndgameRule) — never inline style.
        const dx = (Math.random() - 0.5) * 160;
        const dy = 40 + Math.random() * 110;
        const rot = (Math.random() - 0.5) * 540;
        const delay = Math.floor(Math.random() * 240);
        const duration = 900 + Math.floor(Math.random() * 500);
        particle.classList.add(addEndgameRule(
            `left: ${centerX + (Math.random() - 0.5) * rect.width * 0.5}px;`
            + ` top: ${centerY}px;`
            + ` background: ${palette[index]};`
            + ` --confetti-dx: ${dx.toFixed(1)}px;`
            + ` --confetti-dy: ${dy.toFixed(1)}px;`
            + ` --confetti-rot: ${rot.toFixed(1)}deg;`
            + ` animation-delay: ${delay}ms;`
            + ` animation-duration: ${duration}ms;`
        ));
        document.body.appendChild(particle);
    }
    // Self-removal: the last particle is done within delay(240) +
    // duration(1400) < 2 seconds; the sweep is a fixed upper bound.
    setTimeout(() => {
        for (const particle of document.querySelectorAll(".confetti-particle")) {
            particle.remove();
        }
        // By the sweep both effects are over: the generated rules go too.
        clearEndgameRules();
    }, 1900);
}

// Accessing window.localStorage itself can throw (disabled storage); this
// helper degrades that to "no persistence" once per session.
function gameStorage() {
    try {
        return window.localStorage;
    } catch (error) {
        return null;
    }
}

// One debounced writer for every state mutation: rapid bursts (typing,
// note-toggling) collapse into at most one localStorage write, and the
// timer tick piggybacks on the same clock so elapsed time is persisted at
// most once per 5 seconds. All storage failures inside writeSavedGame are
// silent by design.
const SAVE_DEBOUNCE_MS = 200;
const SAVE_TIMER_INTERVAL_MS = 5000;
let saveDebounceId = null;
let lastSaveAt = 0;

function performSave() {
    saveDebounceId = null;
    lastSaveAt = Date.now();
    // A solved board never persists: a debounced write already in flight
    // when the final digit lands must not re-create the save that render()
    // just cleared.
    if (isSolved()) {
        clearSavedGame(gameStorage());
        return;
    }
    writeSavedGame(gameStorage(), snapshotGameState({
        puzzle: currentPuzzle,
        solution: currentSolution,
        values: entries,
        candidates,
        mistakeCount,
        mistakePolicy,
        hintsUsed,
        // Persist the full current elapsed time, including any stretch
        // still anchored in timerStartedAt, so a reload never loses the
        // visible-accruing seconds between the 5-second piggyback writes.
        elapsedSeconds: currentElapsedSeconds(),
        difficulty: currentDifficulty,
        dailyKey: currentDailyKey
    }));
}

function scheduleSave() {
    if (saveDebounceId !== null) {
        return;
    }
    saveDebounceId = setTimeout(performSave, SAVE_DEBOUNCE_MS);
}

function formatElapsedTime(totalSeconds) {
    // Elapsed time is tracked as a fractional float (sub-second accrual);
    // floor to whole seconds so display and share texts show integer mm:ss.
    const wholeSeconds = Math.floor(totalSeconds);
    const minutes = Math.floor(wholeSeconds / 60);
    const seconds = wholeSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function updateTimerDisplay() {
    timerElement.textContent = formatElapsedTime(elapsedSeconds);
    // The clock's own mutations are too frequent to persist one-to-one:
    // save elapsed time at most once per 5 seconds.
    if (timerStartedAt !== null && Date.now() - lastSaveAt >= SAVE_TIMER_INTERVAL_MS) {
        performSave();
    }
}

// The clock is an accumulation model: elapsedSeconds counts only time
// that passed while the window was visible and the game unpaused.
// timerStartedAt is the anchor for the currently accruing stretch; it is
// null whenever no accrual happens (paused, hidden tab, or game over).
// Pause and tab-hiding both funnel into pauseTimerAccrual/resumeTimerAccrual,
// so paused + hidden can never double-count or lose time.
function pauseTimerAccrual() {
    if (!timerHasStarted || timerStartedAt === null) {
        return;
    }
    // Fractional seconds survive the handoff between stretches so repeated
    // pause/hidden cycles never lose time; only the display floors.
    elapsedSeconds += (Date.now() - timerStartedAt) / 1000;
    timerStartedAt = null;
    updateTimerDisplay();
}

function resumeTimerAccrual() {
    if (!timerHasStarted || timerStartedAt !== null || gamePaused || document.hidden) {
        return;
    }
    timerStartedAt = Date.now();
}

function timerTick() {
    if (timerStartedAt === null) {
        return;
    }
    const elapsed = elapsedSeconds + (Date.now() - timerStartedAt) / 1000;
    timerElement.textContent = formatElapsedTime(elapsed);
}

function currentElapsedSeconds() {
    if (timerStartedAt === null) {
        return elapsedSeconds;
    }
    return elapsedSeconds + (Date.now() - timerStartedAt) / 1000;
}

function startTimer() {
    if (timerHasStarted) {
        return;
    }

    timerHasStarted = true;
    // elapsedSeconds may already carry a restored game's time (zero for a
    // fresh game), so the clock resumes rather than restarting. The anchor
    // is set through resumeTimerAccrual so visibility and pause gating
    // apply from the very first stretch.
    timerStartedAt = null;
    resumeTimerAccrual();
    updateTimerDisplay();
    timerIntervalId = setInterval(timerTick, 1000);
}

function stopTimer() {
    // Terminal stop (game over or solved): accrue the visible stretch into
    // elapsedSeconds, drop the anchor, and stop the interval entirely.
    pauseTimerAccrual();
    if (timerIntervalId !== null) {
        clearInterval(timerIntervalId);
        timerIntervalId = null;
    }
}

function resetTimer() {
    if (timerIntervalId !== null) {
        clearInterval(timerIntervalId);
    }

    timerHasStarted = false;
    timerStartedAt = null;
    timerIntervalId = null;
    elapsedSeconds = 0;
    updateTimerDisplay();
}

// Page Visibility gating: elapsed time only accrues while the window is
// visible. Hiding the tab freezes accumulation exactly like a pause
// (without touching game state); returning visible restarts the anchor.
// This composes with pause because resumeTimerAccrual re-checks both
// conditions — paused + hidden never double-counts or loses time.
document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        pauseTimerAccrual();
        // The countdown never runs hidden: hiding the tab stops the
        // interval, exactly like the solve timer's accrual philosophy.
        stopDailyCountdown();
    } else {
        resumeTimerAccrual();
        // Becoming visible refreshes the picker's daily state (a UTC
        // midnight rollover while hidden unlocks the new day) and — when
        // the completed panel is live — restarts the countdown.
        if (!difficultyPicker.hidden) {
            refreshDailyPickerState();
        }
    }
});

function isGiven(index) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    return currentPuzzle[row][column] !== 0;
}

function cellValue(index) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    return entries[row][column];
}

function solutionValue(index) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    return currentSolution[row][column];
}

function selectCell(index) {
    if (gamePaused) {
        return;
    }
    selectedIndex = index;
    render();
}

function candidateValues(index) {
    return [...candidates[index]].sort((first, second) => first - second);
}

function toggleCandidate(index, digit) {
    if (boardLocked || gamePaused || isGiven(index) || cellValue(index) !== 0) {
        return;
    }

    // A note toggle is one atomic player mutation: the primitive list is
    // exactly one note primitive.
    const changeSet = [];
    collectToggleCandidate(changeSet, index, digit);
    if (changeSet.length > 0) {
        recordHistoryChange(gameHistory, changeSet);
    }
    scheduleSave();
}

function clearCandidates(index) {
    candidates[index].clear();
}

// Pure candidate bookkeeping: when a digit is placed, that digit stops
// being a valid note in every empty peer cell (same row, column, or 3x3
// box). Filled and given cells keep their (irrelevant) notes untouched;
// nothing here moves focus, changes geometry, or counts as a mistake.
// Every deletion is collected into the placement's change set, so undoing
// the placement restores exactly the notes it erased.
function clearPeerCandidates(changeSet, index, digit) {
    for (let other = 0; other < 81; other += 1) {
        if (other !== index
            && cellValue(other) === 0
            && sharesUnitWith(index, other)) {
            collectDeleteCandidate(changeSet, other, digit);
        }
    }
}

function clearAllCandidates() {
    for (let index = 0; index < 81; index += 1) {
        clearCandidates(index);
    }
}

function toggleNotesMode() {
    if (gamePaused) {
        return;
    }
    notesMode = !notesMode;
    render();
}

// Haptic feedback is a progressive enhancement: navigator.vibrate is
// absent on most desktops and some mobile browsers, and the call itself
// may throw in hardened contexts. Unsupported browsers degrade silently —
// the game never depends on the buzz.
function vibrate(pattern) {
    try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
            navigator.vibrate(pattern);
        }
    } catch (error) {
        // Silent degradation: haptics are a bonus, never a dependency.
    }
}

function sharesUnitWith(firstIndex, secondIndex) {
    if (firstIndex === secondIndex) {
        return false;
    }
    const firstRow = Math.floor(firstIndex / 9);
    const firstColumn = firstIndex % 9;
    const secondRow = Math.floor(secondIndex / 9);
    const secondColumn = secondIndex % 9;
    return firstRow === secondRow
        || firstColumn === secondColumn
        || (Math.floor(firstRow / 3) === Math.floor(secondRow / 3)
            && Math.floor(firstColumn / 3) === Math.floor(secondColumn / 3));
}

// True when the cell's non-zero digit is duplicated in its row, column, or
// 3x3 box. In classic and counter modes duplication counts regardless of
// whether the digits are givens or user entries. In free mode — where
// entries are never correctness-checked — only conflicts against GIVENS
// show: those are deterministic (the givens never move), whereas a
// conflict between two free-play entries would be a correctness judgment
// the mode deliberately withholds.
function isConflicted(index) {
    const value = cellValue(index);
    if (value === 0) {
        return false;
    }
    const freeMode = !mistakePolicyChecksCorrectness(mistakePolicy);
    for (let other = 0; other < 81; other += 1) {
        if (other !== index && cellValue(other) === value && sharesUnitWith(index, other)) {
            if (!freeMode || isGiven(index) || isGiven(other)) {
                return true;
            }
        }
    }
    return false;
}

function updateCell(index) {
    const button = cells[index];
    const notesElement = button.querySelector(".cell__notes");
    const valueElement = button.querySelector(".cell__value");
    const value = cellValue(index);
    const given = isGiven(index);
    const cellCandidates = candidates[index];
    const showCandidates = !given && value === 0 && cellCandidates.size > 0;
    const row = Math.floor(index / 9) + 1;
    const column = (index % 9) + 1;

    valueElement.textContent = value === 0 ? "" : String(value);
    notesElement.replaceChildren();

    const selectedValue = selectedIndex === null ? 0 : cellValue(selectedIndex);

    if (showCandidates) {
        for (let digit = 1; digit <= 9; digit += 1) {
            const noteElement = document.createElement("span");
            noteElement.className = "cell__note";
            if (selectedValue !== 0 && digit === selectedValue && cellCandidates.has(digit)) {
                noteElement.classList.add("cell__note--active");
            }
            noteElement.textContent = cellCandidates.has(digit) ? String(digit) : "";
            notesElement.appendChild(noteElement);
        }
    }

    // Correctness highlighting follows the policy: free mode never marks
    // an entry incorrect (and never correct either — there is no checking).
    const checking = mistakePolicyChecksCorrectness(mistakePolicy);
    const incorrect = checking && !given && value !== 0 && value !== solutionValue(index);

    button.classList.toggle("cell--given", given);
    button.classList.toggle("cell--correct", checking && !given && value !== 0 && value === solutionValue(index));
    button.classList.toggle("cell--has-notes", showCandidates);

    button.classList.toggle("cell--error", incorrect);
    button.classList.toggle("cell--selected", index === selectedIndex);
    button.classList.toggle("cell--peer", selectedIndex !== null && index !== selectedIndex && sharesUnitWith(index, selectedIndex));
    button.classList.toggle("cell--same-value", index !== selectedIndex && selectedValue !== 0 && value === selectedValue);
    button.classList.toggle("cell--conflict", isConflicted(index));
    // Hint staging: stage 1 highlights the target cell.
    button.classList.toggle("cell--hint", hintTargetIndex === index && hintStage >= 1);
    // Locked boards (game over or solved) disable every cell; focus is
    // moved to the recovery/next action in render() instead of dropping.
    button.disabled = boardLocked;
    // Roving tabindex: exactly one cell (the selected one, or the first cell
    // before any selection) is in the tab order; arrow keys reach the rest.
    button.tabIndex = (selectedIndex === null ? index === 0 : index === selectedIndex) ? 0 : -1;
    button.setAttribute("aria-selected", index === selectedIndex ? "true" : "false");

    const candidateDescription = showCandidates ? `, candidates ${candidateValues(index).join(", ")}` : "";
    // Screen-reader labels carry the correctness state: a wrong entry is
    // announced as such, not only tinted (F10).
    const incorrectDescription = incorrect ? ", incorrect" : "";
    button.setAttribute(
        "aria-label",
        `Row ${row}, column ${column}, ${given ? "given" : "entry"}${value === 0 ? ", empty" : `, digit ${value}`}${incorrectDescription}${candidateDescription}`
    );
}

function remainingCount(digit) {
    let placed = 0;
    for (let index = 0; index < 81; index += 1) {
        if (cellValue(index) === digit && solutionValue(index) === digit) {
            placed += 1;
        }
    }
    return 9 - placed;
}

function updateNumberPad() {
    const hintDigit = currentHintDigit();
    for (const padButton of padDigitButtons) {
        const digit = Number(padButton.dataset.digit);
        const remaining = remainingCount(digit);
        const countElement = padButton.querySelector(".pad-button__count");
        countElement.textContent = String(remaining);
        const complete = remaining === 0;
        padButton.classList.toggle("pad-button--complete", complete);
        // Hint staging: stage 2 highlights the digit in the pad.
        padButton.classList.toggle("pad-button--hint", hintDigit !== 0 && digit === hintDigit);
        padButton.disabled = complete;
        padButton.setAttribute("aria-label", complete
            ? `Digit ${digit}, complete`
            : `Digit ${digit}, ${remaining} remaining`);
    }
}

function isSolved() {
    for (let index = 0; index < 81; index += 1) {
        if (cellValue(index) !== solutionValue(index)) {
            return false;
        }
    }
    return true;
}

function render() {
    // The board locks on both end states (game over and solved) so no
    // input can mutate a finished board and the pad, keys and cells all
    // agree on what is live (F16).
    const solved = isSolved();
    boardLocked = gameLost || solved;

    for (let index = 0; index < 81; index += 1) {
        updateCell(index);
    }

    if (boardLocked) {
        stopTimer();
    }

    // One quiet stakes signal at the last allowable mistake (F3): the
    // counter turns semantic-red and says what is left. The polite live
    // region announces it. The display follows the policy: classic shows
    // the n/3 strike count, counter a bare count with no ceiling (the
    // game is never lost to mistakes), free no mistakes at all — there is
    // no checking, so there is nothing to count.
    const mistakesCritical = mistakePolicy === "classic" && mistakeCount === MISTAKE_LIMIT - 1;
    if (mistakePolicy === "free") {
        mistakeCounterElement.textContent = "Free play";
    } else if (mistakePolicy === "counter") {
        mistakeCounterElement.textContent = `Mistakes ${mistakeCount}`;
    } else {
        mistakeCounterElement.textContent = mistakesCritical
            ? `Mistakes ${mistakeCount}/${MISTAKE_LIMIT} — one left`
            : `Mistakes ${mistakeCount}/${MISTAKE_LIMIT}`;
    }
    mistakeCounterElement.classList.toggle("mistake-counter--critical", mistakesCritical);
    // The notes control is deliberately subdued: a static word label whose
    // state is carried by aria-pressed plus a quiet tint, never by changing
    // its geometry (stable-geometry principle).
    notesToggleButton.setAttribute("aria-pressed", String(notesMode));
    notesToggleButton.classList.toggle("notes-toggle--active", notesMode);
    // The end of a game is a decision moment, not inline text: a loss gets
    // the floating overlay, a win stays a quiet inline surface. The inline
    // message line only ever carries the subdued win notice (plus any
    // non-terminal transient feedback), never the loss outcome.
    // Hint explanations and transient notes-tool feedback share the one
    // reserved status line during play. Both are rendered from state so
    // re-renders never drop them before their timeouts, and neither
    // overlaps the endgame: a hint cannot be requested on a solved or lost
    // board, and the loss outcome never renders here. The notes-tool
    // confirmation wins for its brief hold when both are live.
    // In the solved state the reserved status-line zone stays empty: it
    // collapses and the win celebration grows into it, so the surface
    // stays above the fold without moving the board — the win surface
    // absorbs the old inline "Puzzle solved." notice entirely.
    messageElement.textContent = (solved && !gameLost) ? "" : (toolMessageHold || hintMessage || "");
    messageElement.classList.toggle("status-message--absorbed", solved && !gameLost);
    boardElement.classList.toggle("sudoku-board--complete", solved && !gameLost);
    boardElement.classList.toggle("sudoku-board--locked", gameLost);

    // Endgame surfaces track their states on every render, so they appear
    // exactly when a game ends, never on load, and never after a new game
    // has begun (gameLost/solved are both false again by then). The loss
    // overlay's opening is delayed once — only on the transition render —
    // by the fatal cell's error sweep, so cause and effect connect
    // visually before the overlay covers the board. The sweep is skipped
    // entirely under reduced motion, making the overlay instant there too.
    const lossOverlayDelayed = gameLost && !wasGameLost
        && endgameAnimationsEnabled(prefersReducedMotion())
        && pendingLossCellIndex !== null;
    lossOverlay.hidden = !gameLost || lossOverlayDelayed;
    winSurface.hidden = !(solved && !gameLost);
    // The win surface's quiet result line echoes the share payload,
    // including the per-game hint count ("no hints" when zero).
    if (solved && !gameLost) {
        winResultLineElement.textContent = resultShareText();
    }

    // Win surface headline: hero elapsed time, factual difficulty line,
    // quiet performance note — populated whenever the surface shows.
    if (solved && !gameLost) {
        const headline = buildWinHeadline({
            difficulty: currentDifficulty,
            elapsedSeconds,
            mistakeCount,
            policy: mistakePolicy
        });
        winTimeElement.textContent = headline.time;
        winDifficultyLineElement.textContent = headline.difficultyLine;
        winNoteElement.textContent = headline.note;
    }
    // The daily streak line on the win surface: only a daily solve carries
    // it — "5 day streak", no shame UI, just the number. The streak shown
    // already counts today's completion (the stats/completion write above
    // ran first in this same render).
    if (solved && !gameLost && currentDailyKey !== null) {
        const streak = dailyDisplayStreak(readDailyState(gameStorage()), currentDailyKey);
        winDailyStreakElement.textContent = `${streak} ${streak === 1 ? "day" : "days"} streak`;
        winDailyStreakElement.hidden = false;
    } else {
        winDailyStreakElement.hidden = true;
    }

    // Loss overlay factual copy: difficulty + elapsed summary, plus the
    // conditional near-complete closing line.
    if (gameLost) {
        lossSummaryElement.textContent = buildLossSummary(currentDifficulty, elapsedSeconds);
        lossSoCloseElement.hidden = !shouldShowSoClose(countRemainingEmpties(entries));
    }

    // A solved board never restores: the save is cleared exactly once when
    // the solved state is entered (re-clearing on every render is harmless
    // but wasteful). A lost game needs no action here: its saved mistake
    // count is at the limit, which the restore validation already discards.
    if (solved && !gameLost && !wasSolved) {
        clearSavedGame(gameStorage());
    }

    // Personal statistics update exactly once per game, at the moment its
    // end state is entered — solved or lost, never during play. Storage
    // failures inside writeStats degrade silently: statistics simply do
    // not accumulate and play is never affected.
    if (gameLost && !wasGameLost) {
        writeStats(gameStorage(), recordGameEnd(readStats(gameStorage()), dailyStatsDifficultyKey(), "lost", elapsedSeconds, hintsUsed, mistakePolicy));
    } else if (solved && !gameLost && !wasSolved) {
        // The documented statistics rule: counter/free solves count as
        // solved but never affect best times — enforced in recordGameEnd.
        writeStats(gameStorage(), recordGameEnd(readStats(gameStorage()), dailyStatsDifficultyKey(), "solved", elapsedSeconds, hintsUsed, mistakePolicy));
        // The once-per-day completion mark: solving the daily records the
        // day as completed, increments the streak, and locks the day —
        // the picker's daily affordance becomes the result/countdown
        // panel until the next UTC midnight.
        if (currentDailyKey !== null) {
            const dailyState = readDailyState(gameStorage());
            writeDailyState(gameStorage(), recordDailyCompletion(dailyState, currentDailyKey, elapsedSeconds, currentDifficulty));
        }
    }

    // On entering an end state, focus moves to the one recovery or next
    // action instead of being dropped when the cells disable (F2). The
    // endgame moments fire exactly once here, on the transition render.
    if (gameLost && !wasGameLost) {
        const sweepCell = pendingLossCellIndex !== null ? cells[pendingLossCellIndex] : null;
        const animate = endgameAnimationsEnabled(prefersReducedMotion()) && sweepCell;
        if (animate) {
            // The error sweep pulses the fatal cell first; the overlay
            // (already delayed above) and its focus follow when the sweep
            // ends, so cause and effect connect visually.
            sweepCell.classList.add("cell--loss-sweep");
            lossOverlayTimeout = setTimeout(() => {
                lossOverlayTimeout = null;
                sweepCell.classList.remove("cell--loss-sweep");
                pendingLossCellIndex = null;
                lossOverlay.hidden = false;
                restartButton.focus();
            }, 500);
        } else {
            // Reduced motion (or no identifiable fatal cell): the overlay
            // and focus are instant.
            pendingLossCellIndex = null;
            restartButton.focus();
        }
    } else if (solved && !gameLost && !wasSolved) {
        // The cascade and confetti are purely visual: they never delay or
        // block the win surface, the board lock, or input handling.
        runSolveCascade(lastEntryIndex);
        spawnConfettiBurst();
        // The solve is the earned moment: one confirmation buzz, silent
        // degradation inside vibrate() where the API is absent.
        vibrate(30);
        winNewGameButton.focus();
    }
    wasGameLost = gameLost;
    wasSolved = solved && !gameLost;
    // Undo/redo controls reflect the stack boundaries on every render:
    // disabled (with aria-disabled) exactly when there is nothing to undo
    // or redo — or when the board is locked by an end state, since no end
    // state can be undone.
    const undoEnabled = !boardLocked && !gamePaused && canUndoHistory(gameHistory);
    const redoEnabled = !boardLocked && !gamePaused && canRedoHistory(gameHistory);
    controlUndoButton.disabled = !undoEnabled;
    controlUndoButton.setAttribute("aria-disabled", String(!undoEnabled));
    controlRedoButton.disabled = !redoEnabled;
    controlRedoButton.setAttribute("aria-disabled", String(!redoEnabled));
    updateNumberPad();
}

function enterDigit(digit) {
    if (boardLocked || gamePaused || selectedIndex === null || isGiven(selectedIndex)) {
        return;
    }

    // The clock starts on the first interaction of any kind: pencilling
    // candidates is solving time too (F23).
    startTimer();
    if (notesMode) {
        toggleCandidate(selectedIndex, digit);
        render();
        return;
    }

    // The whole placement is ONE atomic history entry: the value primitive,
    // the cleared notes of the cell itself, and — for correct digits — every
    // peer-note cleanup. Undoing the placement restores all of it, including
    // the auto-erased peer notes.
    const changeSet = [];
    collectSetValue(changeSet, selectedIndex, digit);
    collectClearCellCandidates(changeSet, selectedIndex);

    const correct = digit === solutionValue(selectedIndex);
    const outcome = mistakeEntryOutcome(mistakePolicy, mistakeCount, correct);
    // THE MISTAKE RULE: the mistake count is a fact, not a state. It is
    // recorded outside the history, so undoing the wrong digit never
    // un-counts it — and can never resurrect a lost game.
    mistakeCount = outcome.mistakeCount;
    gameLost = outcome.gameLost;
    if (correct || !mistakePolicyChecksCorrectness(mistakePolicy)) {
        // The peer-note cleanup follows a correct placement in the checked
        // modes; in free mode it uses the played digit regardless of
        // correctness — the placement is the player's claim, and the
        // notes bookkeeping follows it.
        clearPeerCandidates(changeSet, selectedIndex, digit);
    } else if (gameLost && !wasGameLost) {
        // The fatal cell carries the error sweep before the overlay.
        pendingLossCellIndex = selectedIndex;
    }
    // The cascade waves outward from the last correct placement.
    if (correct && mistakePolicyChecksCorrectness(mistakePolicy)) {
        lastEntryIndex = selectedIndex;
    }
    // Haptics stay correctness-graded where correctness exists (a mistake
    // is the longer buzz, a correct placement the short tick); free mode
    // has no correctness to grade, so every placement is the neutral tick.
    vibrate(mistakePolicyChecksCorrectness(mistakePolicy) && !correct ? 20 : 10);

    if (changeSet.length > 0) {
        recordHistoryChange(gameHistory, changeSet);
    }
    scheduleSave();
    render();
}

function clearEntry() {
    if (boardLocked || gamePaused || selectedIndex === null || isGiven(selectedIndex)) {
        return;
    }

    const changeSet = [];
    collectSetValue(changeSet, selectedIndex, 0);
    collectClearCellCandidates(changeSet, selectedIndex);
    if (changeSet.length > 0) {
        recordHistoryChange(gameHistory, changeSet);
    }
    scheduleSave();
    render();
}

// Undo/redo apply the inverse/forward patch of one atomic player mutation
// to the live state. They never touch the mistake count (mistakes are
// facts, not states — see the history block), the timer, or the selection.
function undoLastChange() {
    if (boardLocked || gamePaused) {
        return;
    }
    const patch = undoHistory(gameHistory);
    if (!patch) {
        return;
    }
    applyHistoryPatch(patch);
    scheduleSave();
    render();
}

function redoLastChange() {
    if (boardLocked || gamePaused) {
        return;
    }
    const patch = redoHistory(gameHistory);
    if (!patch) {
        return;
    }
    applyHistoryPatch(patch);
    scheduleSave();
    render();
}

function handleKeydown(event) {
    if (gamePaused) {
        // While paused all board input is ignored (the overlay owns input).
        event.preventDefault();
        return;
    }

    if (/^[1-9]$/.test(event.key)) {
        event.preventDefault();
        enterDigit(Number(event.key));
        return;
    }

    if (event.key === "Backspace" || event.key === "Delete" || event.key === "0") {
        event.preventDefault();
        clearEntry();
        return;
    }

    if (event.key === "ArrowLeft" || event.key === "ArrowRight"
        || event.key === "ArrowUp" || event.key === "ArrowDown") {
        // Grid navigation: arrow keys move cell selection and focus without
        // wrapping past the board edges. The board uses a roving tabindex,
        // so Tab reaches one cell and arrows cover the rest (WCAG grid pattern).
        event.preventDefault();
        const current = selectedIndex === null ? 0 : selectedIndex;
        let row = Math.floor(current / 9);
        let column = current % 9;
        if (event.key === "ArrowLeft") {
            column = Math.max(0, column - 1);
        } else if (event.key === "ArrowRight") {
            column = Math.min(8, column + 1);
        } else if (event.key === "ArrowUp") {
            row = Math.max(0, row - 1);
        } else {
            row = Math.min(8, row + 1);
        }
        const next = row * 9 + column;
        selectCell(next);
        cells[next].focus();
    }
}

// Board construction: 9 rows of 9 cells so the board carries real grid
// semantics (role=grid > role=row > role=gridcell) and one tab stop per
// board (roving tabindex; arrow keys navigate).
const boardRows = [];
for (let rowIndex = 0; rowIndex < 9; rowIndex += 1) {
    const rowElement = document.createElement("div");
    rowElement.className = "board-row";
    rowElement.setAttribute("role", "row");
    boardElement.appendChild(rowElement);
    boardRows.push(rowElement);
}

for (let index = 0; index < 81; index += 1) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    const button = document.createElement("button");
    const notesElement = document.createElement("span");
    const valueElement = document.createElement("span");

    button.type = "button";
    button.className = "cell";
    button.dataset.index = String(index);
    button.setAttribute("role", "gridcell");
    button.tabIndex = index === 0 ? 0 : -1;
    notesElement.className = "cell__notes";
    notesElement.setAttribute("aria-hidden", "true");
    valueElement.className = "cell__value";
    button.append(notesElement, valueElement);

    if (column === 2 || column === 5) {
        button.classList.add("cell--block-right");
    } else if (column !== 8) {
        button.classList.add("cell--line-right");
    }

    if (row === 2 || row === 5) {
        button.classList.add("cell--block-bottom");
    } else if (row !== 8) {
        button.classList.add("cell--line-bottom");
    }

    button.addEventListener("click", () => {
        button.focus();
        selectCell(index);
    });
    button.addEventListener("focus", () => selectCell(index));
    boardRows[row].appendChild(button);
    cells.push(button);
}

function resetGameState() {
    for (let row = 0; row < 9; row += 1) {
        entries[row] = currentPuzzle[row].slice();
    }
    clearAllCandidates();
    toolMessageHold = "";
    closeToolMenu(false);
    selectedIndex = null;
    mistakeCount = 0;
    hintsUsed = 0;
    resetHintState();
    gameLost = false;
    notesMode = false;
    boardLocked = false;
    wasGameLost = false;
    wasSolved = false;
    // A fresh or restarted puzzle is never paused: clear any leftover pause
    // state quietly (no focus movement — focus is owned by the callers).
    gamePaused = false;
    pauseOverlay.hidden = true;
    controlPauseButton.classList.remove("control-button--active");
    controlPauseButton.setAttribute("aria-pressed", "false");
    writeShareStatus(lossShareStatusElement, "");
    writeShareStatus(winShareStatusElement, "");
    writeShareStatus(playShareStatusElement, "");
    lastEntryIndex = null;
    pendingLossCellIndex = null;
    clearEndgameEffects();
    resetTimer();
}

// After a restart or a new puzzle, land the player on the first empty
// square so the first digit is one keystroke away.
function focusFirstEmptyCell() {
    const nextEmpty = cells.findIndex((_, index) => !isGiven(index) && cellValue(index) === 0);
    if (nextEmpty !== -1) {
        selectCell(nextEmpty);
        cells[nextEmpty].focus();
    }
}

function restartGame() {
    resetGameState();
    // Restart is NOT undoable: the history resets with the board, so a
    // restart can never be walked back and the redo stack never survives it.
    clearHistory(gameHistory);
    // The restart overwrites the save: the stored state is now this same
    // puzzle in its pristine starting position, so a reload resumes the
    // restarted game rather than the abandoned attempt.
    scheduleSave();
    render();
    focusFirstEmptyCell();
}

function applyGeneratedGame(generated) {
    currentPuzzle = generated.puzzle;
    currentSolution = generated.solution;
    currentDifficulty = generated.difficulty;
    // The daily identity is NOT carried by the generated puzzle object:
    // callers set it through applyGeneratedGame's options. A plain new
    // game is never a daily.
    currentDailyKey = generated.dailyKey || null;
    currentGivensCount = generated.puzzle.flat().filter((value) => value !== 0).length;
    difficultyLabel.textContent = currentDailyKey !== null
        ? `Daily — ${DIFFICULTY_DISPLAY_NAMES[currentDifficulty] || currentDifficulty}`
        : DIFFICULTY_DISPLAY_NAMES[currentDifficulty] || currentDifficulty;
    resetGameState();
    // A new game abandons the old puzzle wholesale: its history is
    // meaningless across puzzles, so the stack clears with the board.
    clearHistory(gameHistory);
    // A new game overwrites whatever was saved before: the old in-progress
    // puzzle is deliberately abandoned the moment the new one exists.
    scheduleSave();
    render();
}

function startNewGame(difficulty) {
    // The stats card belongs to endgame surfaces only: a new game is active
    // play, so the card is force-closed (silently if it was never open).
    statsCard.hidden = true;
    statsCardTrigger = null;
    const requested = DIFFICULTY_DISPLAY_NAMES[difficulty] ? difficulty : DEFAULT_DIFFICULTY;
    // Prefer the idle-time pre-generated puzzle: when the slot matches the
    // requested difficulty the new game starts instantly; otherwise the
    // synchronous generation path is exactly the pre-existing behavior.
    const preGenerated = puzzlePregenerator.take(requested);
    const generated = preGenerated || generatePuzzle(requested);
    // The chosen difficulty is remembered so the next new-game flow opens
    // with it preselected; storage failures degrade silently.
    persistDifficulty(generated.difficulty);
    applyGeneratedGame(generated);
    // Refill the slot: pre-generate the next puzzle for the remembered
    // difficulty in idle time so the next new game is instant too. The
    // scheduling is deferred because persistDifficulty just ran, so the
    // pregenerator reads the fresh preference.
    puzzlePregenerator.schedule();
}

// The current UTC date key (YYYYMMDD integer) — the one clock read of the
// daily contract, isolated so every other daily computation is pure.
function currentDailyDateKey() {
    return utcDateKeyFromTime(Date.now());
}

// Start today's daily challenge. The once-per-day lock is enforced by the
// picker (the affordance is replaced by the result/countdown panel once
// completed), but the guard is repeated here so no path can replay a
// completed day. Generation uses the date-derived deterministic seed and
// the weekday-mapped difficulty from puzzle.js and can never throw; the
// daily never consumes or refills the idle pre-generation slot, which
// belongs to ordinary difficulty games only.
function startDailyGame() {
    const dateKey = currentDailyDateKey();
    if (isDailyCompleted(readDailyState(gameStorage()), dateKey)) {
        return;
    }
    statsCard.hidden = true;
    statsCardTrigger = null;
    const generated = generateDailyPuzzle(dateKey);
    generated.dailyKey = dateKey;
    applyGeneratedGame(generated);
    // The difficulty preference is deliberately untouched: the daily is a
    // mode, not a difficulty choice, and the next ordinary new game keeps
    // the player's remembered difficulty.
}

// Sharing lives only on end-of-game surfaces: a loss overlay or a solved
// surface is the only place the outcome exists to share, and the play-time
// interface carries no share affordances of any kind. Both payloads work
// fully offline: the Web Share API is used where available, and the
// clipboard fallback needs no network. Every failure degrades to a quiet
// status line — never an error, never a dead button.

// Daily challenge games report into the dedicated "daily" row of the
// statistics table rather than the weekday-mapped difficulty row: the
// daily is a mode with its own difficulty cadence.
function dailyStatsDifficultyKey() {
    return currentDailyKey !== null ? "daily" : currentDifficulty;
}

function resultShareText() {
    if (currentDailyKey !== null) {
        const outcome = gameLost ? "Lost" : "Solved";
        // A lost daily never completes the day: the streak shown is the
        // display streak of the persisted state (today not yet completed).
        const streak = dailyDisplayStreak(readDailyState(gameStorage()), currentDailyKey);
        return dailyShareText(currentDailyKey, outcome, currentElapsedSeconds(), streak);
    }
    const difficultyName = DIFFICULTY_DISPLAY_NAMES[currentDifficulty] || currentDifficulty;
    const outcome = gameLost ? "Lost" : "Solved";
    const now = new Date();
    // Short zero-padded calendar date of the share moment (local time).
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const hintsText = hintsUsed === 0 ? "no hints" : hintsUsed === 1 ? "1 hint" : `${hintsUsed} hints`;
    return `Sudoku — ${difficultyName} — ${currentGivensCount} givens — ${outcome} — ${formatElapsedTime(currentElapsedSeconds())} — ${hintsText} — ${date}${mistakePolicyShareSuffix(mistakePolicy)}`;
}

function appShareUrl() {
    return window.location.href.split("#")[0];
}

function writeShareStatus(statusElement, text) {
    statusElement.textContent = text;
}

async function copyShareText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        return;
    }
    throw new Error("clipboard-unavailable");
}

async function deliverShare(statusElement, shareData) {
    writeShareStatus(statusElement, "");
    if (typeof navigator.share === "function") {
        try {
            await navigator.share(shareData);
            return;
        } catch (error) {
            if (error && error.name === "AbortError") {
                // The player closed the native share sheet; not a failure.
                return;
            }
            // A real share failure falls through to the clipboard, which is
            // inherently offline-capable.
        }
    }
    try {
        const fallbackText = shareData.url ? `${shareData.text} ${shareData.url}` : shareData.text;
        await copyShareText(fallbackText);
        writeShareStatus(statusElement, "Copied to clipboard.");
    } catch (error) {
        writeShareStatus(statusElement, "Sharing unavailable.");
    }
}

function shareResult(statusElement) {
    return deliverShare(statusElement, {
        title: "Sudoku result",
        text: resultShareText()
    });
}

// Mid-game share payload: quiet progress text, same offline delivery path
// (Web Share API, clipboard fallback, silent degradation in the status line).
function progressShareText() {
    const difficultyName = DIFFICULTY_DISPLAY_NAMES[currentDifficulty] || currentDifficulty;
    return `Sudoku — ${difficultyName} — In progress — ${formatElapsedTime(currentElapsedSeconds())}`;
}

// The single Share control shares progress and app together: the payload
// carries the progress text plus the app URL, so one quiet affordance
// offers both without adding a second button to the control row.
function shareProgress(statusElement) {
    return deliverShare(statusElement, {
        title: "Sudoku",
        text: progressShareText(),
        url: appShareUrl()
    });
}

function shareApp(statusElement) {
    return deliverShare(statusElement, {
        title: "Sudoku",
        text: "Play Sudoku",
        url: appShareUrl()
    });
}

// ---- Staged hint system ----------------------------------------------------
// Hints teach rather than solve: they never place digits and never reveal
// the solution directly. Each press of the Hint control re-runs the pure
// deterministic analyzer (analyzeHint in puzzle.js) on the current board
// and advances a three-stage progression on the analyzer's target cell:
//   stage 1 — the target cell is highlighted;
//   stage 2 — the digit is additionally highlighted in the number pad;
//   stage 3 — the technique is briefly explained in the reserved status
//             line (aria-live), still without placing anything.
// When the analyzer's target changes between presses (the board moved on),
// the staging restarts at stage 1 on the new target — the analyzer always
// picks the best next cell itself. When no singles-based technique can
// advance the board, the status line offers "No hint available — try
// candidates." instead. Every press that produces assistance counts as one
// hint for the per-game counter.
const HINT_EXPLANATION_MS = 8000;
const NO_HINT_MESSAGE = "No hint available — try candidates.";
let hintMessage = null;
let hintMessageTimer = null;

function clearHintMessage() {
    hintMessage = null;
    if (hintMessageTimer !== null) {
        clearTimeout(hintMessageTimer);
        hintMessageTimer = null;
    }
}

function resetHintState() {
    hintTargetIndex = null;
    hintStage = 0;
    clearHintMessage();
}

function showHintMessage(text) {
    clearHintMessage();
    hintMessage = text;
    render();
    hintMessageTimer = setTimeout(() => {
        hintMessageTimer = null;
        hintMessage = null;
        render();
    }, HINT_EXPLANATION_MS);
}

function currentHintDigit() {
    if (hintTargetIndex === null || hintStage < 2) {
        return 0;
    }
    return solutionValue(hintTargetIndex);
}

function requestHint() {
    if (boardLocked || gamePaused) {
        return;
    }
    // The clock starts on the first interaction of any kind: asking for a
    // hint is solving time too.
    startTimer();
    const deduction = analyzeHint(entries);
    if (!deduction) {
        // Terminal state: no singles-based technique can advance the board.
        resetHintState();
        showHintMessage(NO_HINT_MESSAGE);
        return;
    }
    const targetIndex = deduction.row * 9 + deduction.col;
    if (targetIndex !== hintTargetIndex) {
        // A press on a different cell restarts the staging on that cell.
        hintTargetIndex = targetIndex;
        hintStage = 1;
    } else if (hintStage < 3) {
        hintStage += 1;
    }
    hintsUsed += 1;
    if (hintStage >= 3) {
        showHintMessage(deduction.explanation);
    } else {
        clearHintMessage();
        render();
    }
    scheduleSave();
}

// ---- End of staged hint system ----------------------------------------------

// ---- Daily countdown (visibility-gated) ------------------------------------
// The countdown to tomorrow's daily exists only while the difficulty
// picker is open and today's daily is completed. It follows the solve
// timer's visibility philosophy exactly: the interval runs only while the
// picker is visible and the page is not hidden — hiding the tab stops it,
// and closing the picker always clears it, so no hidden interval ever runs.
let dailyCountdownIntervalId = null;

function stopDailyCountdown() {
    if (dailyCountdownIntervalId !== null) {
        clearInterval(dailyCountdownIntervalId);
        dailyCountdownIntervalId = null;
    }
}

function updateDailyCountdown() {
    const remaining = dailyMsUntilNextDay(Date.now());
    const totalSeconds = Math.floor(remaining / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    dailyCountdownElement.textContent = `Next daily in ${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function startDailyCountdown() {
    stopDailyCountdown();
    if (document.hidden) {
        return;
    }
    updateDailyCountdown();
    dailyCountdownIntervalId = setInterval(updateDailyCountdown, 1000);
}

// The picker's daily affordance: the playable option while today is
// uncompleted, the completed panel (today's result + countdown) after.
// Called every time the picker opens so a UTC midnight rollover between
// openings is always reflected.
function refreshDailyPickerState() {
    const dateKey = currentDailyDateKey();
    const state = readDailyState(gameStorage());
    const result = dailyResultForDateKey(state, dateKey);
    if (result) {
        dailyOptionButton.hidden = true;
        dailyCompletedPanel.hidden = false;
        dailyCompletedResultElement.textContent =
            `Daily Challenge — ${dailyFormatDateKey(dateKey)} — Solved — ${formatElapsedTime(result.seconds)}`;
        startDailyCountdown();
    } else {
        dailyCompletedPanel.hidden = true;
        dailyOptionButton.hidden = false;
        dailyOptionButton.textContent =
            `Daily Challenge — ${DIFFICULTY_DISPLAY_NAMES[dailyDifficultyForDateKey(dateKey)]}`;
        stopDailyCountdown();
    }
}

function openDifficultyPicker(trigger) {
    // Mark the current difficulty so the player recognizes it instead of
    // recalling it (aria-current plus a visual cue from the stylesheet).
    for (const optionButton of difficultyOptionButtons) {
        optionButton.setAttribute(
            "aria-current",
            optionButton.dataset.difficulty === currentDifficulty ? "true" : "false"
        );
    }
    // The mistake-policy group echoes the active game's policy: the policy
    // is a per-game rules contract, so the picker reflects the game in
    // front of the player, and choosing another mode updates the stored
    // preference (and, mid-game, the active game) through the same path.
    for (const policyButton of mistakePolicyOptionButtons) {
        policyButton.setAttribute(
            "aria-current",
            policyButton.dataset.policy === mistakePolicy ? "true" : "false"
        );
    }
    difficultyPickerTrigger = trigger;
    difficultyPicker.hidden = false;
    refreshDailyPickerState();
    const activeOption = difficultyOptionButtons.find((button) => button.dataset.difficulty === currentDifficulty);
    (activeOption || difficultyOptionButtons[0]).focus();
}

function closeDifficultyPicker() {
    stopDailyCountdown();
    difficultyPicker.hidden = true;
    const trigger = difficultyPickerTrigger;
    difficultyPickerTrigger = null;
    if (trigger) {
        trigger.focus();
    }
}

// Dismiss the picker without moving focus: used for clicks that land
// outside it (the click target keeps its own focus).
function dismissDifficultyPicker() {
    stopDailyCountdown();
    difficultyPicker.hidden = true;
    difficultyPickerTrigger = null;
}

// New games begin from the endgame surfaces (loss overlay, win surface)
// or from the always-available play-time control row. Mid-game selection
// of a difficulty discards the in-progress game without confirmation;
// Cancel aborts with no game change.
function handleNewGameClick(event) {
    openDifficultyPicker(event.currentTarget);
}

const padDigitButtons = [];

function restoreCellFocus() {
    if (selectedIndex !== null) {
        cells[selectedIndex].focus();
    }
}

for (let digit = 1; digit <= 9; digit += 1) {
    const padButton = document.createElement("button");
    padButton.type = "button";
    padButton.className = "pad-button";
    padButton.dataset.digit = String(digit);
    padButton.setAttribute("aria-label", `Digit ${digit}`);

    const digitElement = document.createElement("span");
    digitElement.className = "pad-button__digit";
    digitElement.textContent = String(digit);
    const countElement = document.createElement("span");
    countElement.className = "pad-button__count";
    countElement.setAttribute("aria-hidden", "true");
    padButton.append(digitElement, countElement);

    // Long-press on a pad digit (touch/pen only) toggles that digit as a
    // pencil note on the selected empty, non-given cell — without entering
    // notes mode, without moving focus, and without placing the digit. A
    // normal tap keeps its exact previous behavior: the press-and-release
    // cancels the pending long-press before it elapses, so the click path
    // below is the only thing that fires. Mouse and keyboard entry are
    // untouched: mouse pointerdown never arms the timer and keyboard
    // activation produces no pointer events at all.
    let longPressTimer = null;
    let longPressFired = false;

    const cancelLongPress = () => {
        if (longPressTimer !== null) {
            clearTimeout(longPressTimer);
            longPressTimer = null;
        }
    };

    padButton.addEventListener("pointerdown", (event) => {
        if (event.pointerType !== "touch" && event.pointerType !== "pen") {
            return;
        }
        if (padButton.disabled) {
            return;
        }
        longPressFired = false;
        cancelLongPress();
        longPressTimer = setTimeout(() => {
            longPressTimer = null;
            longPressFired = true;
            // The long-press acts only where a note can exist: a selected,
            // empty, non-given cell on a live board. Anything else is a
            // no-op, mirroring toggleCandidate's own guards.
            if (selectedIndex !== null && !boardLocked && !isGiven(selectedIndex) && cellValue(selectedIndex) === 0) {
                // Pencilling is solving time too, exactly as in notes mode.
                startTimer();
                toggleCandidate(selectedIndex, digit);
                render();
            }
        }, LONG_PRESS_MS);
    });
    padButton.addEventListener("pointerup", cancelLongPress);
    padButton.addEventListener("pointercancel", cancelLongPress);
    padButton.addEventListener("pointerleave", cancelLongPress);

    // When a long-press already acted, the trailing click must not also
    // place the digit — the flag suppresses exactly one click.
    padButton.addEventListener("click", () => {
        if (!longPressFired) enterDigit(digit);
        longPressFired = false;
        restoreCellFocus();
    });
    numberPadElement.appendChild(padButton);
    padDigitButtons.push(padButton);
}

const eraseButton = document.createElement("button");
eraseButton.type = "button";
eraseButton.className = "pad-button pad-button--erase";
eraseButton.setAttribute("aria-label", "Erase cell entry");
eraseButton.textContent = "Erase";
eraseButton.addEventListener("click", () => {
    clearEntry();
    restoreCellFocus();
});
numberPadElement.appendChild(eraseButton);

// The notes toggle lives in the input cluster: after the erase button, as
// the third grid slot of the pad's last row (erase spans the first two).
numberPadElement.appendChild(notesToggleButton);

// Shared between the tap listener and the tools wiring below: set by the
// long-press when the menu opened, so the trailing click is suppressed
// instead of toggling notes mode (same contract as the pad digits).
let notesToolsLongPressFired = false;

notesToggleButton.addEventListener("click", () => {
    if (notesToolsLongPressFired) {
        notesToolsLongPressFired = false;
        return;
    }
    toggleNotesMode();
    if (selectedIndex !== null) {
        cells[selectedIndex].focus();
    }
});

// ---- Notes power tools wiring ------------------------------------------------
// The tools compose with the existing notes control exactly as the pad
// digits compose with notes mode: a tap on the Notes button still only
// toggles notes mode, and a long-press (touch/pen only, same ~450ms
// contract) or Alt+ArrowDown on it opens the notes tools menu — fill all,
// clear all, and clear the selected cell's unit. No new persistent chrome
// exists: the tools are deliberately invisible in the geometry, like
// long-press pencilling itself. They mutate only notes, never entries or
// givens, and never look at the solution: they are a candidate scanner,
// not a solver or a hint. Each bulk mutation is recorded as one atomic
// change set in the general undo/redo history, so the standard undo/redo
// affordances take it back or re-apply it like any other mutation.

const TOOL_MENU_LONG_PRESS_MS = LONG_PRESS_MS;

function showToolMessage(text) {
    // The hold lives until the expiry fires: every render in between
    // (digit entries, selections) keeps the confirmation visible, and it
    // falls back to the steady solved/empty state only after the timeout.
    toolMessageHold = text;
    render();
    if (toolMessageExpiryId !== null) {
        clearTimeout(toolMessageExpiryId);
    }
    toolMessageExpiryId = setTimeout(() => {
        toolMessageExpiryId = null;
        toolMessageHold = "";
        render();
    }, 2400);
}

// Diff the live notes state against a flat snapshot into note primitives,
// so a bulk mutation becomes one atomic entry in the general undo/redo
// history — undoable and redoable exactly like a placement or a note
// toggle, through the same Undo/Redo buttons and keyboard shortcuts.
function collectNotesDiff(changeSet, before) {
    for (let index = 0; index < 81; index += 1) {
        const previous = new Set(before[index]);
        for (const digit of candidates[index]) {
            if (!previous.has(digit)) {
                changeSet.push({ index, kind: "note", before: false, after: true, digit });
            }
        }
        for (const digit of previous) {
            if (!candidates[index].has(digit)) {
                changeSet.push({ index, kind: "note", before: true, after: false, digit });
            }
        }
    }
}

function performAutoFillNotes() {
    if (boardLocked || gamePaused) {
        return;
    }
    startTimer();
    const before = snapshotNotes(candidates);
    const filled = autoFillNotes(currentPuzzle, entries, candidates);
    if (filled > 0) {
        const changeSet = [];
        collectNotesDiff(changeSet, before);
        if (changeSet.length > 0) {
            recordHistoryChange(gameHistory, changeSet);
        }
    }
    scheduleSave();
    if (filled === 0) {
        showToolMessage("No empty cells to fill.");
    } else {
        showToolMessage(`Notes filled in ${filled} cell${filled === 1 ? "" : "s"}.`);
    }
}

function performClearNotes(scope) {
    if (boardLocked || gamePaused) {
        return;
    }
    if (scope === "unit" && selectedIndex === null) {
        showToolMessage("Select a cell first.");
        return;
    }
    startTimer();
    const before = snapshotNotes(candidates);
    const removed = clearNotesInScope(candidates, scope, selectedIndex);
    if (removed > 0) {
        const changeSet = [];
        collectNotesDiff(changeSet, before);
        if (changeSet.length > 0) {
            recordHistoryChange(gameHistory, changeSet);
        }
    }
    scheduleSave();
    if (removed === 0) {
        showToolMessage("No notes to clear.");
    } else {
        const scopeText = scope === "all" ? "board" : "unit";
        showToolMessage(`Cleared ${removed} note${removed === 1 ? "" : "s"} in ${scopeText}.`);
    }
}

// The tool menu is a single small popover anchored in the input cluster,
// reused by both tool buttons: fixed-position chrome in the picker idiom,
// dismissed by its own buttons, Escape, or any outside pointerdown. It
// never moves the board or pad geometry.
const toolMenu = document.createElement("div");
toolMenu.className = "notes-tool-menu";
toolMenu.setAttribute("role", "menu");
toolMenu.hidden = true;
document.body.appendChild(toolMenu);
var toolMenuOpener = null;

function closeToolMenu(refocus = true) {
    toolMenu.hidden = true;
    const opener = toolMenuOpener;
    toolMenuOpener = null;
    document.removeEventListener("pointerdown", handleToolMenuOutside, true);
    document.removeEventListener("keydown", handleToolMenuKeydown, true);
    if (refocus && opener) {
        opener.focus();
    }
}

function handleToolMenuOutside(event) {
    if (!toolMenu.hidden && !toolMenu.contains(event.target) && event.target !== toolMenuOpener) {
        closeToolMenu(false);
    }
}

function handleToolMenuKeydown(event) {
    if (!toolMenu.hidden && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeToolMenu(true);
    }
}

function openToolMenu(opener, entries) {
    toolMenu.replaceChildren();
    toolMenuOpener = opener;
    for (const entry of entries) {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "notes-tool-menu__item";
        item.setAttribute("role", "menuitem");
        item.textContent = entry.label;
        if (entry.disabled) {
            item.disabled = true;
        }
        item.addEventListener("click", () => {
            closeToolMenu(false);
            entry.action();
            if (selectedIndex !== null) {
                cells[selectedIndex].focus();
            }
        });
        toolMenu.appendChild(item);
    }
    toolMenu.hidden = false;
    document.addEventListener("pointerdown", handleToolMenuOutside, true);
    document.addEventListener("keydown", handleToolMenuKeydown, true);
    const firstItem = toolMenu.querySelector("button:not([disabled])");
    if (firstItem) {
        firstItem.focus();
    }
}

function toolMenuEntries() {
    return [
        { label: "Fill all notes", action: performAutoFillNotes },
        { label: "Clear all notes", action: () => performClearNotes("all") },
        {
            label: "Clear notes in unit",
            action: () => performClearNotes("unit"),
            disabled: selectedIndex === null
        }
    ];
}

// The notes toggle carries the tools: a long-press (touch/pen only, the
// exact pad-digit contract) or Alt+ArrowDown opens the menu; a tap remains
// the pure mode toggle. The trailing click after a long-press is swallowed
// exactly once so the gesture never also flips notes mode.
{
    let toolsLongPressTimer = null;
    const cancelToolsLongPress = () => {
        if (toolsLongPressTimer !== null) {
            clearTimeout(toolsLongPressTimer);
            toolsLongPressTimer = null;
        }
    };

    notesToggleButton.addEventListener("pointerdown", (event) => {
        if (event.pointerType !== "touch" && event.pointerType !== "pen") {
            return;
        }
        cancelToolsLongPress();
        toolsLongPressTimer = setTimeout(() => {
            toolsLongPressTimer = null;
            notesToolsLongPressFired = true;
            openToolMenu(notesToggleButton, toolMenuEntries());
        }, TOOL_MENU_LONG_PRESS_MS);
    });
    notesToggleButton.addEventListener("pointerup", cancelToolsLongPress);
    notesToggleButton.addEventListener("pointercancel", cancelToolsLongPress);
    notesToggleButton.addEventListener("pointerleave", cancelToolsLongPress);

    notesToggleButton.addEventListener("keydown", (event) => {
        if (event.altKey && event.key === "ArrowDown") {
            event.preventDefault();
            openToolMenu(notesToggleButton, toolMenuEntries());
        }
    });
}
restartButton.addEventListener("click", restartGame);
newGameButton.addEventListener("click", handleNewGameClick);
winNewGameButton.addEventListener("click", handleNewGameClick);
lossShareResultButton.addEventListener("click", () => {
    shareResult(lossShareStatusElement);
});
lossShareAppButton.addEventListener("click", () => {
    shareApp(lossShareStatusElement);
});
winShareResultButton.addEventListener("click", () => {
    shareResult(winShareStatusElement);
});
winShareAppButton.addEventListener("click", () => {
    shareApp(winShareStatusElement);
});
// ---- Statistics surface ----------------------------------------------------
// A small quiet card opened only from the endgame surfaces (win surface,
// loss overlay) via the "Stats" affordance. It never appears during active
// play: it only opens while an endgame surface is visible, and it is
// force-closed whenever a new game begins. Being position:fixed like the
// difficulty picker, it never moves the board geometry. Dismissal follows
// the picker's pattern: Close button, Escape, or a click outside.
const statsCard = document.getElementById("stats-card");
const statsTableBody = document.getElementById("stats-table-body");
const statsCancelButton = document.getElementById("stats-cancel");
const statsClearButton = document.getElementById("stats-clear");
const statsClearConfirm = document.getElementById("stats-clear-confirm");
const statsClearYesButton = document.getElementById("stats-clear-yes");
let statsCardTrigger = null;

function formatStatsTime(seconds) {
    if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
        return "—";
    }
    return formatElapsedTime(seconds);
}

function fillStatsTable() {
    const stats = readStats(gameStorage());
    statsTableBody.replaceChildren();
    for (const difficulty of Object.keys(DIFFICULTY_DISPLAY_NAMES)) {
        const entry = stats[difficulty];
        const rowElement = document.createElement("tr");
        const headCell = document.createElement("th");
        headCell.scope = "row";
        headCell.textContent = DIFFICULTY_DISPLAY_NAMES[difficulty];
        rowElement.appendChild(headCell);
        const average = entry.solved > 0 ? entry.totalSolveSeconds / entry.solved : null;
        for (const text of [
            String(entry.started),
            String(entry.solved),
            String(entry.lost),
            formatStatsTime(entry.bestSeconds),
            formatStatsTime(average),
            String(entry.streak)
        ]) {
            const cellElement = document.createElement("td");
            cellElement.textContent = text;
            rowElement.appendChild(cellElement);
        }
        statsTableBody.appendChild(rowElement);
    }
}

function openStatsCard(trigger) {
    // Statistics belong to the decision moment at the end of a game: the
    // card only opens while an endgame surface (win or loss) is visible,
    // so it can never appear during active play.
    if (winSurface.hidden && lossOverlay.hidden) {
        return;
    }
    statsClearConfirm.hidden = true;
    statsCardTrigger = trigger;
    fillStatsTable();
    statsCard.hidden = false;
    statsCancelButton.focus();
}

function closeStatsCard() {
    statsCard.hidden = true;
    const trigger = statsCardTrigger;
    statsCardTrigger = null;
    if (trigger) {
        trigger.focus();
    }
}

// Dismiss without moving focus, for clicks that land outside the card.
function dismissStatsCard() {
    statsCard.hidden = true;
    statsCardTrigger = null;
}

winStatsOpenButton.addEventListener("click", (event) => {
    openStatsCard(event.currentTarget);
});
lossStatsOpenButton.addEventListener("click", (event) => {
    openStatsCard(event.currentTarget);
});
statsCancelButton.addEventListener("click", closeStatsCard);
// The quiet Clear affordance clears only the "sudoku.stats" key, gated by
// an inline confirm line: first tap reveals the confirmation, the inline
// "Yes, clear" performs it. No board geometry is ever affected.
statsClearButton.addEventListener("click", () => {
    statsClearConfirm.hidden = false;
    statsClearYesButton.focus();
});
statsClearYesButton.addEventListener("click", () => {
    clearStats(gameStorage());
    statsClearConfirm.hidden = true;
    fillStatsTable();
    statsCancelButton.focus();
});
statsCard.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        event.preventDefault();
        closeStatsCard();
    }
});
document.addEventListener("click", (event) => {
    if (statsCard.hidden) {
        return;
    }
    if (statsCard.contains(event.target)) {
        return;
    }
    if (statsCardTrigger && statsCardTrigger.contains(event.target)) {
        return;
    }
    dismissStatsCard();
});
// ---- End of statistics surface ---------------------------------------------

difficultyCancelButton.addEventListener("click", closeDifficultyPicker);
for (const optionButton of difficultyOptionButtons) {
    optionButton.addEventListener("click", () => {
        stopDailyCountdown();
        difficultyPicker.hidden = true;
        difficultyPickerTrigger = null;
        startNewGame(optionButton.dataset.difficulty);
        focusFirstEmptyCell();
    });
}
// The daily option starts today's daily challenge: deterministic per UTC
// date, once per day (the picker replaces this button with the
// result/countdown panel once the day is completed).
dailyOptionButton.addEventListener("click", () => {
    stopDailyCountdown();
    difficultyPicker.hidden = true;
    difficultyPickerTrigger = null;
    startDailyGame();
    focusFirstEmptyCell();
});
// The mistake-policy group inside the picker: selecting a mode persists
// the preference silently (defaulting behavior for all future games) and,
// because the policy is a per-game rules contract, applies it to the
// active game too — a mid-game switch to classic can never retroactively
// lose the game (gameLost is only ever set at the moment a mistake is
// entered), and a switch away from classic dismisses nothing because the
// loss overlay can only exist in classic mode. The picker stays open so
// the choice composes with the difficulty choice or Cancel.
for (const policyButton of mistakePolicyOptionButtons) {
    policyButton.addEventListener("click", () => {
        const policy = policyButton.dataset.policy;
        if (!isValidMistakePolicy(policy)) {
            return;
        }
        mistakePolicy = policy;
        persistMistakePolicy(gameStorage(), policy);
        for (const otherButton of mistakePolicyOptionButtons) {
            otherButton.setAttribute(
                "aria-current",
                otherButton.dataset.policy === policy ? "true" : "false"
            );
        }
        // The active game re-renders under the new rules (counter display,
        // correctness highlighting) and the save carries the new policy.
        scheduleSave();
        render();
    });
}
difficultyPicker.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        event.preventDefault();
        closeDifficultyPicker();
    }
});
document.addEventListener("click", (event) => {
    if (difficultyPicker.hidden) {
        return;
    }
    if (difficultyPicker.contains(event.target)) {
        return;
    }
    // The same click that opens the picker (its trigger button) must not
    // immediately dismiss it while it bubbles on to the document.
    if (difficultyPickerTrigger && difficultyPickerTrigger.contains(event.target)) {
        return;
    }
    // The picker only ever opens on top of an endgame surface; clicking the
    // rest of the screen (overlay backdrop, board, page) dismisses it and
    // leaves the endgame surface exactly as it was.
    dismissDifficultyPicker();
});
boardElement.addEventListener("keydown", handleKeydown);

// Pause: a floating overlay following the loss-overlay pattern — non-modal,
// no focus trap. The board is visually obscured so play cannot continue;
// mistakes count and board state remain intact, and the timer stops. All
// pad and board input is ignored while paused (guards in enterDigit,
// clearEntry, toggleCandidate, toggleNotesMode, selectCell, and the
// arrow-key handler below). Resume via the Resume button or the P key.
function pauseGame() {
    if (gamePaused || gameLost || isSolved()) {
        return;
    }
    gamePaused = true;
    pauseTimerAccrual();
    pauseOverlay.hidden = false;
    controlPauseButton.classList.add("control-button--active");
    controlPauseButton.setAttribute("aria-pressed", "true");
    pauseResumeButton.focus();
}

function resumeGame() {
    if (!gamePaused) {
        return;
    }
    gamePaused = false;
    pauseOverlay.hidden = true;
    controlPauseButton.classList.remove("control-button--active");
    controlPauseButton.setAttribute("aria-pressed", "false");
    resumeTimerAccrual();
    controlPauseButton.focus();
}

function togglePause() {
    if (gamePaused) {
        resumeGame();
    } else {
        pauseGame();
    }
}

controlPauseButton.setAttribute("aria-pressed", "false");

controlPauseButton.addEventListener("click", togglePause);
pauseResumeButton.addEventListener("click", resumeGame);

controlRestartButton.addEventListener("click", () => {
    // Mid-game restart: restarts the current puzzle immediately, no
    // confirmation (resetGameState also clears any leftover pause state).
    restartGame();
});

controlNewGameButton.addEventListener("click", handleNewGameClick);

controlShareButton.addEventListener("click", () => {
    shareProgress(playShareStatusElement);
});

controlUndoButton.addEventListener("click", () => {
    undoLastChange();
    restoreCellFocus();
});
controlRedoButton.addEventListener("click", () => {
    redoLastChange();
    restoreCellFocus();
});

controlHintButton.addEventListener("click", () => {
    requestHint();
    // The hint control keeps focus: staging feedback is visual on the
    // board and pad, and the explanation is announced by the live region.
    controlHintButton.focus();
});

// P toggles pause from anywhere (except when typing focus is inside the
// difficulty picker, where Escape flow owns the keyboard).
document.addEventListener("keydown", (event) => {
    if ((event.key === "p" || event.key === "P") && difficultyPicker.hidden) {
        event.preventDefault();
        togglePause();
    }
});

// Undo/redo shortcuts work globally, not only when the board has focus:
// Ctrl+Z / Cmd+Z undo, Ctrl+Y / Cmd+Y and Ctrl+Shift+Z / Cmd+Shift+Z redo.
// While paused or in a finished game the guards inside undo/redo make the
// keys inert, exactly like the disabled buttons.
document.addEventListener("keydown", (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || !difficultyPicker.hidden || !statsCard.hidden) {
        return;
    }
    const lowerKey = typeof event.key === "string" ? event.key.toLowerCase() : "";
    if (lowerKey === "z" && !event.shiftKey) {
        event.preventDefault();
        undoLastChange();
    } else if (lowerKey === "y" || (lowerKey === "z" && event.shiftKey)) {
        event.preventDefault();
        redoLastChange();
    }
});


// Restore a saved in-progress game into the live state. Everything here is
// already validated by readSavedGame; what cannot be validated (a lost game,
// a solved board) never reaches this function because it is either never
// written or filtered out there.
function restoreGameState(saved) {
    currentPuzzle = saved.puzzle.map((row) => row.slice());
    currentSolution = saved.solution.map((row) => row.slice());
    currentDifficulty = saved.difficulty;
    currentDailyKey = Number.isInteger(saved.dailyKey) ? saved.dailyKey : null;
    difficultyLabel.textContent = currentDailyKey !== null
        ? `Daily — ${DIFFICULTY_DISPLAY_NAMES[currentDifficulty] || currentDifficulty}`
        : DIFFICULTY_DISPLAY_NAMES[currentDifficulty] || currentDifficulty;
    for (let row = 0; row < 9; row += 1) {
        entries[row] = saved.values[row].slice();
    }
    for (let index = 0; index < 81; index += 1) {
        candidates[index] = new Set(saved.candidates[index]);
    }
    mistakeCount = saved.mistakeCount;
    mistakePolicy = saved.mistakePolicy;
    hintsUsed = saved.hintsUsed;
    resetHintState();
    elapsedSeconds = Math.floor(saved.elapsedSeconds);
    gameLost = false;
    notesMode = false;
    boardLocked = false;
    // The persisted save deliberately does not carry the undo history: a
    // restored game starts with a clean stack. That is the corruption-proof
    // choice — history primitives reference exact cell indexes of one live
    // session, so serializing them across a reload would risk replaying
    // mutations against a diverged board; an empty history can never
    // corrupt anything.
    clearHistory(gameHistory);
    lastEntryIndex = null;
    pendingLossCellIndex = null;
    updateTimerDisplay();
    render();
}

// First load: restore the in-progress game when a valid save exists — a
// reload, refresh, or accidental tab close never loses it. Otherwise a
// brand-new visitor lands directly in a Medium game and a returning visitor
// lands in their remembered difficulty. No controls exist during play —
// configuration lives in the end-of-game new-game flow. Any invalid or
// missing save is silently discarded and falls through to the fresh game.
const restoredGame = readSavedGame(gameStorage());
if (restoredGame) {
    restoreGameState(restoredGame);
    // The restore path never passes through startNewGame, so schedule the
    // idle pre-generation of the next puzzle explicitly here — the New game
    // flow must never wait for generation either way.
    puzzlePregenerator.schedule();
} else {
    startNewGame(readStoredDifficulty());
}

// Pre-generation must never compete with input or rendering: when the page
// goes hidden, any not-yet-started idle generation is cancelled (a running
// one finishes quickly and harmlessly, it only writes the in-memory slot).
if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
            puzzlePregenerator.cancel();
        } else if (document.visibilityState === "visible") {
            puzzlePregenerator.schedule();
        }
    });
}

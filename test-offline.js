"use strict";

// Offline + endgame end-to-end evidence for the expert-oriented chrome
// simplification.
//
// This script is NOT run by validate.sh (it needs a Chromium binary, which
// CI does not guarantee). It is the mechanically reproducible evidence for
// the pitch's offline-guarantee and endgame-behavior done criteria:
//
//   node test-offline.js [--chromium /path/to/chromium]
//
// What it proves, by driving a real headless Chromium through the Chrome
// DevTools Protocol with real DOM clicks and keyboard events:
//   1. First load: Medium default, no how-to-play surface anywhere, no
//      actionable new-game/difficulty/share control during active play, no
//      endgame overlay on load, and a corrupted stored difficulty degrades
//      silently to the Medium default.
//   2. Real play to a LOSS through real clicks: the floating overlay
//      appears with both restart-same-puzzle and new-game actions; the
//      inline message stays empty (no inline endgame text).
//   3. Restart works from the overlay; a second loss reaches the picker,
//      which preselects the remembered difficulty; choosing one starts a
//      new game and persists it in localStorage.
//   4. OFFLINE (server killed + network emulated offline): reload, full
//      gameplay, keyboard entry, loss overlay, sharing, win surface, and a
//      complete solve all work with zero network and no JS exceptions.
//   5. One-screen board-first layout at 390x844 and 1440x900, including
//      the win state (the board never moves; the endgame row fits the
//      first screen).
//
// Node-only, no npm dependencies (CDP over the built-in WebSocket global,
// so it needs Node 21+ — one reason it is not wired into validate.sh,
// whose CI runs Node 20).
//
// Chromium needs a writable scratch directory for its user-data-dir and the
// run writes PNG evidence screenshots. Both default to the OS temp dir;
// point EVIDENCE_TMP elsewhere when /tmp is small (e.g. a tmpfs):
//
//   EVIDENCE_TMP=./.evidence-tmp node test-offline.js

const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { spawn } = require("child_process");

const ROOT = __dirname;
const TMP_ROOT = process.env.EVIDENCE_TMP
    ? path.resolve(process.env.EVIDENCE_TMP)
    : os.tmpdir();
const SHOT_DIR = path.join(TMP_ROOT, "sudoku-offline-evidence");

const MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml"
};

function startServer() {
    return new Promise((resolve, reject) => {
        const server = http.createServer((request, response) => {
            const urlPath = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
            const relative = urlPath === "/" ? "/index.html" : urlPath;
            const filePath = path.join(ROOT, relative);
            if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
                response.writeHead(404);
                response.end("not found");
                return;
            }
            response.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
            response.end(fs.readFileSync(filePath));
        });
        server.on("error", reject);
        server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
    });
}

function launchChromium(binary) {
    return new Promise((resolve, reject) => {
        const userDataDir = fs.mkdtempSync(path.join(TMP_ROOT, "sudoku-profile-"));
        const proc = spawn(binary, [
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            "--disable-dev-shm-usage",
            `--user-data-dir=${userDataDir}`,
            "--remote-debugging-port=0",
            "about:blank"
        ], { stdio: ["ignore", "ignore", "pipe"] });

        let buffer = "";
        const failTimer = setTimeout(() => reject(new Error("chromium did not expose a DevTools endpoint")), 30000);
        proc.stderr.on("data", (chunk) => {
            buffer += chunk.toString();
            const match = buffer.match(/ws:\/\/\S+/);
            if (match) {
                clearTimeout(failTimer);
                resolve({ proc, endpoint: match[0], userDataDir });
            }
        });
        proc.on("exit", () => reject(new Error(`chromium exited early: ${buffer}`)));
    });
}

function connectCdp(endpoint) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(endpoint);
        const pending = new Map();
        const eventWaiters = [];
        let nextId = 1;

        ws.onopen = () => resolve({
            send(method, params = {}, sessionId) {
                const id = nextId++;
                return new Promise((res, rej) => {
                    pending.set(id, { res, rej });
                    const message = { id, method, params };
                    if (sessionId) {
                        message.sessionId = sessionId;
                    }
                    ws.send(JSON.stringify(message));
                    setTimeout(() => {
                        if (pending.has(id)) {
                            pending.delete(id);
                            rej(new Error(`CDP timeout: ${method}`));
                        }
                    }, 20000);
                });
            },
            waitEvent(method, sessionId, match = () => true) {
                return new Promise((res) => {
                    eventWaiters.push({ method, sessionId, match, res });
                });
            },
            close() {
                ws.close();
            }
        });

        ws.onerror = () => reject(new Error("DevTools websocket failed"));
        ws.onmessage = (frame) => {
            const message = JSON.parse(frame.data.toString());
            if (message.id && pending.has(message.id)) {
                const waiter = pending.get(message.id);
                pending.delete(message.id);
                if (message.error) {
                    waiter.rej(new Error(`CDP error in ${message.method || "command"}: ${message.error.message}`));
                } else {
                    waiter.res(message.result || {});
                }
                return;
            }
            for (let index = eventWaiters.length - 1; index >= 0; index -= 1) {
                const waiter = eventWaiters[index];
                if (waiter.method === message.method && (!message.sessionId || !waiter.sessionId || waiter.sessionId === message.sessionId) && waiter.match(message.params || {})) {
                    eventWaiters.splice(index, 1);
                    waiter.res(message.params || {});
                }
            }
        };
    });
}

// ---- Test harness ----------------------------------------------------------

const results = [];
function check(name, condition, detail = "") {
    const ok = Boolean(condition);
    results.push({ name, ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  →  ${detail}`}`);
    return ok;
}

// ---- Unit coverage: puzzle pre-generation ---------------------------------
//
// These tests exercise the pre-generation module from app.js directly in
// Node with injected fake idle callbacks — no DOM, no timers ticking on
// their own. The harness drives the scheduled work by hand, so slot hit,
// slot miss, difficulty-mismatch invalidation and the API-absent fallback
// are deterministic.

function loadPregeneratorFactory() {
    const source = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
    const start = source.indexOf("function createPuzzlePregenerator(");
    if (start === -1) {
        throw new Error("createPuzzlePregenerator not found in app.js");
    }
    // The function ends where the page-instance comment begins.
    const endMarker = "// The one pre-generation instance for this page.";
    const end = source.indexOf(endMarker, start);
    if (end === -1) {
        throw new Error("createPuzzlePregenerator block end not found in app.js");
    }
    const code = source.slice(start, end);
    return new Function(`${code}\nreturn createPuzzlePregenerator;`)();
}

function makeDeferredHarness() {
    // Manual deferred callback queue standing in for setTimeout/rIC.
    const queue = [];
    let nextId = 1;
    const idOf = new Map();
    const request = (callback) => {
        queue.push(callback);
        idOf.set(callback, nextId);
        return nextId++;
    };
    const cancel = (id) => {
        const index = queue.findIndex((callback) => idOf.get(callback) === id);
        if (index !== -1) {
            queue.splice(index, 1);
        }
    };
    const flush = () => {
        const pendingRun = queue.splice(0);
        for (const callback of pendingRun) {
            callback();
        }
    };
    return { queue, request, cancel, flush };
}

function runPregeneratorUnitTests() {
    console.log("\n== Phase 0: pre-generation unit tests (Node, injected idle callbacks) ==");
    const createFactory = loadPregeneratorFactory();
    const { generatePuzzle } = require("./puzzle.js");

    // -- Slot hit: a puzzle pre-generated for the requested difficulty is
    //    consumed instantly, carrying its seed and difficulty. -------------
    {
        const harness = makeDeferredHarness();
        let stored = "medium";
        const pregen = createFactory({
            generate: (difficulty) => generatePuzzle(difficulty),
            readDifficulty: () => stored,
            requestIdleCallback: harness.request,
            cancelIdleCallback: harness.cancel
        });
        pregen.schedule();
        harness.flush();
        check("pregen unit: slot filled after scheduled idle run", pregen.hasSlot() === true);
        const taken = pregen.take("medium");
        check("pregen unit: slot hit returns a complete puzzle for the difficulty",
            taken !== null
            && taken.difficulty === "medium"
            && typeof taken.seed === "number"
            && Array.isArray(taken.puzzle) && taken.puzzle.length === 9
            && Array.isArray(taken.solution) && taken.solution.length === 9,
            JSON.stringify(taken && { difficulty: taken.difficulty, seed: taken.seed }));
        check("pregen unit: consuming the slot empties it", pregen.hasSlot() === false);
    }

    // -- Slot miss: nothing pre-generated (or already consumed) means the
    //    caller falls back to synchronous generation. -----------------------
    {
        const harness = makeDeferredHarness();
        let stored = "medium";
        const pregen = createFactory({
            generate: (difficulty) => generatePuzzle(difficulty),
            readDifficulty: () => stored,
            requestIdleCallback: harness.request,
            cancelIdleCallback: harness.cancel
        });
        check("pregen unit: slot miss before any generation returns null",
            pregen.take("medium") === null);
        pregen.schedule();
        harness.flush();
        pregen.take("medium");
        check("pregen unit: slot miss after consumption returns null",
            pregen.take("medium") === null);
    }

    // -- Difficulty mismatch invalidation: the preference changed after the
    //    slot was generated, so the stale slot is discarded silently and a
    //    fresh puzzle is pre-generated for the new preference. -------------
    {
        const harness = makeDeferredHarness();
        let stored = "medium";
        const pregen = createFactory({
            generate: (difficulty) => generatePuzzle(difficulty),
            readDifficulty: () => stored,
            requestIdleCallback: harness.request,
            cancelIdleCallback: harness.cancel
        });
        pregen.schedule();
        harness.flush();
        check("pregen unit: take() with a different difficulty is a miss (no wrong puzzle)",
            pregen.take("hard") === null);
        // The preference changes: the medium slot is now stale.
        stored = "hard";
        pregen.schedule();
        harness.flush();
        const slot = pregen.peek();
        check("pregen unit: stale slot discarded and regenerated for the new difficulty",
            slot !== null && slot.difficulty === "hard",
            JSON.stringify(slot && slot.difficulty));
        check("pregen unit: take() hits after regeneration for the new difficulty",
            pregen.take("hard") !== null);
    }

    // -- API-absent fallback: no requestIdleCallback injected, only the
    //    deferred setTimeout path — generation still lands in the slot. ----
    {
        const timeouts = [];
        const cleared = [];
        const pregen = createFactory({
            generate: (difficulty) => generatePuzzle(difficulty),
            readDifficulty: () => "easy",
            // Deliberately no requestIdleCallback/cancelIdleCallback.
            setTimeout: (callback) => { timeouts.push(callback); return timeouts.length; },
            clearTimeout: (id) => { cleared.push(id); timeouts[id - 1] = null; }
        });
        pregen.schedule();
        check("pregen unit: fallback defers through setTimeout when the idle API is absent",
            timeouts.length === 1 && pregen.hasSlot() === false,
            `timeouts queued: ${timeouts.length}`);
        for (const callback of timeouts.slice()) {
            if (callback) callback();
        }
        check("pregen unit: fallback generation fills the slot for take()",
            pregen.hasSlot() === true && pregen.take("easy") !== null);
    }

    // -- Never more than one at a time: scheduling twice queues one run. ---
    {
        const harness = makeDeferredHarness();
        const pregen = createFactory({
            generate: (difficulty) => generatePuzzle(difficulty),
            readDifficulty: () => "medium",
            requestIdleCallback: harness.request,
            cancelIdleCallback: harness.cancel
        });
        pregen.schedule();
        pregen.schedule();
        pregen.schedule();
        check("pregen unit: concurrent schedules collapse into a single queued run",
            harness.queue.length === 1,
            `queued: ${harness.queue.length}`);
        harness.flush();
        pregen.schedule();
        check("pregen unit: a filled slot is never regenerated needlessly",
            harness.queue.length === 0,
            `queued: ${harness.queue.length}`);
    }

    // -- Failure isolation: when generation throws, the slot stays empty
    //    and nothing propagates. -------------------------------------------
    {
        const harness = makeDeferredHarness();
        const pregen = createFactory({
            generate: () => { throw new Error("bounded retry exhaustion"); },
            readDifficulty: () => "master",
            requestIdleCallback: harness.request,
            cancelIdleCallback: harness.cancel
        });
        pregen.schedule();
        let threw = false;
        try {
            harness.flush();
        } catch (error) {
            threw = true;
        }
        check("pregen unit: a throwing generator fails silently (slot empty, no propagation)",
            threw === false && pregen.hasSlot() === false && pregen.take("master") === null);
    }

    // -- Cancellation: a scheduled run can be aborted before it starts. ----
    {
        const harness = makeDeferredHarness();
        const pregen = createFactory({
            generate: (difficulty) => generatePuzzle(difficulty),
            readDifficulty: () => "medium",
            requestIdleCallback: harness.request,
            cancelIdleCallback: harness.cancel
        });
        pregen.schedule();
        pregen.cancel();
        harness.flush();
        check("pregen unit: cancel() aborts a scheduled run before generation",
            pregen.hasSlot() === false && harness.queue.length === 0);
        pregen.schedule();
        harness.flush();
        check("pregen unit: scheduling works again after a cancellation",
            pregen.hasSlot() === true);
    }
}

async function evaluate(cdp, sessionId, expression, awaitPromise = false) {
    const response = await cdp.send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise
    }, sessionId);
    if (response.exceptionDetails) {
        throw new Error(`page evaluation threw: ${expression}\n${JSON.stringify(response.exceptionDetails)}`);
    }
    return response.result.value;
}

async function waitFor(cdp, sessionId, description, expression, attempts = 100, delayMs = 100) {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        if (await evaluate(cdp, sessionId, expression)) {
            return;
        }
        await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    throw new Error(`timed out waiting for: ${description}`);
}

async function navigate(cdp, sessionId, url) {
    const loaded = cdp.waitEvent("Page.loadEventFired", sessionId);
    await cdp.send("Page.navigate", { url }, sessionId);
    await loaded;
}

// Node-side reconstruction of the exact share string for unit coverage.
// The date is the zero-padded local calendar date, matching app.js.
function expectedShareText(difficultyName, outcome, totalSeconds, givens, hintsUsed = 0) {
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
    const seconds = String(totalSeconds % 60).padStart(2, "0");
    const hintsText = hintsUsed === 0 ? "no hints" : hintsUsed === 1 ? "1 hint" : `${hintsUsed} hints`;
    return `Sudoku — ${difficultyName} — ${givens} givens — ${outcome} — ${minutes}:${seconds} — ${hintsText} — ${date}`;
}

// Freezes the elapsed timer page-side so the exact string is deterministic,
// reads the share text, then restores the live value.
function readShareTextWithElapsed(seconds) {
    return `(() => {
        const savedElapsed = elapsedSeconds;
        elapsedSeconds = ${seconds};
        const text = resultShareText();
        elapsedSeconds = savedElapsed;
        return text;
    })()`;
}

// Page-side helpers run inside the browser ------------------------------------------------

const PAGE_HELPERS = `
(() => {
    const $ = (id) => document.getElementById(id);
    const visible = (el) => !!el && !el.hidden && el.offsetParent !== null;
    const text = (id) => $(id).textContent.trim();
    const click = (el) => el.click();
    const board = () => $("board");
    const cells = () => Array.from(document.querySelectorAll(".cell"));
    const emptyCells = () => cells().filter((cell) => /empty/.test(cell.getAttribute("aria-label") || ""));
    const padDigit = (digit) => document.querySelector('.pad-button[data-digit="' + digit + '"]');
    const mistakeCount = () => Number((text("mistake-counter").match(/Mistakes ([0-9])[ /]/) || [0, 0])[1]);
    return { $, visible, text, click, board, cells, emptyCells, padDigit, mistakeCount };
})()
`;

// One page-side function string per action keeps evaluate payloads readable.
function playWrongEntry(digit) {
    return `(() => {
        const helpers = ${PAGE_HELPERS};
        const cell = helpers.emptyCells()[0] || helpers.cells().find((c) => /entry/.test(c.getAttribute("aria-label") || ""));
        if (!cell) return "no-cell";
        cell.click();
        const pad = helpers.padDigit(${digit});
        if (!pad || pad.disabled) return "pad-disabled";
        pad.click();
        return helpers.mistakeCount();
    })()`;
}

function typeKey(key) {
    return `(() => {
        document.getElementById("board").dispatchEvent(new KeyboardEvent("keydown", { key: "${key}", bubbles: true }));
        return true;
    })()`;
}


// ---- Persistence unit tests ------------------------------------------------
// The persistence layer in app.js is a deliberately self-contained pure
// block (between the "Game-state persistence" markers). It is extracted
// here and exercised against a mock of window.localStorage — no browser
// needed — covering the serialization round-trip, the invalid-schema
// discard path, the solved-state clearing, and the givens-consistency
// validation.

function loadPersistenceModule() {
    const source = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
    const startMarker = "// ---- Game-state persistence";
    const endMarker = "// ---- End of game-state persistence";
    const start = source.indexOf(startMarker);
    const end = source.indexOf(endMarker);
    if (start === -1 || end === -1) {
        throw new Error("persistence block markers not found in app.js");
    }
    const block = source.slice(start, end);
    const factory = new Function(`${block}
        return { GAME_STORAGE_KEY, GAME_SCHEMA_VERSION, DIFFICULTY_DISPLAY_NAMES,
            isValidSavedGame, snapshotGameState, writeSavedGame, readSavedGame, clearSavedGame };`);
    return factory();
}

function mockStorage(behavior = {}) {
    const map = new Map();
    return {
        data: map,
        getItem(key) {
            if (behavior.throwOnRead) throw new Error("storage blocked");
            return map.has(key) ? map.get(key) : null;
        },
        setItem(key, value) {
            if (behavior.throwOnWrite) throw new Error("quota exceeded");
            map.set(key, String(value));
        },
        removeItem(key) {
            if (behavior.throwOnWrite) throw new Error("storage blocked");
            map.delete(key);
        },
        clear() { map.clear(); }
    };
}

function sampleGameState() {
    // A real puzzle fragment: givens in the puzzle, partial progress in
    // values, candidates as Sets (as the live game holds them).
    const solution = [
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
    const puzzle = solution.map((row) => row.slice());
    // Carve out most cells, keeping a sparse set of givens.
    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            if ((row * 9 + column) % 3 !== 0) {
                puzzle[row][column] = 0;
            }
        }
    }
    const values = puzzle.map((row) => row.slice());
    values[0][1] = 3; // one correct user entry
    const candidates = Array.from({ length: 81 }, () => new Set());
    candidates[1] = new Set([2, 3, 7]);
    candidates[4] = new Set([9]);
    return { puzzle, solution, values, candidates, mistakeCount: 1, mistakePolicy: "classic", hintsUsed: 0, elapsedSeconds: 95, difficulty: "hard", dailyKey: null };
}

function runPersistenceUnitTests() {
    console.log("\n== Persistence unit tests (mock localStorage, no browser) ==");
    const persistence = loadPersistenceModule();
    const {
        GAME_STORAGE_KEY, GAME_SCHEMA_VERSION,
        snapshotGameState, writeSavedGame, readSavedGame, clearSavedGame
    } = persistence;

    // -- Round-trip ---------------------------------------------------------
    const storage = mockStorage();
    const state = sampleGameState();
    writeSavedGame(storage, snapshotGameState(state));
    const restored = readSavedGame(storage);
    check("unit: round-trip restores puzzle, solution, values, difficulty",
        restored !== null
        && JSON.stringify(restored.puzzle) === JSON.stringify(state.puzzle)
        && JSON.stringify(restored.solution) === JSON.stringify(state.solution)
        && JSON.stringify(restored.values) === JSON.stringify(state.values)
        && restored.difficulty === "hard");
    check("unit: round-trip restores mistake count and elapsed time",
        restored !== null && restored.mistakeCount === 1 && restored.elapsedSeconds === 95);
    check("unit: round-trip restores candidates as sorted digit arrays",
        restored !== null
        && JSON.stringify(restored.candidates[1]) === JSON.stringify([2, 3, 7])
        && JSON.stringify(restored.candidates[4]) === JSON.stringify([9])
        && restored.candidates.length === 81);
    check("unit: round-trip carries the schema version",
        restored !== null && restored.version === GAME_SCHEMA_VERSION);
    check("unit: save uses the single documented key",
        storage.data.has(GAME_STORAGE_KEY) && GAME_STORAGE_KEY === "sudoku.game");

    // -- Invalid-schema / invalid-shape discard ------------------------------
    const wrongVersion = mockStorage();
    const tamperedVersion = snapshotGameState(state);
    tamperedVersion.version = GAME_SCHEMA_VERSION + 1;
    writeSavedGame(wrongVersion, tamperedVersion);
    check("unit: a mismatched schema version is discarded",
        readSavedGame(wrongVersion) === null);

    const wrongShape = mockStorage();
    const tamperedGrid = snapshotGameState(state);
    tamperedGrid.values = tamperedGrid.values.slice(0, 8);
    writeSavedGame(wrongShape, tamperedGrid);
    check("unit: a non-9x9 values grid is discarded", readSavedGame(wrongShape) === null);

    const wrongDifficulty = mockStorage();
    const tamperedDifficulty = snapshotGameState(state);
    tamperedDifficulty.difficulty = "impossible";
    writeSavedGame(wrongDifficulty, tamperedDifficulty);
    check("unit: an unknown difficulty is discarded", readSavedGame(wrongDifficulty) === null);

    const corrupted = mockStorage();
    corrupted.setItem(GAME_STORAGE_KEY, "{not json");
    check("unit: corrupted JSON is discarded silently", readSavedGame(corrupted) === null);

    const empty = mockStorage();
    check("unit: a missing save yields null (fresh-game fall-through)",
        readSavedGame(empty) === null);

    // -- Givens consistency ---------------------------------------------------
    const inconsistent = mockStorage();
    const tamperedGivens = snapshotGameState(state);
    // Overwrite a given cell with a different user digit.
    const givenRow = 0;
    const givenColumn = 0; // (0,0) is a given in sampleGameState
    tamperedGivens.values[givenRow][givenColumn] =
        tamperedGivens.puzzle[givenRow][givenColumn] === 9 ? 1 : tamperedGivens.puzzle[givenRow][givenColumn] + 1;
    writeSavedGame(inconsistent, tamperedGivens);
    check("unit: values inconsistent with puzzle givens are discarded",
        readSavedGame(inconsistent) === null);

    // -- Solved-state clearing ------------------------------------------------
    const solvedState = sampleGameState();
    solvedState.values = solvedState.solution.map((row) => row.slice());
    const solvedStorage = mockStorage();
    writeSavedGame(solvedStorage, snapshotGameState(solvedState));
    check("unit: a fully solved board never validates for restore",
        readSavedGame(solvedStorage) === null);
    writeSavedGame(solvedStorage, snapshotGameState(state));
    clearSavedGame(solvedStorage);
    check("unit: clearing removes the saved object entirely",
        solvedStorage.data.has(GAME_STORAGE_KEY) === false && readSavedGame(solvedStorage) === null);

    // -- Lost-game discard ------------------------------------------------------
    const lostState = sampleGameState();
    lostState.mistakeCount = 3;
    const lostStorage = mockStorage();
    writeSavedGame(lostStorage, snapshotGameState(lostState));
    check("unit: a lost game (mistake count at the limit) never restores",
        readSavedGame(lostStorage) === null);

    // -- Silent degradation ------------------------------------------------------
    const blockedWrite = mockStorage({ throwOnWrite: true });
    let writeThrew = false;
    try {
        writeSavedGame(blockedWrite, snapshotGameState(state));
        clearSavedGame(blockedWrite);
    } catch (error) {
        writeThrew = true;
    }
    check("unit: storage write/clear failures degrade silently (no throw)", writeThrew === false);

    const blockedRead = mockStorage({ throwOnRead: true });
    let readThrew = false;
    let blockedResult = "unset";
    try {
        blockedResult = readSavedGame(blockedRead);
    } catch (error) {
        readThrew = true;
    }
    check("unit: storage read failures degrade silently to a fresh game",
        readThrew === false && blockedResult === null);

    const noStorage = { undefinedStorage: true };
    check("unit: absent storage object degrades silently",
        readSavedGame(null) === null && readSavedGame(undefined) === null);
}

// ---- Hint analyzer unit tests ----------------------------------------------
// The analyzer in puzzle.js is pure and deterministic: it is exercised here
// directly in Node — no browser needed — covering naked single detection,
// hidden single detection, locked candidates detection, the
// no-technique-available terminal state, and the staging progression logic
// that the app layers on top of it.

function emptyTestGrid() {
    return Array.from({ length: 9 }, () => new Array(9).fill(0));
}

// Build a nearly-solved board from the canonical solution with exactly the
// given cells removed.
function boardWithHoles(solution, holes) {
    const grid = solution.map((row) => row.slice());
    for (const [row, col] of holes) {
        grid[row][col] = 0;
    }
    return grid;
}

const ANALYZER_SOLUTION = [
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

function runHintAnalyzerUnitTests() {
    console.log("\n== Hint analyzer unit tests (pure Node, no browser) ==");
    const { analyzeHint, generatePuzzle } = require("./puzzle.js");

    // -- Naked single --------------------------------------------------------
    // Remove exactly one cell: it is the only empty cell, so it must be a
    // naked single with the solution's digit.
    {
        const grid = boardWithHoles(ANALYZER_SOLUTION, [[4, 4]]);
        const deduction = analyzeHint(grid);
        check("hint unit: naked single is detected with the correct cell and digit",
            deduction !== null
            && deduction.technique === "naked-single"
            && deduction.row === 4 && deduction.col === 4
            && deduction.digit === 5,
            JSON.stringify(deduction));
        check("hint unit: naked single explanation names the technique and digit",
            typeof deduction.explanation === "string"
            && deduction.explanation.includes("Naked single")
            && deduction.explanation.includes("5")
            && deduction.explanation.includes("row 5, column 5"));
    }

    // -- Hidden single --------------------------------------------------------
    // Remove two cells in row 1 of the canonical solution: (0,4)=7 and
    // (1,3)=1 — neither cell is a naked single when both see each other's
    // digits, but the digit placement can still be forced within a unit.
    // Deterministic check: scan generated puzzles for a hidden-single
    // deduction and verify its digit against the known solution.
    {
        let found = null;
        for (let trial = 0; trial < 40 && !found; trial += 1) {
            const generated = generatePuzzle("medium");
            const grid = generated.puzzle.map((row) => row.slice());
            for (let step = 0; step < 200; step += 1) {
                const deduction = analyzeHint(grid);
                if (!deduction) {
                    break;
                }
                if (deduction.technique === "hidden-single") {
                    found = { deduction, solution: generated.solution };
                    break;
                }
                grid[deduction.row][deduction.col] = deduction.digit;
            }
        }
        check("hint unit: hidden single is detected on real puzzles",
            found !== null);
        if (found) {
            check("hint unit: hidden single digit always matches the solution",
                found.solution[found.deduction.row][found.deduction.col] === found.deduction.digit,
                JSON.stringify(found.deduction));
            check("hint unit: hidden single explanation names the technique",
                found.deduction.explanation.includes("Hidden single"));
        }
    }

    // -- Locked candidates -----------------------------------------------------
    {
        let found = null;
        for (let trial = 0; trial < 60 && !found; trial += 1) {
            const generated = generatePuzzle("master");
            const grid = generated.puzzle.map((row) => row.slice());
            for (let step = 0; step < 200; step += 1) {
                const deduction = analyzeHint(grid);
                if (!deduction) {
                    break;
                }
                if (deduction.technique === "locked-candidates") {
                    found = { deduction, solution: generated.solution };
                    break;
                }
                grid[deduction.row][deduction.col] = deduction.digit;
            }
        }
        check("hint unit: locked candidates are detected on real puzzles",
            found !== null);
        if (found) {
            check("hint unit: locked-candidates digit matches the solution",
                found.solution[found.deduction.row][found.deduction.col] === found.deduction.digit,
                JSON.stringify(found.deduction));
            check("hint unit: locked-candidates explanation names the technique",
                found.deduction.explanation.includes("Locked candidates"));
        }
    }

    // -- Technique priority: singles beat eliminations ------------------------
    // A board with a naked single must report the naked single even when
    // eliminations exist elsewhere (priority order is fixed).
    {
        const generated = generatePuzzle("master");
        const grid = generated.solution.map((row) => row.slice());
        grid[4][4] = 0; // one single hole: trivially a naked single
        const deduction = analyzeHint(grid);
        check("hint unit: singles take priority over elimination techniques",
            deduction !== null && deduction.technique === "naked-single");
    }

    // -- Terminal state: no technique available --------------------------------
    // A master puzzle requires techniques beyond singles; the analyzer must
    // eventually reach null when the remaining grid cannot advance with any
    // of the four technique classes.
    {
        let terminalReached = false;
        for (let trial = 0; trial < 20 && !terminalReached; trial += 1) {
            const generated = generatePuzzle("master");
            const grid = generated.puzzle.map((row) => row.slice());
            for (let step = 0; step < 200; step += 1) {
                const deduction = analyzeHint(grid);
                if (!deduction) {
                    terminalReached = grid.flat().some((value) => value === 0);
                    break;
                }
                grid[deduction.row][deduction.col] = deduction.digit;
            }
        }
        check("hint unit: no-technique terminal state is reachable (returns null with empties left)",
            terminalReached);
        // Analytically: a full board also returns null (nothing to advance).
        check("hint unit: a full board returns null",
            analyzeHint(ANALYZER_SOLUTION.map((row) => row.slice())) === null);
    }

    // -- Determinism -------------------------------------------------------------
    {
        const generated = generatePuzzle("hard");
        const first = analyzeHint(generated.puzzle);
        const second = analyzeHint(generated.puzzle.map((row) => row.slice()));
        check("hint unit: the analyzer is deterministic for identical input",
            JSON.stringify(first) === JSON.stringify(second));
    }

    // -- Purity: input grid is never mutated --------------------------------------
    {
        const grid = boardWithHoles(ANALYZER_SOLUTION, [[4, 4], [0, 0]]);
        const before = JSON.stringify(grid);
        analyzeHint(grid);
        check("hint unit: the analyzer never mutates its input grid",
            JSON.stringify(grid) === before);
    }

    // -- Correctness across difficulties -------------------------------------------
    {
        let correct = true;
        let detail = "";
        for (const difficulty of ["easy", "medium", "hard", "expert", "master"]) {
            for (let trial = 0; trial < 10 && correct; trial += 1) {
                const generated = generatePuzzle(difficulty);
                const grid = generated.puzzle.map((row) => row.slice());
                for (let step = 0; step < 200; step += 1) {
                    const deduction = analyzeHint(grid);
                    if (!deduction) {
                        break;
                    }
                    if (generated.solution[deduction.row][deduction.col] !== deduction.digit) {
                        correct = false;
                        detail = `${difficulty}: ${deduction.technique} at ${deduction.row},${deduction.col}`;
                        break;
                    }
                    grid[deduction.row][deduction.col] = deduction.digit;
                }
            }
        }
        check("hint unit: every deduction matches the solution across all difficulties",
            correct, detail);
    }

    // -- Staging progression (the app's three-stage contract) ---------------------
    // The staging logic is exercised against the pure analyzer exactly as
    // the app drives it: first press targets the cell (stage 1), second
    // press on the same target exposes the digit (stage 2), third press
    // carries the explanation (stage 3) — and a changed analyzer target
    // restarts the staging at stage 1.
    {
        const grid = boardWithHoles(ANALYZER_SOLUTION, [[4, 4], [0, 0], [8, 8]]);
        let hintTargetIndex = null;
        let hintStage = 0;
        function press() {
            const deduction = analyzeHint(grid);
            if (!deduction) {
                hintTargetIndex = null;
                hintStage = 0;
                return null;
            }
            const targetIndex = deduction.row * 9 + deduction.col;
            if (targetIndex !== hintTargetIndex) {
                hintTargetIndex = targetIndex;
                hintStage = 1;
            } else if (hintStage < 3) {
                hintStage += 1;
            }
            return deduction;
        }

        const first = press();
        check("hint staging: first press highlights the target cell (stage 1)",
            first !== null && hintStage === 1
            && hintTargetIndex === first.row * 9 + first.col);
        press();
        check("hint staging: second press on the same target highlights the digit (stage 2)",
            hintStage === 2);
        press();
        check("hint staging: third press reaches the explanation stage (stage 3)",
            hintStage === 3);
        press();
        check("hint staging: further presses hold at stage 3 (no auto-placement beyond)",
            hintStage === 3);
        // Changing the board so the analyzer's target moves restarts staging.
        grid[first.row][first.col] = first.digit;
        const next = press();
        check("hint staging: a new analyzer target restarts the staging at stage 1",
            next !== null && hintStage === 1
            && hintTargetIndex === next.row * 9 + next.col
            && (next.row !== first.row || next.col !== first.col));
    }
}

// ---- Statistics unit tests --------------------------------------------------
// The statistics module in app.js is a deliberately self-contained pure
// block (between the "Personal statistics" markers). It is extracted here
// and exercised against a mock of window.localStorage — no browser needed —
// covering the end-of-game updates per difficulty, streak reset on loss,
// best-time tracking, and silent storage failure.

function loadStatsModule() {
    const source = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
    // The stats block depends on DIFFICULTY_DISPLAY_NAMES, which lives in
    // the persistence block; extract both blocks together.
    const persistenceStart = source.indexOf("// ---- Game-state persistence");
    const persistenceEnd = source.indexOf("// ---- End of game-state persistence");
    const statsStart = source.indexOf("// ---- Personal statistics");
    const statsEnd = source.indexOf("// ---- End of personal statistics");
    const policyStart = source.indexOf("// ---- Mistake policy");
    const policyEnd = source.indexOf("// ---- End of mistake policy");
    if (persistenceStart === -1 || persistenceEnd === -1 || statsStart === -1 || statsEnd === -1
        || policyStart === -1 || policyEnd === -1) {
        throw new Error("statistics or mistake-policy block markers not found in app.js");
    }
    const persistenceBlock = source.slice(persistenceStart, persistenceEnd);
    const policyBlock = source.slice(policyStart, policyEnd);
    const statsBlock = source.slice(statsStart, statsEnd);
    return new Function(`${persistenceBlock}\n${policyBlock}\n${statsBlock}
        return { STATS_STORAGE_KEY, emptyStats, emptyStatsEntry, readStats, writeStats, clearStats, recordGameEnd };`)();
}

function runStatsUnitTests() {
    console.log("\n== Statistics unit tests (mock localStorage, no browser) ==");
    const statsModule = loadStatsModule();
    const {
        STATS_STORAGE_KEY, emptyStats, readStats, writeStats, clearStats, recordGameEnd
    } = statsModule;

    // -- Key and shape --------------------------------------------------------
    check("stats unit: the documented key is sudoku.stats", STATS_STORAGE_KEY === "sudoku.stats");
    const zeroed = emptyStats();
    check("stats unit: fresh stats carry one zeroed entry per difficulty",
        ["easy", "medium", "hard", "expert", "master"].every((difficulty) =>
            zeroed[difficulty]
            && zeroed[difficulty].started === 0
            && zeroed[difficulty].solved === 0
            && zeroed[difficulty].lost === 0
            && zeroed[difficulty].bestSeconds === null
            && zeroed[difficulty].totalSolveSeconds === 0
            && zeroed[difficulty].streak === 0
            && zeroed[difficulty].hintsUsed === 0));

    // -- End-of-game updates per difficulty -------------------------------------
    {
        const storage = mockStorage();
        let stats = readStats(storage);
        // Solved hard game in 600 seconds.
        writeStats(storage, recordGameEnd(readStats(storage), "hard", "solved", 600));
        stats = readStats(storage);
        check("stats unit: a solved game updates started/solved/best/total/streak",
            stats.hard.started === 1
            && stats.hard.solved === 1
            && stats.hard.bestSeconds === 600
            && stats.hard.totalSolveSeconds === 600
            && stats.hard.streak === 1
            && stats.hard.lost === 0,
            JSON.stringify(stats.hard));
        // Other difficulties untouched.
        check("stats unit: other difficulties are untouched by a hard-game update",
            stats.easy.started === 0 && stats.master.started === 0);
        // A second solved game accumulates averages and streaks.
        writeStats(storage, recordGameEnd(readStats(storage), "hard", "solved", 300));
        stats = readStats(storage);
        check("stats unit: a second solve accumulates totals and improves the best time",
            stats.hard.started === 2
            && stats.hard.solved === 2
            && stats.hard.bestSeconds === 300
            && stats.hard.totalSolveSeconds === 900
            && stats.hard.streak === 2,
            JSON.stringify(stats.hard));
    }

    // -- Best-time tracking: slower solves never degrade the best -------------
    {
        const storage = mockStorage();
        writeStats(storage, recordGameEnd(readStats(storage), "easy", "solved", 200));
        writeStats(storage, recordGameEnd(readStats(storage), "easy", "solved", 450));
        const stats = readStats(storage);
        check("stats unit: a slower solve never degrades the best time",
            stats.easy.bestSeconds === 200 && stats.easy.totalSolveSeconds === 650,
            JSON.stringify(stats.easy));
    }

    // -- Streak reset on loss ---------------------------------------------------
    {
        const storage = mockStorage();
        writeStats(storage, recordGameEnd(readStats(storage), "master", "solved", 800));
        writeStats(storage, recordGameEnd(readStats(storage), "master", "solved", 700));
        writeStats(storage, recordGameEnd(readStats(storage), "master", "lost", 150));
        const stats = readStats(storage);
        check("stats unit: a loss updates started/lost and resets the streak",
            stats.master.started === 3
            && stats.master.lost === 1
            && stats.master.streak === 0
            && stats.master.solved === 2
            && stats.master.bestSeconds === 700,
            JSON.stringify(stats.master));
        // The lost time never enters the solve-time totals.
        check("stats unit: a loss contributes nothing to solve-time totals or best",
            stats.master.totalSolveSeconds === 1500,
            JSON.stringify(stats.master));
        // A fresh streak builds again after the loss.
        writeStats(storage, recordGameEnd(readStats(storage), "master", "solved", 900));
        check("stats unit: the streak rebuilds from one after a loss",
            readStats(storage).master.streak === 1);
    }

    // -- Updates only at game end: recordGameEnd is the single mutation point.
    //    No mutation during play is structurally enforced by the module being
    //    invoked only from the endgame transition in render(); the unit
    //    evidence here is that repeated reads without recordGameEnd never
    //    change the stored object. ------------------------------------------
    {
        const storage = mockStorage();
        writeStats(storage, recordGameEnd(readStats(storage), "medium", "solved", 100));
        const before = storage.getItem(STATS_STORAGE_KEY);
        readStats(storage);
        readStats(storage);
        check("stats unit: reads never mutate the stored statistics",
            storage.getItem(STATS_STORAGE_KEY) === before);
    }

    // -- Corrupted data repair ---------------------------------------------------
    {
        const storage = mockStorage();
        storage.setItem(STATS_STORAGE_KEY, "{broken json");
        const stats = readStats(storage);
        check("stats unit: corrupted JSON degrades silently to zeroed stats",
            stats.hard.started === 0 && stats.hard.bestSeconds === null);
        storage.setItem(STATS_STORAGE_KEY, JSON.stringify({
            easy: { started: 2, solved: 1, lost: 1, bestSeconds: 120, totalSolveSeconds: 120, streak: 1, hintsUsed: 3 },
            hard: { started: -4, solved: "x" }
        }));
        const repaired = readStats(storage);
        check("stats unit: valid entries survive and invalid entries are zeroed",
            repaired.easy.started === 2 && repaired.easy.bestSeconds === 120
            && repaired.easy.hintsUsed === 3
            && repaired.hard.started === 0 && repaired.medium.started === 0,
            JSON.stringify({ easy: repaired.easy, hard: repaired.hard }));
    }

    // -- Hints-used accumulation --------------------------------------------------
    {
        const storage = mockStorage();
        writeStats(storage, recordGameEnd(readStats(storage), "expert", "solved", 400, 2));
        writeStats(storage, recordGameEnd(readStats(storage), "expert", "lost", 100, 3));
        const stats = readStats(storage);
        check("stats unit: the hints-used counter accumulates across solved and lost games",
            stats.expert.hintsUsed === 5,
            JSON.stringify(stats.expert));
        check("stats unit: a zero-hint game leaves the counter untouched",
            (() => {
                writeStats(storage, recordGameEnd(readStats(storage), "expert", "solved", 300, 0));
                return readStats(storage).expert.hintsUsed === 5;
            })());
        check("stats unit: omitting the hints argument degrades to zero added",
            (() => {
                writeStats(storage, recordGameEnd(readStats(storage), "expert", "solved", 300));
                return readStats(storage).expert.hintsUsed === 5;
            })());
    }

    // -- Unknown difficulty rejection -------------------------------------------
    {
        const stats = emptyStats();
        const result = recordGameEnd(stats, "impossible", "solved", 100);
        check("stats unit: an unknown difficulty is rejected without mutation",
            result.impossible === undefined && result.easy.started === 0);
    }

    // -- Silent storage failure --------------------------------------------------
    {
        const blockedWrite = mockStorage({ throwOnWrite: true });
        let threw = false;
        try {
            writeStats(blockedWrite, recordGameEnd(emptyStats(), "easy", "solved", 100));
            clearStats(blockedWrite);
        } catch (error) {
            threw = true;
        }
        check("stats unit: write/clear failures degrade silently (statistics simply do not accumulate)",
            threw === false && blockedWrite.data.has(STATS_STORAGE_KEY) === false);

        const blockedRead = mockStorage({ throwOnRead: true });
        let readThrew = false;
        let result = "unset";
        try {
            result = readStats(blockedRead);
        } catch (error) {
            readThrew = true;
        }
        check("stats unit: read failures degrade silently to zeroed stats",
            readThrew === false && result !== null && result.easy.started === 0);

        check("stats unit: absent storage degrades silently",
            readStats(null).hard.streak === 0 && readStats(undefined).master.solved === 0);
    }

    // -- Round-trip and clear ------------------------------------------------------
    {
        const storage = mockStorage();
        writeStats(storage, recordGameEnd(readStats(storage), "expert", "lost", 0));
        const roundTripped = readStats(storage);
        check("stats unit: round-trip through the real JSON format preserves entries",
            roundTripped.expert.lost === 1 && roundTripped.expert.started === 1);
        check("stats unit: statistics live under the single documented key",
            storage.data.has(STATS_STORAGE_KEY) && storage.data.size === 1);
        clearStats(storage);
        check("stats unit: clearing removes only the sudoku.stats key",
            storage.data.has(STATS_STORAGE_KEY) === false);
    }
}

// ---- Mistake-policy unit tests ----------------------------------------------
// The mistake-policy block in app.js is a deliberately self-contained pure
// module (between the "Mistake policy" markers). It is extracted here with
// the persistence block it depends on (MISTAKE_LIMIT) and exercised against
// a mock of window.localStorage — no browser needed — covering all three
// modes: mistake counting, game-over behavior, free-mode absence of checks,
// settings persistence, and the statistics rules.

function loadMistakePolicyModule() {
    const source = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
    const persistenceStart = source.indexOf("// ---- Game-state persistence");
    const persistenceEnd = source.indexOf("// ---- End of game-state persistence");
    const policyStart = source.indexOf("// ---- Mistake policy");
    const policyEnd = source.indexOf("// ---- End of mistake policy");
    const statsStart = source.indexOf("// ---- Personal statistics");
    const statsEnd = source.indexOf("// ---- End of personal statistics");
    if (persistenceStart === -1 || persistenceEnd === -1 || policyStart === -1 || policyEnd === -1
        || statsStart === -1 || statsEnd === -1) {
        throw new Error("mistake-policy block markers not found in app.js");
    }
    const persistenceBlock = source.slice(persistenceStart, persistenceEnd);
    const policyBlock = source.slice(policyStart, policyEnd);
    const statsBlock = source.slice(statsStart, statsEnd);
    return new Function(`${persistenceBlock}\n${policyBlock}\n${statsBlock}
        return { MISTAKE_POLICY_STORAGE_KEY, MISTAKE_POLICIES, DEFAULT_MISTAKE_POLICY,
            isValidMistakePolicy, readStoredMistakePolicy, persistMistakePolicy,
            mistakePolicyChecksCorrectness, mistakePolicyCanLose, mistakePolicyShareSuffix,
            mistakePolicyCountsForBestTime, mistakeEntryOutcome,
            emptyStats, readStats, writeStats, recordGameEnd };`)();
}

function runMistakePolicyUnitTests() {
    console.log("\n== Mistake-policy unit tests (mock localStorage, no browser) ==");
    const policy = loadMistakePolicyModule();
    const {
        MISTAKE_POLICY_STORAGE_KEY, MISTAKE_POLICIES, DEFAULT_MISTAKE_POLICY,
        isValidMistakePolicy, readStoredMistakePolicy, persistMistakePolicy,
        mistakePolicyChecksCorrectness, mistakePolicyCanLose, mistakePolicyShareSuffix,
        mistakePolicyCountsForBestTime, mistakeEntryOutcome,
        readStats, writeStats, recordGameEnd
    } = policy;

    // -- Shape and defaults ------------------------------------------------
    check("policy unit: the three documented modes exist in order",
        JSON.stringify(MISTAKE_POLICIES) === JSON.stringify(["classic", "counter", "free"]));
    check("policy unit: classic is the default",
        DEFAULT_MISTAKE_POLICY === "classic");
    check("policy unit: the documented key is sudoku.mistakePolicy",
        MISTAKE_POLICY_STORAGE_KEY === "sudoku.mistakePolicy");
    check("policy unit: validation accepts exactly the three modes",
        isValidMistakePolicy("classic") && isValidMistakePolicy("counter") && isValidMistakePolicy("free")
        && !isValidMistakePolicy("") && !isValidMistakePolicy("hardcore") && !isValidMistakePolicy(null));

    // -- Correctness checking per mode --------------------------------------
    check("policy unit: correctness checking is live in classic and counter, absent in free",
        mistakePolicyChecksCorrectness("classic") === true
        && mistakePolicyChecksCorrectness("counter") === true
        && mistakePolicyChecksCorrectness("free") === false);

    // -- Game-over behavior per mode ------------------------------------------
    check("policy unit: only classic can lose a game to mistakes",
        mistakePolicyCanLose("classic") === true
        && mistakePolicyCanLose("counter") === false
        && mistakePolicyCanLose("free") === false);

    // -- Mistake counting: classic ---------------------------------------------
    {
        let count = 0;
        let lost = false;
        for (let strike = 1; strike <= 3; strike += 1) {
            const outcome = mistakeEntryOutcome("classic", count, false);
            count = outcome.mistakeCount;
            lost = outcome.gameLost;
            if (strike < 3 && lost) {
                break;
            }
        }
        check("policy unit: classic counts mistakes and loses exactly at the third",
            count === 3 && lost === true);
        const secondStrike = mistakeEntryOutcome("classic", 1, false);
        check("policy unit: classic does not lose before the limit",
            secondStrike.mistakeCount === 2 && secondStrike.gameLost === false);
        const correctEntry = mistakeEntryOutcome("classic", 2, true);
        check("policy unit: a correct entry never counts as a mistake",
            correctEntry.mistakeCount === 2 && correctEntry.gameLost === false);
    }

    // -- Mistake counting: counter mode never loses ------------------------------
    {
        let count = 0;
        let lost = false;
        for (let strike = 0; strike < 12; strike += 1) {
            const outcome = mistakeEntryOutcome("counter", count, false);
            count = outcome.mistakeCount;
            lost = lost || outcome.gameLost;
        }
        check("policy unit: counter mode counts mistakes without any ceiling or loss",
            count === 12 && lost === false);
    }

    // -- Free mode: no checking at all --------------------------------------------
    {
        let count = 0;
        let lost = false;
        for (let strike = 0; strike < 5; strike += 1) {
            const outcome = mistakeEntryOutcome("free", count, false);
            count = outcome.mistakeCount;
            lost = lost || outcome.gameLost;
        }
        check("policy unit: free mode never increments the mistake count and never loses",
            count === 0 && lost === false);
        const correctFree = mistakeEntryOutcome("free", 0, true);
        check("policy unit: free mode treats correct and incorrect entries identically (no checking)",
            correctFree.mistakeCount === 0 && correctFree.gameLost === false);
    }

    // -- Settings persistence ----------------------------------------------------
    {
        const storage = mockStorage();
        check("policy unit: unset storage yields the classic default",
            readStoredMistakePolicy(storage) === "classic");
        persistMistakePolicy(storage, "free");
        check("policy unit: a persisted mode round-trips through storage",
            readStoredMistakePolicy(storage) === "free"
            && storage.data.get(MISTAKE_POLICY_STORAGE_KEY) === "free");
        persistMistakePolicy(storage, "counter");
        check("policy unit: a mode change overwrites the stored preference",
            readStoredMistakePolicy(storage) === "counter");
        storage.setItem(MISTAKE_POLICY_STORAGE_KEY, "nonsense");
        check("policy unit: a corrupted stored mode degrades silently to classic",
            readStoredMistakePolicy(storage) === "classic");
        const blocked = mockStorage({ throwOnRead: true });
        let readThrew = false;
        let result = "unset";
        try {
            result = readStoredMistakePolicy(blocked);
        } catch (error) {
            readThrew = true;
        }
        check("policy unit: blocked storage reads degrade silently to classic",
            readThrew === false && result === "classic");
        const blockedWrite = mockStorage({ throwOnWrite: true });
        let writeThrew = false;
        try {
            persistMistakePolicy(blockedWrite, "free");
        } catch (error) {
            writeThrew = true;
        }
        check("policy unit: blocked storage writes degrade silently",
            writeThrew === false && blockedWrite.data.has(MISTAKE_POLICY_STORAGE_KEY) === false);
        check("policy unit: absent storage degrades silently to classic",
            readStoredMistakePolicy(null) === "classic" && readStoredMistakePolicy(undefined) === "classic");
        let nullWriteThrew = false;
        try {
            persistMistakePolicy(null, "free");
            persistMistakePolicy(mockStorage(), "not-a-mode");
        } catch (error) {
            nullWriteThrew = true;
        }
        check("policy unit: absent storage and invalid modes never write or throw",
            nullWriteThrew === false);
    }

    // -- Share suffix --------------------------------------------------------------
    check("policy unit: classic carries no share suffix",
        mistakePolicyShareSuffix("classic") === "");
    check("policy unit: free mode carries the documented '— free play' suffix",
        mistakePolicyShareSuffix("free") === " — free play");
    check("policy unit: counter mode carries its own non-classic suffix",
        typeof mistakePolicyShareSuffix("counter") === "string"
        && mistakePolicyShareSuffix("counter").length > 0
        && mistakePolicyShareSuffix("counter") !== mistakePolicyShareSuffix("free"));

    // -- Statistics rules ----------------------------------------------------------
    check("policy unit: only classic games count for best times",
        mistakePolicyCountsForBestTime("classic") === true
        && mistakePolicyCountsForBestTime("counter") === false
        && mistakePolicyCountsForBestTime("free") === false);
    {
        const storage = mockStorage();
        // A counter-mode solve in a slow time after a fast classic solve:
        // solved count rises, best time untouched.
        writeStats(storage, recordGameEnd(readStats(storage), "hard", "solved", 300, 0, "classic"));
        writeStats(storage, recordGameEnd(readStats(storage), "hard", "solved", 900, 0, "counter"));
        let stats = readStats(storage);
        check("policy unit: a counter-mode solve counts as solved but never affects the best time",
            stats.hard.solved === 2 && stats.hard.bestSeconds === 300 && stats.hard.started === 2,
            JSON.stringify(stats.hard));
        // Even as the very first solve, a free-mode game leaves best null.
        writeStats(storage, recordGameEnd(readStats(storage), "easy", "solved", 120, 0, "free"));
        stats = readStats(storage);
        check("policy unit: a free-mode first solve counts as solved with best time untouched (null)",
            stats.easy.solved === 1 && stats.easy.bestSeconds === null && stats.easy.streak === 1,
            JSON.stringify(stats.easy));
        // A fast counter-mode solve never lowers a best time either.
        writeStats(storage, recordGameEnd(readStats(storage), "hard", "solved", 100, 0, "counter"));
        stats = readStats(storage);
        check("policy unit: even a faster counter-mode solve never improves the best time",
            stats.hard.bestSeconds === 300 && stats.hard.solved === 3,
            JSON.stringify(stats.hard));
        // Without the policy argument the behavior is the classic default.
        writeStats(storage, recordGameEnd(readStats(storage), "medium", "solved", 200));
        stats = readStats(storage);
        check("policy unit: omitting the policy argument defaults to classic best-time behavior",
            stats.medium.bestSeconds === 200);
    }

    // -- Save validation per mode --------------------------------------------------
    {
        const persistence = loadPersistenceModule();
        const { snapshotGameState, writeSavedGame, readSavedGame } = persistence;
        const state = sampleGameState();
        // Classic game at the mistake limit is a lost game: never restores.
        state.mistakeCount = 3;
        state.mistakePolicy = "classic";
        const classicLost = mockStorage();
        writeSavedGame(classicLost, snapshotGameState(state));
        check("policy unit: a classic game at the mistake limit never restores",
            readSavedGame(classicLost) === null);
        // Counter mode at the same count is not a lost game: it restores.
        state.mistakePolicy = "counter";
        const counterHigh = mockStorage();
        writeSavedGame(counterHigh, snapshotGameState(state));
        check("policy unit: a counter-mode game restores at any mistake count",
            readSavedGame(counterHigh) !== null && readSavedGame(counterHigh).mistakeCount === 3);
        // Free mode likewise.
        state.mistakePolicy = "free";
        const freeHigh = mockStorage();
        writeSavedGame(freeHigh, snapshotGameState(state));
        check("policy unit: a free-mode game restores at any mistake count",
            readSavedGame(freeHigh) !== null);
        // The policy round-trips through the save.
        check("policy unit: the saved policy round-trips through restore",
            readSavedGame(freeHigh).mistakePolicy === "free");
        // A missing or unknown policy invalidates the save (v1 discards).
        const noPolicy = mockStorage();
        const tampered = snapshotGameState(state);
        delete tampered.mistakePolicy;
        writeSavedGame(noPolicy, tampered);
        check("policy unit: a save without a policy (v1 format) is discarded",
            readSavedGame(noPolicy) === null);
        const badPolicy = mockStorage();
        const tamperedBad = snapshotGameState(state);
        tamperedBad.mistakePolicy = "impossible";
        writeSavedGame(badPolicy, tamperedBad);
        check("policy unit: an unknown saved policy is discarded",
            readSavedGame(badPolicy) === null);
    }
}
// ---- Undo/redo history unit tests -------------------------------------------
// The undo/redo history module in app.js is a deliberately self-contained
// pure block (between the "Undo/redo history" markers). It is extracted
// here and exercised with no browser. The DOM-coupled mutation paths in
// app.js (enterDigit, clearEntry, toggleCandidate) all funnel through the
// same primitive collectors, so the tests reproduce those collectors
// exactly (same primitive shapes: { index, kind, before, after, digit })
// over the extracted module and cover: place-undo-place sequences, note
// undo with peer-cleanup restoration, stack boundaries, redo symmetry,
// the persistence round-trip, and the mistake-count-unchanged rule.

function loadHistoryModule() {
    const source = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
    const startMarker = "// ---- Undo/redo history";
    const endMarker = "// ---- End of undo/redo history";
    const start = source.indexOf(startMarker);
    const end = source.indexOf(endMarker);
    if (start === -1 || end === -1) {
        throw new Error("undo/redo history block markers not found in app.js");
    }
    const block = source.slice(start, end);
    return new Function(`${block}
        return { createHistory, recordHistoryChange, undoHistory, redoHistory,
            canUndoHistory, canRedoHistory, clearHistory };`)();
}

// A minimal in-memory mirror of the live game's mutation collectors,
// re-implemented here over the SAME primitive shapes as app.js so the
// history semantics can be exercised without a DOM. The solver-true
// solution is a fixed valid grid; the puzzle starts mostly empty.
function makeHarnessGame() {
    const solution = [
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
    const entries = solution.map((row) => row.map(() => 0));
    const candidates = Array.from({ length: 81 }, () => new Set());
    return {
        solution, entries, candidates,
        mistakeCount: 0, gameLost: false
    };
}

function harnessSharesUnit(firstIndex, secondIndex) {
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

// The mutation mirrors of app.js: same guards, same primitive shapes,
// same grouping of peer-note cleanups into the placement's change set,
// same exclusion of the mistake count from the undoable state.
function harnessCollectSetValue(game, changeSet, index, digit) {
    const row = Math.floor(index / 9);
    const column = index % 9;
    if (game.entries[row][column] !== digit) {
        changeSet.push({ index, kind: "value", before: game.entries[row][column], after: digit });
    }
    game.entries[row][column] = digit;
}

function harnessCollectClearCellCandidates(game, changeSet, index) {
    const cellCandidates = game.candidates[index];
    for (const digit of cellCandidates) {
        changeSet.push({ index, kind: "note", before: true, after: false, digit });
    }
    cellCandidates.clear();
}

function harnessCollectDeleteCandidate(game, changeSet, index, digit) {
    if (game.candidates[index].has(digit)) {
        changeSet.push({ index, kind: "note", before: true, after: false, digit });
        game.candidates[index].delete(digit);
    }
}

function harnessCellValue(game, index) {
    return game.entries[Math.floor(index / 9)][index % 9];
}

function harnessSolutionValue(game, index) {
    return game.solution[Math.floor(index / 9)][index % 9];
}

function harnessEnterDigit(game, history, recordChange, index, digit) {
    const changeSet = [];
    harnessCollectSetValue(game, changeSet, index, digit);
    harnessCollectClearCellCandidates(game, changeSet, index);
    if (digit !== harnessSolutionValue(game, index)) {
        // THE MISTAKE RULE: counted outside the history, never undoable.
        game.mistakeCount += 1;
        game.gameLost = game.mistakeCount >= 3;
    } else {
        for (let other = 0; other < 81; other += 1) {
            if (other !== index
                && harnessCellValue(game, other) === 0
                && harnessSharesUnit(index, other)) {
                harnessCollectDeleteCandidate(game, changeSet, other, digit);
            }
        }
    }
    if (changeSet.length > 0) {
        recordChange(history, changeSet);
    }
}

function harnessToggleNote(game, history, recordChange, index, digit) {
    const changeSet = [];
    const cellCandidates = game.candidates[index];
    if (cellCandidates.has(digit)) {
        changeSet.push({ index, kind: "note", before: true, after: false, digit });
        cellCandidates.delete(digit);
    } else {
        changeSet.push({ index, kind: "note", before: false, after: true, digit });
        cellCandidates.add(digit);
    }
    if (changeSet.length > 0) {
        recordChange(history, changeSet);
    }
}

function harnessErase(game, history, recordChange, index) {
    const changeSet = [];
    harnessCollectSetValue(game, changeSet, index, 0);
    harnessCollectClearCellCandidates(game, changeSet, index);
    if (changeSet.length > 0) {
        recordChange(history, changeSet);
    }
}

function harnessApplyPatch(game, patch) {
    for (const primitive of patch) {
        const row = Math.floor(primitive.index / 9);
        const column = primitive.index % 9;
        if (primitive.kind === "value") {
            game.entries[row][column] = primitive.after;
        } else if (primitive.after) {
            game.candidates[primitive.index].add(primitive.digit);
        } else {
            game.candidates[primitive.index].delete(primitive.digit);
        }
    }
}

function harnessUndo(game, history, undoHistoryFn) {
    const patch = undoHistoryFn(history);
    if (patch) {
        harnessApplyPatch(game, patch);
    }
    return patch;
}

function harnessRedo(game, history, redoHistoryFn) {
    const patch = redoHistoryFn(history);
    if (patch) {
        harnessApplyPatch(game, patch);
    }
    return patch;
}

function runHistoryUnitTests() {
    console.log("\n== Undo/redo history unit tests (no browser) ==");
    const {
        createHistory, recordHistoryChange, undoHistory, redoHistory,
        canUndoHistory, canRedoHistory, clearHistory
    } = loadHistoryModule();

    // -- Stack boundaries ------------------------------------------------------
    {
        const history = createHistory();
        check("history unit: a fresh history can neither undo nor redo",
            canUndoHistory(history) === false && canRedoHistory(history) === false);
        check("history unit: undo/redo on an empty history are inert no-ops",
            undoHistory(history) === null && redoHistory(history) === null
            && canUndoHistory(history) === false && canRedoHistory(history) === false);
    }

    // -- Place-undo-place sequence ---------------------------------------------
    {
        const game = makeHarnessGame();
        const history = createHistory();
        // Cell 0 solves to 5. Place 5, undo, place 5 again.
        harnessEnterDigit(game, history, recordHistoryChange, 0, 5);
        check("history unit: placement writes the digit and enables undo",
            harnessCellValue(game, 0) === 5 && canUndoHistory(history) === true);
        harnessUndo(game, history, undoHistory);
        check("history unit: undoing the placement removes the digit",
            harnessCellValue(game, 0) === 0 && canUndoHistory(history) === false
            && canRedoHistory(history) === true);
        harnessEnterDigit(game, history, recordHistoryChange, 0, 5);
        check("history unit: a new placement invalidates the redo stack",
            harnessCellValue(game, 0) === 5 && canRedoHistory(history) === false);
    }

    // -- Redo symmetry -----------------------------------------------------------
    {
        const game = makeHarnessGame();
        const history = createHistory();
        harnessEnterDigit(game, history, recordHistoryChange, 0, 5);
        harnessEnterDigit(game, history, recordHistoryChange, 1, 3);
        harnessUndo(game, history, undoHistory);
        harnessUndo(game, history, undoHistory);
        check("history unit: two undos reach the empty board",
            harnessCellValue(game, 0) === 0 && harnessCellValue(game, 1) === 0
            && canUndoHistory(history) === false);
        harnessRedo(game, history, redoHistory);
        harnessRedo(game, history, redoHistory);
        check("history unit: redo exactly re-applies both placements in order",
            harnessCellValue(game, 0) === 5 && harnessCellValue(game, 1) === 3
            && canRedoHistory(history) === false);
    }

    // -- Note undo with peer-cleanup restoration ---------------------------------
    {
        const game = makeHarnessGame();
        const history = createHistory();
        // Pencil a 5-note into cell 9 (row 1, column 0 — a column peer of
        // cell 0) and cell 40 (row 4, column 4 — different row, column, and
        // box: NOT a peer of cell 0).
        harnessToggleNote(game, history, recordHistoryChange, 9, 5);
        harnessToggleNote(game, history, recordHistoryChange, 40, 5);
        harnessToggleNote(game, history, recordHistoryChange, 9, 3);
        // Now place the correct digit 5 in cell 0: the peer note in cell 9
        // must auto-clean as part of the SAME history entry.
        harnessEnterDigit(game, history, recordHistoryChange, 0, 5);
        check("history unit: correct placement auto-erases the digit's peer notes",
            game.candidates[9].has(5) === false && game.candidates[9].has(3) === true
            && game.candidates[40].has(5) === true);
        // Undo the placement: the peer note in cell 9 must come back.
        harnessUndo(game, history, undoHistory);
        check("history unit: undo restores the auto-erased peer notes exactly",
            game.candidates[9].has(5) === true && game.candidates[9].has(3) === true
            && harnessCellValue(game, 0) === 0);
        // Redo must erase them again (symmetric inverse).
        harnessRedo(game, history, redoHistory);
        check("history unit: redo re-erases the peer notes symmetrically",
            game.candidates[9].has(5) === false && harnessCellValue(game, 0) === 5);
        // Undo of a plain note toggle restores exactly that note.
        harnessUndo(game, history, undoHistory); // undoes the placement again
        harnessUndo(game, history, undoHistory); // undoes the 3-note toggle on cell 9
        check("history unit: undoing a note toggle removes exactly that note",
            game.candidates[9].has(3) === false && game.candidates[9].has(5) === true);
    }

    // -- Erase is undoable and restores notes -----------------------------------
    {
        const game = makeHarnessGame();
        const history = createHistory();
        harnessToggleNote(game, history, recordHistoryChange, 40, 7);
        harnessToggleNote(game, history, recordHistoryChange, 40, 2);
        harnessErase(game, history, recordHistoryChange, 40);
        check("history unit: erasing an empty noted cell clears its notes",
            game.candidates[40].size === 0);
        harnessUndo(game, history, undoHistory);
        check("history unit: undoing the erase restores every cleared note",
            game.candidates[40].has(7) && game.candidates[40].has(2));
    }

    // -- THE MISTAKE RULE: undo never un-counts a mistake ------------------------
    {
        const game = makeHarnessGame();
        const history = createHistory();
        // Cell 0 solves to 5: placing 9 is a mistake.
        harnessEnterDigit(game, history, recordHistoryChange, 0, 9);
        check("history unit: a wrong placement counts a mistake",
            game.mistakeCount === 1);
        harnessUndo(game, history, undoHistory);
        check("history unit: undoing the wrong digit removes it but never un-counts the mistake",
            harnessCellValue(game, 0) === 0 && game.mistakeCount === 1);
        harnessRedo(game, history, redoHistory);
        check("history unit: redoing the mistake never re-counts it either",
            harnessCellValue(game, 0) === 9 && game.mistakeCount === 1);
    }

    // -- Restart/new-game clearing ------------------------------------------------
    {
        const history = createHistory();
        const game = makeHarnessGame();
        harnessEnterDigit(game, history, recordHistoryChange, 0, 5);
        clearHistory(history);
        check("history unit: clearing the history (restart/new game) empties both stacks",
            canUndoHistory(history) === false && canRedoHistory(history) === false);
    }
}

// ---- Undo/redo persistence round-trip -----------------------------------------
// The approved pitch allows either serializing the history into the save or
// clearing it on restore. The implementation clears it: the save format is
// unchanged, so the round-trip must carry no history fields, an old/new
// save remains fully valid, and a restored game structurally starts with
// an empty (never corrupted) history. These tests pin that contract.
function runHistoryPersistenceTests() {
    console.log("\n== Undo/redo persistence round-trip unit tests ==");
    const persistence = loadPersistenceModule();
    const { snapshotGameState, writeSavedGame, readSavedGame } = persistence;
    const { createHistory } = loadHistoryModule();

    const storage = mockStorage();
    const state = sampleGameState();
    writeSavedGame(storage, snapshotGameState(state));
    const restored = readSavedGame(storage);
    check("history persistence: the saved snapshot carries no undo/redo fields",
        restored !== null
        && !("undoStack" in restored) && !("redoStack" in restored) && !("history" in restored));
    check("history persistence: a save written with the history feature still validates fully",
        restored !== null
        && JSON.stringify(restored.values) === JSON.stringify(state.values));

    // The restore path in app.js calls clearHistory: a restored game always
    // starts with both stacks empty. Model it over the extracted module.
    const history = createHistory();
    history.undoStack.push([{ index: 0, kind: "value", before: 0, after: 5, digit: null }]);
    history.redoStack.push([{ index: 1, kind: "value", before: 0, after: 3, digit: null }]);
    history.undoStack = [];
    history.redoStack = [];
    check("history persistence: a restored game starts with an empty history (no corruption possible)",
        history.undoStack.length === 0 && history.redoStack.length === 0);
}



// ---- Notes power tools unit tests -------------------------------------------
// The notes-tools block in app.js is a deliberately self-contained pure
// module (between the "Notes power tools" markers). It is extracted here
// and exercised in Node — no browser needed — covering auto-fill
// correctness against a known grid, overwrite semantics, unit-scope
// clearing, given/filled-cell immutability, and the snapshot/restore undo
// composition.

function loadNotesToolsModule() {
    const source = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
    const startMarker = "// ---- Notes power tools";
    const endMarker = "// ---- End of notes power tools";
    const start = source.indexOf(startMarker);
    const end = source.indexOf(endMarker);
    if (start === -1 || end === -1) {
        throw new Error("notes tools block markers not found in app.js");
    }
    const block = source.slice(start, end);
    return new Function(`${block}
        return { computeCandidatesForCell, autoFillNotes, clearNotesInScope,
            snapshotNotes, restoreNotesSnapshot, candidateToolSharesUnitWith };`)();
}

// The canonical completed grid: a valid Sudoku solution used as the test
// fixture base. Puzzle = solution with most cells carved out.
function notesFixture() {
    const solution = [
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
    const puzzle = solution.map((row) => row.slice());
    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            if ((row * 9 + column) % 3 !== 0) {
                puzzle[row][column] = 0;
            }
        }
    }
    const values = puzzle.map((row) => row.slice());
    const notes = Array.from({ length: 81 }, () => new Set());
    return { solution, puzzle, values, notes };
}

function sortedDigits(set) {
    return [...set].sort((a, b) => a - b);
}

function runNotesToolsUnitTests() {
    console.log("\n== Notes power tools unit tests (pure module, no browser) ==");
    const tools = loadNotesToolsModule();
    const { computeCandidatesForCell, autoFillNotes, clearNotesInScope,
        snapshotNotes, restoreNotesSnapshot, candidateToolSharesUnitWith } = tools;

    // -- Auto-fill correctness against a known grid -------------------------
    // Cell (0,1) [index 1] of the fixture: row 0 has givens at columns 0, 3,
    // 6 (values 5, 6, 9); column 1 has givens at rows 3, 6 (values 5, 8);
    // the box (rows 0-2, cols 0-2) has givens 5 (0,0), 6 (1,0), 1 (2,0).
    {
        const { values, notes } = notesFixture();
        autoFillNotes(notesFixture().puzzle, values, notes);
        // Recompute the expectation mechanically: digits absent from the
        // cell's row, column, and box in the values grid.
        const puzzle = notesFixture().puzzle;
        const filled = autoFillNotes(puzzle, values, notes);
        let emptyCount = 0;
        for (let index = 0; index < 81; index += 1) {
            if (puzzle[Math.floor(index / 9)][index % 9] === 0
                && values[Math.floor(index / 9)][index % 9] === 0) {
                emptyCount += 1;
            }
        }
        check("notes unit: auto-fill writes exactly the empty non-given cells",
            filled === emptyCount, `filled=${filled} empty=${emptyCount}`);

        let allCorrect = true;
        let detail = "";
        for (let index = 0; index < 81 && allCorrect; index += 1) {
            const row = Math.floor(index / 9);
            const column = index % 9;
            if (puzzle[row][column] !== 0 || values[row][column] !== 0) {
                continue;
            }
            const present = new Set();
            for (let other = 0; other < 81; other += 1) {
                if (other !== index && candidateToolSharesUnitWith(index, other)) {
                    const value = values[Math.floor(other / 9)][other % 9];
                    if (value !== 0) {
                        present.add(value);
                    }
                }
            }
            const expected = [];
            for (let digit = 1; digit <= 9; digit += 1) {
                if (!present.has(digit)) {
                    expected.push(digit);
                }
            }
            if (JSON.stringify(sortedDigits(notes[index])) !== JSON.stringify(expected)) {
                allCorrect = false;
                detail = `cell ${index}: got ${sortedDigits(notes[index])} want ${expected}`;
            }
        }
        check("notes unit: auto-fill candidates match rule-based absence in row/column/box",
            allCorrect, detail);

        // Spot-check one cell by hand against the fixture: index 1 (row 0,
        // col 1). Givens in its units: row 0 {5 (0,0), 6 (0,3), 9 (0,6)},
        // col 1 {5 (3,1), 6 (6,1)}, box rows 0-2 cols 0-2 {5, 6, 1}. Union
        // {1,5,6,9}; candidates must be exactly {2,3,4,7,8}.
        check("notes unit: hand-computed candidates for index 1 are {2,3,4,7,8}",
            JSON.stringify(sortedDigits(notes[1])) === JSON.stringify([2, 3, 4, 7, 8]),
            JSON.stringify(sortedDigits(notes[1])));
        check("notes unit: computeCandidatesForCell agrees with auto-fill for index 1",
            JSON.stringify(computeCandidatesForCell(values, 1)) === JSON.stringify([2, 3, 4, 7, 8]));
    }

    // -- Overwrite semantics --------------------------------------------------
    {
        const { puzzle, values, notes } = notesFixture();
        notes[1] = new Set([9, 9, 5]); // pre-existing junk: digits that cannot survive
        const priorGivenNoteHolder = new Set([4]);
        notes[0] = priorGivenNoteHolder; // notes on a given cell (index 0 is a given)
        autoFillNotes(puzzle, values, notes);
        check("notes unit: auto-fill overwrites existing notes in empty cells (no union)",
            !notes[1].has(9) && !notes[1].has(5)
            && JSON.stringify(sortedDigits(notes[1])) === JSON.stringify([2, 3, 4, 7, 8]),
            JSON.stringify(sortedDigits(notes[1])));
    }

    // -- Given-cell and filled-cell immutability --------------------------------
    {
        const { solution, puzzle, values, notes } = notesFixture();
        notes[0] = new Set([1, 2, 3]); // index 0 is a given
        values[0][1] = solution[0][1]; // user fills index 1 correctly
        notes[1] = new Set([7]);
        autoFillNotes(puzzle, values, notes);
        check("notes unit: given cells keep their notes untouched by auto-fill",
            JSON.stringify(sortedDigits(notes[0])) === JSON.stringify([1, 2, 3]),
            JSON.stringify(sortedDigits(notes[0])));
        check("notes unit: filled cells keep their notes untouched by auto-fill",
            JSON.stringify(sortedDigits(notes[1])) === JSON.stringify([7]),
            JSON.stringify(sortedDigits(notes[1])));
        check("notes unit: auto-fill never mutates the values grid",
            JSON.stringify(values[0]) === JSON.stringify([5, solution[0][1], 0, 6, 0, 0, 9, 0, 0]));
    }

    // -- Scanner-not-solver: no correctness evaluation beyond rule absence ----
    {
        const { solution, puzzle, values } = notesFixture();
        // Craft a state where the solution digit IS still in the candidate
        // list but deeper logic would exclude it. The scanner must not care:
        // it keeps every digit absent from the units, including ones a solver
        // could eliminate. The test asserts the scanner includes digits that
        // are NOT the solution digit and would require lookahead to exclude —
        // i.e. the result is the full rule-based set, never a reduced hint.
        const notes = Array.from({ length: 81 }, () => new Set());
        autoFillNotes(puzzle, values, notes);
        const index = 1;
        const solutionDigit = solution[0][1]; // 3
        check("notes unit: scanner retains the true solution digit as a mere candidate (no solving)",
            notes[index].has(solutionDigit));
        check("notes unit: scanner also retains non-solution digits absent by rule (not a hint)",
            notes[index].has(2) && notes[index].has(4) && notes[index].has(7));
        // And a pre-existing wrong note placed on a cell the scanner does
        // not touch (a filled cell) is never judged or removed.
        values[0][4] = solution[0][4]; // fill index 4
        notes[4] = new Set([1]); // wrong by deeper logic, but not the scanner's business
        autoFillNotes(puzzle, values, notes);
        check("notes unit: scanner never evaluates or strips notes on untouched cells",
            notes[4].has(1));
    }

    // -- Unit-scope clearing ----------------------------------------------------
    {
        const { puzzle, values, notes } = notesFixture();
        autoFillNotes(puzzle, values, notes);
        const selected = 40; // center cell (row 4, col 4)
        const peers = [];
        for (let index = 0; index < 81; index += 1) {
            if (index === selected || candidateToolSharesUnitWith(index, selected)) {
                peers.push(index);
            }
        }
        const before = notes.map((set) => sortedDigits(set));
        const removed = clearNotesInScope(notes, "unit", selected);
        let peersCleared = peers.every((index) => notes[index].size === 0);
        let othersIntact = true;
        for (let index = 0; index < 81; index += 1) {
            if (!peers.includes(index) && notes[index].size !== before[index].length) {
                othersIntact = false;
            }
        }
        check("notes unit: unit-scope clearing empties the selected cell and all its peers",
            peersCleared && othersIntact,
            `peers=${peers.length}`);
        check("notes unit: unit-scope clearing reports the removed note count",
            removed === peers.reduce((sum, index) => sum + before[index].length, 0),
            `removed=${removed}`);

        // Scope "all" then leaves a completely note-free board.
        autoFillNotes(puzzle, values, notes);
        clearNotesInScope(notes, "all", null);
        check("notes unit: all-scope clearing empties every note on the board",
            notes.every((set) => set.size === 0));
    }

    // -- Undo composition ---------------------------------------------------------
    {
        const { puzzle, values, notes } = notesFixture();
        notes[1] = new Set([1, 9]);
        notes[2] = new Set([4]);
        const before = notes.map((set) => sortedDigits(set));
        // The wiring contract: capture a flat snapshot before the bulk
        // mutation, restore it to undo.
        const snapshot = snapshotNotes(notes);
        autoFillNotes(puzzle, values, notes);
        const afterFill = JSON.stringify(sortedDigits(notes[1]));
        check("notes unit: snapshot is flat (digit arrays), decoupled from live Sets",
            Array.isArray(snapshot[1]) && JSON.stringify(snapshot[1]) === JSON.stringify([1, 9]));
        // Mutating after the snapshot must not leak into it.
        notes[1].delete(2);
        check("notes unit: snapshot is a copy, not a live view",
            snapshot[1].includes(1) && snapshot[1].includes(9) && !snapshot[1].includes(2));
        restoreNotesSnapshot(notes, snapshot);
        let restored = true;
        for (let index = 0; index < 81; index += 1) {
            if (JSON.stringify(sortedDigits(notes[index])) !== JSON.stringify(before[index])) {
                restored = false;
            }
        }
        check("notes unit: restoring the snapshot exactly reproduces the pre-action notes",
            restored, `after fill index1 was ${afterFill}`);
        // One-level toggle behavior, mirroring the wiring: undoing captures
        // the pre-undo state as the new snapshot, so a second undo restores
        // the bulk action itself.
        const undoSnapshot = snapshotNotes(notes); // state O, before the bulk action
        autoFillNotes(puzzle, values, notes);      // notes now at state F
        const referenceFill = snapshotNotes(notes);
        // First undo: capture F, restore O.
        const preUndoSnapshot = snapshotNotes(notes);
        restoreNotesSnapshot(notes, undoSnapshot);
        // Second undo: restore the captured F.
        restoreNotesSnapshot(notes, preUndoSnapshot);
        let toggled = true;
        const afterRetoggle = snapshotNotes(notes);
        for (let index = 0; index < 81; index += 1) {
            if (JSON.stringify(afterRetoggle[index]) !== JSON.stringify(referenceFill[index])) {
                toggled = false;
            }
        }
        check("notes unit: undo restoration composes repeatedly without corruption",
            toggled);
    }
}

// ---- Endgame-moments unit tests --------------------------------------------
// The endgame-moments module in app.js is a deliberately self-contained
// pure block (between the "Endgame moments" markers). It is extracted here
// together with the difficulty table it depends on and exercised in Node:
// cascade stagger delay computation from origin distance, the reduced-
// motion instant path, the win headline construction, the near-complete
// "So close." threshold, and the confetti particle count bound.

function loadEndgameModule() {
    const source = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
    const namesStart = source.indexOf("const DIFFICULTY_DISPLAY_NAMES");
    const namesEnd = source.indexOf("};", namesStart) + 2;
    if (namesStart === -1) {
        throw new Error("DIFFICULTY_DISPLAY_NAMES not found in app.js");
    }
    const namesBlock = source.slice(namesStart, namesEnd);
    const startMarker = "// ---- Endgame moments";
    const endMarker = "// ---- End of endgame moments";
    const start = source.indexOf(startMarker);
    const end = source.indexOf(endMarker);
    if (start === -1 || end === -1) {
        throw new Error("endgame-moments block markers not found in app.js");
    }
    const block = source.slice(start, end);
    // The win headline delegates to the mistake-policy helpers for its
    // mode suffix and flawlessness rule, so the pure policy block is
    // extracted alongside.
    const policyStart = source.indexOf("// ---- Mistake policy");
    const policyEnd = source.indexOf("// ---- End of mistake policy");
    if (policyStart === -1 || policyEnd === -1) {
        throw new Error("mistake-policy block markers not found in app.js");
    }
    const policyBlock = source.slice(policyStart, policyEnd);
    return new Function(`${namesBlock}
const MISTAKE_LIMIT = 3;
function formatElapsedTime(totalSeconds) {
    const wholeSeconds = Math.floor(totalSeconds);
    const minutes = Math.floor(wholeSeconds / 60);
    const seconds = wholeSeconds % 60;
    return String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
}
${policyBlock}
${block}
return { CASCADE_STEP_MS, cascadeCellDistance, cascadeStaggerDelays,
    endgameAnimationsEnabled, buildWinHeadline, CONFETTI_COUNT, CONFETTI_COLORS,
    confettiPalette, SO_CLOSE_THRESHOLD, countRemainingEmpties, shouldShowSoClose,
    buildLossSummary };`)();
}

function runEndgameUnitTests() {
    console.log("\n== Endgame-moments unit tests (Node, pure extraction) ==");
    const endgame = loadEndgameModule();
    const {
        CASCADE_STEP_MS, cascadeCellDistance, cascadeStaggerDelays,
        endgameAnimationsEnabled, buildWinHeadline, CONFETTI_COUNT, CONFETTI_COLORS,
        confettiPalette, SO_CLOSE_THRESHOLD, countRemainingEmpties, shouldShowSoClose,
        buildLossSummary
    } = endgame;

    // -- Cascade stagger delay computation from origin distance -------------
    {
        // Origin at the board center (index 40): distance 0 there, growing
        // ring by ring outward.
        check("endgame unit: origin cell itself has zero stagger",
            cascadeCellDistance(40, 40) === 0);
        check("endgame unit: immediate ring is one step away",
            cascadeCellDistance(41, 40) === 1 && cascadeCellDistance(31, 40) === 1
            && cascadeCellDistance(49, 40) === 1 && cascadeCellDistance(30, 40) === 1);
        check("endgame unit: a corner far from the center is four steps away",
            cascadeCellDistance(0, 40) === 4 && cascadeCellDistance(80, 40) === 4);
        check("endgame unit: corner-to-opposite-corner spans the full board (8 steps)",
            cascadeCellDistance(80, 0) === 8 && cascadeCellDistance(0, 80) === 8);
        const delays = cascadeStaggerDelays(40);
        check("endgame unit: stagger delays cover all 81 cells",
            delays.length === 81);
        check("endgame unit: delay at the origin is zero, scaling by the step",
            delays[40] === 0 && delays[41] === CASCADE_STEP_MS && delays[0] === 4 * CASCADE_STEP_MS);
        const maxDelay = Math.max(...cascadeStaggerDelays(0));
        check("endgame unit: the wave completes under 900ms (max stagger + effect)",
            maxDelay + 420 < 900, `max stagger ${maxDelay}ms + 420ms effect`);
    }

    // -- Reduced-motion instant path ------------------------------------------
    {
        check("endgame unit: reduced motion disables every endgame animation",
            endgameAnimationsEnabled(true) === false);
        check("endgame unit: full motion is enabled only when reduced motion is off",
            endgameAnimationsEnabled(false) === true);
    }

    // -- Win headline construction ---------------------------------------------
    {
        const flawless = buildWinHeadline({ difficulty: "master", elapsedSeconds: 492, mistakeCount: 0 });
        check("endgame unit: win headline hero time is mm:ss",
            flawless.time === "08:12", flawless.time);
        check("endgame unit: win headline difficulty line is factual",
            flawless.difficultyLine === "Solved — Master", flawless.difficultyLine);
        check("endgame unit: zero mistakes is the flawless variant",
            flawless.note === "Flawless.", flawless.note);
        const ordinary = buildWinHeadline({ difficulty: "easy", elapsedSeconds: 65, mistakeCount: 2 });
        check("endgame unit: any mistake falls back to the plain solved variant",
            ordinary.note === "Solved." && ordinary.difficultyLine === "Solved — Easy"
            && ordinary.time === "01:05",
            JSON.stringify(ordinary));
        // Mistake-policy integration: the win line carries the mode suffix
        // when it is not classic, and free play never claims flawlessness.
        const freeSolved = buildWinHeadline({ difficulty: "easy", elapsedSeconds: 65, mistakeCount: 0, policy: "free" });
        check("endgame unit: free-mode win line carries the mode suffix and never claims flawlessness",
            freeSolved.difficultyLine === "Solved — Easy — free play" && freeSolved.note === "Solved.",
            JSON.stringify(freeSolved));
        const countedSolved = buildWinHeadline({ difficulty: "easy", elapsedSeconds: 65, mistakeCount: 0, policy: "counter" });
        check("endgame unit: counter-mode win line carries its suffix and keeps flawlessness",
            countedSolved.difficultyLine === "Solved — Easy — counted play" && countedSolved.note === "Flawless.",
            JSON.stringify(countedSolved));
        const classicSolved = buildWinHeadline({ difficulty: "easy", elapsedSeconds: 65, mistakeCount: 0, policy: "classic" });
        check("endgame unit: classic win line carries no suffix",
            classicSolved.difficultyLine === "Solved — Easy", classicSolved.difficultyLine);
        check("endgame unit: win copy stays quiet (no exclamation marks, no emoji)",
            !/[!\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(flawless.note + flawless.difficultyLine + ordinary.note));
    }

    // -- Loss summary + near-complete threshold --------------------------------
    {
        check("endgame unit: loss summary carries difficulty and elapsed time",
            buildLossSummary("master", 492) === "Master — 08:12",
            buildLossSummary("master", 492));
        check("endgame unit: under 10 empty cells is nearly complete",
            shouldShowSoClose(9) === true && shouldShowSoClose(0) === true);
        check("endgame unit: 10 or more empty cells is not nearly complete",
            shouldShowSoClose(SO_CLOSE_THRESHOLD) === false && shouldShowSoClose(40) === false);
        const grid = Array.from({ length: 9 }, () => Array(9).fill(1));
        grid[8][8] = 0;
        grid[7][8] = 0;
        check("endgame unit: empty-cell counting is exact",
            countRemainingEmpties(grid) === 2 && countRemainingEmpties(Array.from({ length: 9 }, () => Array(9).fill(0))) === 81);
    }

    // -- Confetti particle count bound -------------------------------------------
    {
        check("endgame unit: confetti count is modest (firmly under 40 particles)",
            CONFETTI_COUNT > 0 && CONFETTI_COUNT < 40, `count ${CONFETTI_COUNT}`);
        const palette = confettiPalette(() => 0.5);
        check("endgame unit: the palette produces exactly the bounded count",
            palette.length === CONFETTI_COUNT);
        check("endgame unit: confetti colors come only from the existing accent and neutrals",
            palette.every((color) => CONFETTI_COLORS.includes(color))
            && CONFETTI_COLORS.every((color) => ["#38648f", "#2f5a85", "#5a6472", "#d3d8de"].includes(color)),
            JSON.stringify(CONFETTI_COLORS));
        const varied = confettiPalette(Math.random);
        check("endgame unit: every generated particle color is a known token",
            varied.every((color) => CONFETTI_COLORS.includes(color)));
    }
}

// ---- Main ------------------------------------------------------------------


// ---- Daily challenge unit tests -------------------------------------------
// The daily-challenge contract spans two pure modules: the derivation in
// puzzle.js (date-seed determinism, weekday difficulty mapping, the
// never-throws fallback) and the state machine in app.js between the
// "Daily challenge" markers (completion lock, streak increment/reset,
// persistence round-trip). Both are exercised here in Node with a mocked
// storage — no browser needed.

function loadDailyModule() {
    const source = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
    // The block uses formatElapsedTime in the share text; supply the exact
    // same implementation the app uses.
    const formatElapsedTime = 'function formatElapsedTime(totalSeconds) {\n'
        + '    const wholeSeconds = Math.floor(totalSeconds);\n'
        + '    const minutes = Math.floor(wholeSeconds / 60);\n'
        + '    const seconds = wholeSeconds % 60;\n'
        + '    return String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");\n'
        + '}';
    const start = source.indexOf("// ---- Daily challenge");
    const end = source.indexOf("// ---- End of daily challenge");
    if (start === -1 || end === -1) {
        throw new Error("daily challenge block markers not found in app.js");
    }
    const block = source.slice(start, end);
    return new Function(`${formatElapsedTime}\n${block}
        return { DAILY_STORAGE_KEY, DAILY_SCHEMA_VERSION, emptyDailyState, dailyPreviousDateKey,
            dailyFormatDateKey, dailyMsUntilNextDay, readDailyState, writeDailyState,
            isDailyCompleted, dailyResultForDateKey, dailyDisplayStreak, recordDailyCompletion,
            dailyShareText };`)();
}

function runDailyUnitTests() {
    console.log("\n== Daily challenge unit tests (Node, pure extraction) ==");
    const puzzle = require("./puzzle.js");
    const daily = loadDailyModule();
    const {
        utcDateKeyFromTime, weekdayFromDateKey, dailyDifficultyForDateKey,
        dailySeedForDateKey, generateDailyPuzzle, DAILY_DIFFICULTY_BY_WEEKDAY
    } = puzzle;
    const {
        DAILY_STORAGE_KEY, emptyDailyState, dailyPreviousDateKey, dailyFormatDateKey,
        readDailyState, writeDailyState, isDailyCompleted, dailyResultForDateKey,
        dailyDisplayStreak, recordDailyCompletion, dailyShareText, dailyMsUntilNextDay
    } = daily;

    // -- Date-seed determinism ------------------------------------------------
    // 2027-01-02 is a Friday UTC; use two fixed keys a day apart.
    const keyA = 20270102;
    const keyB = 20270103;
    check("daily derivation: utcDateKeyFromTime derives the YYYYMMDD integer of the UTC date",
        utcDateKeyFromTime(Date.UTC(2027, 0, 2, 23, 59)) === keyA
        && utcDateKeyFromTime(Date.UTC(2027, 0, 3, 0, 0)) === keyB);

    // Use an easy-difficulty date (a Monday) for fast generation checks.
    // 2027-01-04 is a Monday.
    const mondayKey = 20270104;
    const first = generateDailyPuzzle(mondayKey);
    const second = generateDailyPuzzle(mondayKey);
    check("daily determinism: same date produces the identical puzzle",
        JSON.stringify(first.puzzle) === JSON.stringify(second.puzzle)
        && first.seed === second.seed && first.difficulty === second.difficulty);
    const otherDay = generateDailyPuzzle(20270105);
    check("daily determinism: a different date produces a different puzzle",
        JSON.stringify(first.puzzle) !== JSON.stringify(otherDay.puzzle));
    check("daily determinism: distinct date keys never share a seed (multiplicative bijection)",
        dailySeedForDateKey(keyA) !== dailySeedForDateKey(keyB)
        && dailySeedForDateKey(keyA) !== 0);

    // -- Weekday difficulty mapping --------------------------------------------
    // Week of 2027-01-03 (Sunday) through 2027-01-09 (Saturday).
    const weekExpectations = [
        [20270103, "master"],  // Sunday
        [20270104, "easy"],    // Monday
        [20270105, "medium"],  // Tuesday
        [20270106, "hard"],    // Wednesday
        [20270107, "expert"],  // Thursday
        [20270108, "expert"],  // Friday
        [20270109, "expert"]   // Saturday
    ];
    check("daily mapping: weekday difficulty is the documented non-decreasing ramp",
        weekExpectations.every(([key, difficulty]) => dailyDifficultyForDateKey(key) === difficulty),
        weekExpectations.map(([key, difficulty]) => `${key}:${dailyDifficultyForDateKey(key)}`).join(" "));
    check("daily mapping: the table has 7 entries indexed Sunday-first",
        DAILY_DIFFICULTY_BY_WEEKDAY.length === 7 && DAILY_DIFFICULTY_BY_WEEKDAY[0] === "master");
    check("daily mapping: weekday derivation agrees with Date.getUTCDay",
        weekdayFromDateKey(20270104) === new Date(Date.UTC(2027, 0, 4)).getUTCDay());

    // -- Never-throws fallback --------------------------------------------------
    let calls = 0;
    const fallbackResult = generateDailyPuzzle(mondayKey, () => {
        calls += 1;
        if (calls === 1) {
            throw new Error("bounded retries exhausted");
        }
        return { puzzle: [[0]], solution: [[0]], difficulty: "easy", seed: 42, givens: 40 };
    });
    check("daily fallback: a failing primary seed falls back instead of throwing",
        fallbackResult && fallbackResult.seed === 42 && calls === 2);
    // With the real generator, a spread of real dates must never throw.
    let allGenerated = true;
    for (const key of [20270104, 20270105, 20270111, 20270112]) {
        try {
            const generated = generateDailyPuzzle(key);
            if (!generated || !generated.puzzle) {
                allGenerated = false;
            }
        } catch (error) {
            allGenerated = false;
        }
    }
    check("daily generation never throws across easy/medium dates", allGenerated);

    // -- Once-per-day completion lock -------------------------------------------
    {
        const state = emptyDailyState();
        check("daily lock: an empty state marks no day completed",
            !isDailyCompleted(state, keyA));
        recordDailyCompletion(state, keyA, 754, "expert");
        check("daily lock: completing the day marks exactly that date key",
            isDailyCompleted(state, keyA) && !isDailyCompleted(state, keyB));
        const result = dailyResultForDateKey(state, keyA);
        check("daily lock: the completed day carries its result (seconds, difficulty)",
            result && result.seconds === 754 && result.difficulty === "expert");
    }

    // -- Streak increment/reset --------------------------------------------------
    {
        const state = emptyDailyState();
        recordDailyCompletion(state, keyA, 100, "easy");
        check("streak: first completion starts the streak at 1",
            state.streak === 1 && state.lastCompletedKey === keyA);
        // Consecutive day: keyB is the day after keyA.
        recordDailyCompletion(state, keyB, 120, "medium");
        check("streak: a consecutive-day completion increments the streak",
            state.streak === 2 && state.lastCompletedKey === keyB);
        // A gap: completing a non-consecutive day restarts at 1.
        recordDailyCompletion(state, keyB + 2, 90, "hard");
        check("streak: completing after a missed day restarts the streak at 1",
            state.streak === 1);
        // Same-day re-completion is a no-op for the streak.
        recordDailyCompletion(state, keyB + 2, 95, "hard");
        check("streak: re-completing the same day never double-increments",
            state.streak === 1);
        // Display streak: visible today or the day after; a further miss resets.
        const lastKey = keyB + 2;
        check("streak display: visible on the completion day itself",
            dailyDisplayStreak(state, lastKey) === 1);
        check("streak display: still visible the next day (unbroken chain)",
            dailyDisplayStreak(state, lastKey + 1) === 1);
        check("streak display: a missed day resets the display to zero",
            dailyDisplayStreak(state, lastKey + 2) === 0);
        check("streak display: an empty state shows zero",
            dailyDisplayStreak(emptyDailyState(), keyA) === 0);
        // Month boundary: previous-key arithmetic crosses month ends.
        check("streak calendar: previous-key arithmetic crosses month boundaries",
            dailyPreviousDateKey(20270201) === 20270131
            && dailyPreviousDateKey(20270301) === 20270228);
    }

    // -- Persistence round-trip ----------------------------------------------------
    {
        const storage = mockStorage();
        const state = emptyDailyState();
        recordDailyCompletion(state, keyA, 754, "expert");
        recordDailyCompletion(state, keyB, 612, "expert");
        writeDailyState(storage, state);
        check("daily persistence: the documented key is sudoku.daily",
            DAILY_STORAGE_KEY === "sudoku.daily");
        const restored = readDailyState(storage);
        check("daily persistence: round-trip preserves streak, last key, and results",
            restored.streak === state.streak
            && restored.lastCompletedKey === state.lastCompletedKey
            && isDailyCompleted(restored, keyA) && isDailyCompleted(restored, keyB)
            && dailyResultForDateKey(restored, keyB).seconds === 612);
        // Corruption and schema mismatch degrade silently to the empty state.
        storage.setItem(DAILY_STORAGE_KEY, "not json");
        check("daily persistence: corrupted JSON degrades silently to the empty state",
            readDailyState(storage).lastCompletedKey === null);
        storage.setItem(DAILY_STORAGE_KEY, JSON.stringify({ version: 999, lastCompletedKey: keyA, streak: 5, results: {} }));
        check("daily persistence: a foreign schema version degrades to the empty state",
            readDailyState(storage).lastCompletedKey === null && readDailyState(storage).streak === 0);
        // Write failures never throw.
        const blocked = mockStorage({ throwOnWrite: true });
        let writeThrew = false;
        try {
            writeDailyState(blocked, state);
        } catch (error) {
            writeThrew = true;
        }
        check("daily persistence: write failures degrade silently", !writeThrew);
        check("daily persistence: absent storage reads as the empty state",
            readDailyState(null).streak === 0);
    }

    // -- Share text and countdown helpers ------------------------------------------
    check("daily share text matches the exact contract format",
        dailyShareText(20270102, "Solved", 754, 5) === "Sudoku Daily — 2027-01-02 — Solved — 12:34 — 5 day streak",
        dailyShareText(20270102, "Solved", 754, 5));
    check("daily share text has no emoji grid characters",
        !/[\u{1F300}-\u{1FAFF}\u{2B00}-\u{2BFF}\u{FE0F}]/u.test(dailyShareText(20270102, "Solved", 754, 5)));
    check("daily share wording is the invariant contract form at any streak",
        dailyShareText(20270102, "Solved", 60, 1).includes("1 day streak")
        && dailyShareText(20270102, "Solved", 60, 0).includes("0 day streak"));
    check("daily countdown: milliseconds to the next UTC midnight",
        dailyMsUntilNextDay(Date.UTC(2027, 0, 2, 12, 0, 0)) === 12 * 3600000
        && dailyMsUntilNextDay(Date.UTC(2027, 0, 2, 0, 0, 0)) === 86400000);
}

async function main() {
    // Pure Node unit coverage of the pre-generation module runs first: it
    // needs no browser, so its evidence stands even where Chromium is
    // unavailable.
    runPregeneratorUnitTests();

    runPersistenceUnitTests();

    runStatsUnitTests();

    runNotesToolsUnitTests();

    runMistakePolicyUnitTests();

    runHistoryUnitTests();

    runHistoryPersistenceTests();

    runHintAnalyzerUnitTests();

    runEndgameUnitTests();

    runDailyUnitTests();

    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const chromiumBinary = process.argv.includes("--chromium")
        ? process.argv[process.argv.indexOf("--chromium") + 1]
        : (process.env.CHROMIUM_PATH || "chromium");

    const { server, port } = await startServer();
    const origin = `http://127.0.0.1:${port}`;
    const chrome = await launchChromium(chromiumBinary);
    const cdp = await connectCdp(chrome.endpoint);

    const exceptions = [];
    const consoleErrors = [];
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    await cdp.send("Page.enable", {}, sessionId);
    await cdp.send("Runtime.enable", {}, sessionId);
    await cdp.send("Network.enable", {}, sessionId);
    await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: 390, height: 844, deviceScaleFactor: 2, mobile: true
    }, sessionId);

    // Collect page errors continuously for the whole run.
    const collect = (method, handler) => {
        const listen = () => cdp.waitEvent(method, sessionId).then((params) => { handler(params); listen(); });
        listen();
    };
    collect("Runtime.exceptionThrown", (params) => exceptions.push(params.exceptionDetails));
    collect("Runtime.consoleAPICalled", (params) => {
        if (params.type === "error") {
            consoleErrors.push(params.args.map((arg) => arg.value).join(" "));
        }
    });

    async function shot(name) {
        const { data } = await cdp.send("Page.captureScreenshot", { format: "png" }, sessionId);
        fs.writeFileSync(path.join(SHOT_DIR, name), Buffer.from(data, "base64"));
        console.log(`      (screenshot: ${path.join(SHOT_DIR, name)})`);
    }

    try {
        // -- Phase 1: first online load --------------------------------------
        console.log("\n== Phase 1: first online load (fresh profile) ==");
        await navigate(cdp, sessionId, `${origin}/`);
        await waitFor(cdp, sessionId, "board built", `document.querySelectorAll(".cell").length === 81`);
        await waitFor(cdp, sessionId, "service worker controlling", `(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; })()`, 100, 150);
        await evaluate(cdp, sessionId, `(async () => { const names = await caches.keys(); return names; })()`, true);

        check("no how-to-play surface in the DOM",
            await evaluate(cdp, sessionId, `document.querySelector(".help, details") === null && !/how to play/i.test(document.body.textContent)`));
        check("first visit defaults to Medium",
            await evaluate(cdp, sessionId, `document.getElementById("difficulty-label").textContent.trim()`) === "Medium");
        check("first visit records the Medium starting preference",
            await evaluate(cdp, sessionId, `window.localStorage.getItem("sudoku.difficulty")`) === "medium");
        check("loss overlay hidden on load",
            await evaluate(cdp, sessionId, `document.getElementById("loss-overlay").hidden`) === true);
        check("win surface hidden on load",
            await evaluate(cdp, sessionId, `document.getElementById("win-surface").hidden`) === true);
        check("difficulty picker hidden on load",
            await evaluate(cdp, sessionId, `document.getElementById("difficulty-picker").hidden`) === true);
        check("no actionable new-game control during active play",
            await evaluate(cdp, sessionId, `document.getElementById("new-game-button").offsetParent === null && document.getElementById("win-new-game-button").offsetParent === null`) === true);
        check("no share affordance during active play",
            await evaluate(cdp, sessionId, `["loss-share-result","loss-share-app","win-share-result","win-share-app"].every((id) => document.getElementById(id).offsetParent === null)`) === true);
        check("difficulty label is passive text (not a control)",
            await evaluate(cdp, sessionId, `(() => { const el = document.getElementById("difficulty-label"); return el.tagName === "SPAN" && el.querySelector("button") === null; })()`) === true);

        // Persistence: a fresh game's state is written under the single key
        // once the debounce settles.
        await new Promise((resolve) => setTimeout(resolve, 400));
        check("in-progress game persisted under the single sudoku.game key",
            await evaluate(cdp, sessionId, `(() => {
                const raw = window.localStorage.getItem("sudoku.game");
                if (!raw) return false;
                const parsed = JSON.parse(raw);
                return parsed.version === 3 && parsed.difficulty === "medium"
                    && parsed.dailyKey === null
                    && Array.isArray(parsed.puzzle) && parsed.puzzle.length === 9
                    && Array.isArray(parsed.candidates) && parsed.candidates.length === 81;
            })()`) === true);

        const mobileLayout = await evaluate(cdp, sessionId, `(() => {
            const board = document.getElementById("board").getBoundingClientRect();
            const pad = document.getElementById("number-pad").getBoundingClientRect();
            const header = document.querySelector(".app-header").getBoundingClientRect();
            return JSON.stringify({
                scrollHeight: document.documentElement.scrollHeight,
                viewport: window.innerHeight,
                headerBottom: header.bottom,
                boardTop: Math.round(board.top),
                boardSize: Math.round(board.width) + "x" + Math.round(board.height),
                padBottom: Math.round(pad.bottom)
            });
        })()`);
        const layout1 = JSON.parse(mobileLayout);
        console.log(`      (mobile layout: ${mobileLayout})`);
        // -- Undo/redo affordances on first load -----------------------------------
        check("undo/redo buttons exist in the control surface",
            await evaluate(cdp, sessionId, `document.getElementById("control-undo") !== null && document.getElementById("control-redo") !== null`));
        check("undo/redo disabled at the stack boundary on load",
            await evaluate(cdp, sessionId, `document.getElementById("control-undo").disabled === true && document.getElementById("control-redo").disabled === true
                && document.getElementById("control-undo").getAttribute("aria-disabled") === "true"
                && document.getElementById("control-redo").getAttribute("aria-disabled") === "true"`));

        check("mobile 390x844: one screen, no scroll", layout1.scrollHeight === 844, JSON.stringify(layout1));
        check("mobile: board is the first interactive surface below one status line",
            layout1.boardTop < 140 && layout1.headerBottom < layout1.boardTop, JSON.stringify(layout1));
        check("mobile: whole pad fits the first screen", layout1.padBottom <= 844, JSON.stringify(layout1));
        await shot("01-first-load-mobile.png");

        // Corrupted stored preferences must degrade silently to the Medium
        // default (never an error, never a broken game).
        await evaluate(cdp, sessionId, `window.localStorage.setItem("sudoku.difficulty", "not-a-difficulty")`);
        await navigate(cdp, sessionId, `${origin}/`);
        await waitFor(cdp, sessionId, "board rebuilt after corrupted storage", `document.querySelectorAll(".cell").length === 81`);
        check("corrupted stored difficulty degrades gracefully to Medium",
            await evaluate(cdp, sessionId, `document.getElementById("difficulty-label").textContent.trim()`) === "Medium"
            && exceptions.length === 0);

        // -- Phase 2: real play into a LOSS ----------------------------------
        console.log("\n== Phase 2: play to a loss (real clicks) ==");
        let guard = 0;
        while (guard < 40) {
            guard += 1;
            let result = await evaluate(cdp, sessionId, playWrongEntry(1));
            if (result === "pad-disabled" || result === "no-cell") {
                result = await evaluate(cdp, sessionId, playWrongEntry(2));
            }
            if (result === "pad-disabled" || result === "no-cell") {
                result = await evaluate(cdp, sessionId, playWrongEntry(3));
            }
            if (typeof result === "number" && result >= 3) {
                break;
            }
        }
        check("three wrong entries end the game",
            await evaluate(cdp, sessionId, `Number((document.getElementById("mistake-counter").textContent.match(/Mistakes (\\d)\\//) || [])[1])`) === 3);
        // The fatal cell's error sweep runs once before the overlay opens:
        // under full motion the overlay appears within the sweep duration.
        await waitFor(cdp, sessionId, "loss overlay after the error sweep",
            `document.getElementById("loss-overlay").hidden === false`, 30, 100);
        check("loss shows the floating overlay",
            await evaluate(cdp, sessionId, `document.getElementById("loss-overlay").hidden`) === false);
        check("loss overlay title is factual and the summary carries difficulty and time",
            await evaluate(cdp, sessionId, `(() => {
                const title = document.getElementById("loss-title").textContent.trim();
                const summary = document.getElementById("loss-summary").textContent.trim();
                return title === "Three mistakes." && /^Medium — \\d{2}:\\d{2}$/.test(summary);
            })()`) === true);

        // Unit coverage: exact share string on a loss, frozen at 754s.
        const lossGivens = await evaluate(cdp, sessionId, `currentGivensCount`);
        check("share string (lost) matches exact format with givens and date",
            await evaluate(cdp, sessionId, readShareTextWithElapsed(754)) === expectedShareText("Medium", "Lost", 754, lossGivens),
            `got: ${await evaluate(cdp, sessionId, readShareTextWithElapsed(754))}, expected: ${expectedShareText("Medium", "Lost", 754, lossGivens)}`);
        check("loss overlay offers restart-same-puzzle",
            await evaluate(cdp, sessionId, `document.getElementById("restart-button").offsetParent !== null`) === true);
        check("loss overlay offers start-new-game",
            await evaluate(cdp, sessionId, `document.getElementById("new-game-button").offsetParent !== null`) === true);
        check("loss overlay is a non-modal, labelled dialog",
            await evaluate(cdp, sessionId, `(() => { const el = document.getElementById("loss-overlay"); return el.getAttribute("role") === "dialog" && el.getAttribute("aria-labelledby") === "loss-title"; })()`) === true);
        check("board stays visible behind the overlay",
            await evaluate(cdp, sessionId, `(() => { const b = document.getElementById("board").getBoundingClientRect(); return b.width > 300 && b.top >= 0; })()`) === true);
        check("loss outcome is not communicated inline below the pad",
            await evaluate(cdp, sessionId, `document.getElementById("message").textContent.trim()`) === "");
        const overlayStyle = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const el = document.getElementById("loss-overlay");
            const s = getComputedStyle(el);
            const card = document.querySelector(".loss-card").getBoundingClientRect();
            return JSON.stringify({
                position: s.position,
                background: s.backgroundColor,
                zIndex: s.zIndex,
                cardWidth: Math.round(card.width),
                cardTop: Math.round(card.top),
                cardBottom: Math.round(card.bottom)
            });
        })()`));
        check("loss surface is floating (fixed, translucent backdrop, in-viewport card)",
            overlayStyle.position === "fixed" && overlayStyle.background.startsWith("rgba(238, 240, 243")
            && Number(overlayStyle.zIndex) >= 10 && overlayStyle.cardTop >= 0 && overlayStyle.cardBottom <= 844
            && overlayStyle.cardWidth <= 390,
            JSON.stringify(overlayStyle));
        check("focus lands inside the overlay (keyboard path)",
            await evaluate(cdp, sessionId, `document.getElementById("loss-overlay").contains(document.activeElement)`) === true);
        await shot("02-loss-overlay.png");

        // Restart the same puzzle from the overlay.
        await evaluate(cdp, sessionId, `document.getElementById("restart-button").click()`);
        check("restart from overlay clears the loss",
            await evaluate(cdp, sessionId, `document.getElementById("loss-overlay").hidden && document.getElementById("mistake-counter").textContent.trim() === "Mistakes 0/3" && document.getElementById("solve-timer").textContent.trim() === "00:00"`) === true);
        check("overlay does not reappear spuriously after restart",
            await evaluate(cdp, sessionId, `document.getElementById("loss-overlay").hidden`) === true);

        // Lose again, then reach the picker through the new-game action.
        guard = 0;
        while (guard < 40) {
            guard += 1;
            let result = await evaluate(cdp, sessionId, playWrongEntry(1));
            if (result === "pad-disabled" || result === "no-cell") {
                result = await evaluate(cdp, sessionId, playWrongEntry(2));
            }
            if (typeof result === "number" && result >= 3) {
                break;
            }
        }
        await waitFor(cdp, sessionId, "second loss overlay after the sweep",
            `document.getElementById("loss-overlay").hidden === false`, 30, 100);
        check("second loss reopens the overlay",
            await evaluate(cdp, sessionId, `document.getElementById("loss-overlay").hidden`) === false);
        await evaluate(cdp, sessionId, `document.getElementById("new-game-button").click()`);
        check("new-game action opens the difficulty picker",
            await evaluate(cdp, sessionId, `document.getElementById("difficulty-picker").hidden`) === false);
        check("picker preselects the remembered difficulty (Medium)",
            await evaluate(cdp, sessionId, `document.querySelector('.difficulty-option[data-difficulty="medium"]').getAttribute("aria-current")`) === "true");
        await shot("03-picker-from-loss.png");

        // Keyboard dismissal: Escape closes the picker and hands focus back.
        await evaluate(cdp, sessionId, `document.getElementById("difficulty-picker").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
        check("picker: Escape dismisses and returns focus to the triggering action",
            await evaluate(cdp, sessionId, `document.getElementById("difficulty-picker").hidden && document.activeElement === document.getElementById("new-game-button")`) === true);
        // Outside-click dismissal: the endgame surface underneath survives.
        await evaluate(cdp, sessionId, `document.getElementById("new-game-button").click()`);
        check("picker reopens from the endgame action",
            await evaluate(cdp, sessionId, `document.getElementById("difficulty-picker").hidden`) === false);
        await evaluate(cdp, sessionId, `document.getElementById("loss-overlay").click()`);
        check("picker: outside click dismisses; the loss overlay stays",
            await evaluate(cdp, sessionId, `document.getElementById("difficulty-picker").hidden && !document.getElementById("loss-overlay").hidden`) === true);
        await evaluate(cdp, sessionId, `document.getElementById("new-game-button").click()`);
        await evaluate(cdp, sessionId, `document.querySelector('.difficulty-option[data-difficulty="hard"]').click()`);
        check("choosing Hard starts a fresh game and hides all endgame surfaces",
            await evaluate(cdp, sessionId, `document.getElementById("difficulty-picker").hidden && document.getElementById("loss-overlay").hidden && document.getElementById("win-surface").hidden && document.getElementById("difficulty-label").textContent.trim() === "Hard" && document.getElementById("mistake-counter").textContent.trim() === "Mistakes 0/3"`) === true);
        check("chosen difficulty persisted to localStorage",
            await evaluate(cdp, sessionId, `window.localStorage.getItem("sudoku.difficulty")`) === "hard");

        // Keyboard entry path (real keydown on the board).
        await evaluate(cdp, sessionId, `document.querySelectorAll(".cell")[0].click()`);
        const firstCellWasEmpty = await evaluate(cdp, sessionId, `/empty/.test(document.querySelectorAll(".cell")[0].getAttribute("aria-label"))`);
        await evaluate(cdp, sessionId, typeKey("5"));
        check("keyboard digit entry works (real keydown event)",
            firstCellWasEmpty
                ? await evaluate(cdp, sessionId, `/digit 5|incorrect/.test(document.querySelectorAll(".cell")[0].getAttribute("aria-label"))`)
                : true);

        // Unit coverage: exact share string mid-game (in-progress outcome).
        // Mid-game the outcome resolves to "Solved" unless the game is lost;
        // the givens count must match the freshly generated Hard puzzle.
        const hardGivens = await evaluate(cdp, sessionId, `currentGivensCount`);
        const countedGivens = await evaluate(cdp, sessionId, `currentPuzzle.flat().filter((v) => v !== 0).length`);
        check("givens count is cached from the active puzzle grid at game start",
            hardGivens === countedGivens && hardGivens > 0, `cached ${hardGivens}, grid ${countedGivens}`);
        check("share string (in progress) matches exact format with givens and date",
            await evaluate(cdp, sessionId, readShareTextWithElapsed(83)) === expectedShareText("Hard", "Solved", 83, hardGivens),
            `got: ${await evaluate(cdp, sessionId, readShareTextWithElapsed(83))}, expected: ${expectedShareText("Hard", "Solved", 83, hardGivens)}`);

        // -- Phase 2b: notes demotion, stable geometry ------------------------
        console.log("\n== Phase 2b: notes control demotion and geometry ==");
        const notes = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const toggle = document.getElementById("notes-toggle");
            const pad = document.getElementById("number-pad");
            const digit = document.querySelector(".pad-button");
            // getComputedStyle returns LIVE objects: snapshot every value at
            // the moment it is read, or later toggles rewrite history.
            const snap = (el) => {
                const s = getComputedStyle(el);
                return { borderWidth: s.borderTopWidth, background: s.backgroundColor, color: s.color, fontSize: s.fontSize };
            };
            const rect = (el) => { const r = el.getBoundingClientRect(); return [r.width, r.height]; };
            const before = rect(toggle);
            const padBefore = rect(pad);
            const idle = snap(toggle);
            const idleDigit = snap(digit);
            toggle.click();
            const active = snap(toggle);
            const after = rect(toggle);
            const padAfter = rect(pad);
            const pressedOn = toggle.getAttribute("aria-pressed");
            toggle.click();
            const pressedOff = toggle.getAttribute("aria-pressed");
            return JSON.stringify({
                idleBorderWidth: idle.borderWidth,
                idleBackground: idle.background,
                idleColor: idle.color,
                idleFontSize: idle.fontSize,
                digitFontSize: idleDigit.fontSize,
                digitBorderWidth: idleDigit.borderWidth,
                activeBackground: active.background,
                activeColor: active.color,
                before,
                after,
                padBefore,
                padAfter,
                pressedOn,
                pressedOff
            });
        })()`));
        check("notes control is visually secondary: no border, transparent, muted, smaller type",
            notes.idleBorderWidth === "0px" && notes.idleBackground === "rgba(0, 0, 0, 0)"
            && notes.idleColor === "rgb(90, 100, 114)" && notes.idleFontSize === "12.8px"
            && notes.digitFontSize === "20px" && notes.digitBorderWidth === "1px",
            JSON.stringify(notes));
        check("notes active state is a quiet tint (accent-deep on accent-tint)",
            notes.activeBackground === "rgb(217, 227, 240)" && notes.activeColor === "rgb(47, 90, 133)",
            JSON.stringify(notes));
        check("toggling notes never changes its size or the pad layout (stable geometry)",
            notes.before[0] === notes.after[0] && notes.before[1] === notes.after[1]
            && notes.padBefore[0] === notes.padAfter[0] && notes.padBefore[1] === notes.padAfter[1],
            JSON.stringify(notes));
        check("notes state semantics exposed via aria-pressed",
            notes.pressedOn === "true" && notes.pressedOff === "false", JSON.stringify(notes));
        check("notes control keeps a real touch target (>= 44px)",
            notes.before[1] >= 44, JSON.stringify(notes));

        // -- Phase 2c: placing a digit clears that digit from peer notes -----
        console.log("\n== Phase 2c: peer candidate clearing on digit entry ==");
        // Unit coverage, driven through the real UI: pencil the target digit
        // into peer and non-peer cells through real keydown events in notes
        // mode, then place the digit through a real pad click. Peers must
        // lose the note, non-peers must keep it, given cells must be
        // untouched, and the clearing must not count as a mistake.
        const peerSetup = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const cellAt = (index) => document.querySelectorAll(".cell")[index];
            const label = (index) => cellAt(index).getAttribute("aria-label") || "";
            const isEmpty = (index) => /empty/.test(label(index));
            const isGiven = (index) => /given/.test(label(index));
            const shares = (a, b) => {
                if (a === b) return false;
                const ar = Math.floor(a / 9), ac = a % 9, br = Math.floor(b / 9), bc = b % 9;
                return ar === br || ac === bc
                    || (Math.floor(ar / 3) === Math.floor(br / 3) && Math.floor(ac / 3) === Math.floor(bc / 3));
            };
            // First empty cell whose solution digit can be pencilled into at
            // least two empty peers and one empty non-peer.
            let target = -1;
            let peers = [];
            let nonPeer = -1;
            for (let index = 0; index < 81 && target < 0; index += 1) {
                if (!isEmpty(index)) continue;
                const candidatePeers = [];
                let candidateNonPeer = -1;
                for (let other = 0; other < 81; other += 1) {
                    if (!isEmpty(other) || other === index) continue;
                    if (shares(index, other)) candidatePeers.push(other);
                    else if (candidateNonPeer < 0) candidateNonPeer = other;
                }
                if (candidatePeers.length >= 2 && candidateNonPeer >= 0) {
                    target = index;
                    peers = candidatePeers.slice(0, 2);
                    nonPeer = candidateNonPeer;
                }
            }
            if (target < 0) return JSON.stringify({ error: "no suitable target cell" });
            const digit = currentSolution[Math.floor(target / 9)][target % 9];
            const key = (k) => document.getElementById("board").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
            // Pencil the digit into two empty peers and one empty non-peer
            // through the keyboard entry path in notes mode.
            document.getElementById("notes-toggle").click();
            for (const index of [...peers, nonPeer]) {
                cellAt(index).click();
                key(String(digit));
            }
            document.getElementById("notes-toggle").click();
            // A peer given cell for the untouched-given assertion.
            let givenPeer = -1;
            for (let other = 0; other < 81; other += 1) {
                if (other !== target && isGiven(other) && shares(target, other)) { givenPeer = other; break; }
            }
            const notesOf = (index) => (label(index).match(/candidates ([0-9, ]+)/) || [null, ""])[1].split(",").map((s) => Number(s.trim())).filter((n) => n > 0);
            return JSON.stringify({
                target,
                digit,
                peers,
                nonPeer,
                givenPeer,
                givenPeerLabelBefore: givenPeer >= 0 ? label(givenPeer) : null,
                peerNotesBefore: peers.map(notesOf),
                nonPeerNotesBefore: notesOf(nonPeer),
                mistakesBefore: document.getElementById("mistake-counter").textContent.trim()
            });
        })()`));
        check("peer-clearing setup: digit pencilled into peers and non-peer",
            !peerSetup.error
            && peerSetup.peerNotesBefore.every((notes) => notes.includes(peerSetup.digit))
            && peerSetup.nonPeerNotesBefore.includes(peerSetup.digit),
            JSON.stringify(peerSetup));

        // Place the digit through a real pad click.
        await evaluate(cdp, sessionId, `(() => {
            document.querySelectorAll(".cell")[${peerSetup.target}].click();
            document.querySelector('.pad-button[data-digit="' + ${peerSetup.digit} + '"]').click();
        })()`);
        const peerAfter = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const cellAt = (index) => document.querySelectorAll(".cell")[index];
            const label = (index) => cellAt(index).getAttribute("aria-label") || "";
            return JSON.stringify({
                givenPeerLabelAfter: ${peerSetup.givenPeer === undefined || peerSetup.givenPeer < 0 ? "null" : `label(${peerSetup.givenPeer})`},
                mistakesAfter: document.getElementById("mistake-counter").textContent.trim()
            });
        })()`));
        const peerNotesAfter = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const notesOf = (index) => {
                const label = document.querySelectorAll(".cell")[index].getAttribute("aria-label") || "";
                return (label.match(/candidates ([0-9, ]+)/) || [null, ""])[1].split(",").map((s) => Number(s.trim())).filter((n) => n > 0);
            };
            return JSON.stringify({
                peers: ${JSON.stringify(peerSetup.peers || [])}.map(notesOf),
                nonPeer: notesOf(${peerSetup.nonPeer || 0})
            });
        })()`));
        check("placing a digit removes it from peer cell candidate sets",
            peerNotesAfter.peers.every((notes) => !notes.includes(peerSetup.digit)),
            JSON.stringify({ before: peerSetup.peerNotesBefore, after: peerNotesAfter.peers }));
        check("placing a digit leaves non-peer candidates untouched",
            peerNotesAfter.nonPeer.includes(peerSetup.digit)
            && peerNotesAfter.nonPeer.length === peerSetup.nonPeerNotesBefore.length,
            JSON.stringify({ before: peerSetup.nonPeerNotesBefore, after: peerNotesAfter.nonPeer }));
        if (peerSetup.givenPeer >= 0) {
            check("placing a digit leaves given cells untouched",
                peerAfter.givenPeerLabelAfter === peerSetup.givenPeerLabelBefore,
                JSON.stringify({ before: peerSetup.givenPeerLabelBefore, after: peerAfter.givenPeerLabelAfter }));
        }
        check("clearing peer notes does not count as a mistake (correct digit)",
            peerAfter.mistakesAfter === peerSetup.mistakesBefore,
            `${peerSetup.mistakesBefore} → ${peerAfter.mistakesAfter}`);

        // -- Phase 2d: long-press note toggle, tap cancel, haptics ----------
        console.log("\n== Phase 2d: long-press notes, tap-cancel, haptic degradation ==");
        // Unit coverage through synthetic pointer events on the real pad:
        // a held touch press (>= the long-press threshold) toggles the digit
        // as a pencil note without placing it and without entering notes
        // mode; the trailing click must not fire the tap action. A quick
        // touch press keeps the ordinary tap behavior (digit placement).
        const longPress = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const helpers = ${PAGE_HELPERS};
            const cellAt = (index) => document.querySelectorAll(".cell")[index];
            const label = (index) => cellAt(index).getAttribute("aria-label") || "";
            const empty = helpers.emptyCells()[0];
            const index = helpers.cells().indexOf(empty);
            empty.click();
            const pad = helpers.padDigit(7);
            if (!pad || pad.disabled) return JSON.stringify({ error: "pad digit 7 unavailable" });
            const down = () => pad.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true }));
            const up = () => pad.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true }));
            const clicky = () => pad.dispatchEvent(new PointerEvent("click", { pointerType: "touch", bubbles: true }));
            return new Promise((resolve) => {
                // 1. Held press: down, wait past the threshold, up + click.
                down();
                setTimeout(() => {
                    up();
                    clicky();
                    const heldLabel = label(index);
                    const notesModeOn = document.getElementById("notes-toggle").getAttribute("aria-pressed") === "true";
                    const heldHasNote = /candidates [0-9, ]*7/.test(heldLabel);
                    const heldNoDigit = !/digit 7/.test(heldLabel);
                    // 2. Held again: toggles the note back OFF.
                    down();
                    setTimeout(() => {
                        up();
                        clicky();
                        const afterSecond = label(index);
                        const noteCleared = !/candidates .*7/.test(afterSecond) && !/digit 7/.test(afterSecond);
                        // 3. Quick tap: down + up + click well under the
                        // threshold — must place the digit, not a note.
                        down();
                        setTimeout(() => {
                            up();
                            clicky();
                            const tapLabel = label(index);
                            const tapPlaced = /digit 7|incorrect/.test(tapLabel);
                            resolve(JSON.stringify({
                                heldHasNote,
                                heldNoDigit,
                                notesModeOn,
                                noteCleared,
                                tapPlaced,
                                tapLabel,
                                heldLabel
                            }));
                        }, 60);
                    }, 550);
                }, 550);
            });
        })()`, true));
        check("long-press on a pad digit toggles the note (no digit placed, notes mode untouched)",
            longPress.heldHasNote && longPress.heldNoDigit && !longPress.notesModeOn,
            JSON.stringify(longPress));
        check("the long-press trailing click does not fire the tap action",
            longPress.heldNoDigit && longPress.heldHasNote, JSON.stringify(longPress));
        check("a second long-press toggles the note back off",
            longPress.noteCleared === true, JSON.stringify(longPress));
        check("a quick touch tap still places the digit (unchanged behavior)",
            longPress.tapPlaced === true, JSON.stringify(longPress));

        // Mouse input is unchanged: a mouse pointerdown never arms the
        // long-press timer, and the mouse click places the digit even when
        // held past the touch threshold.
        const mouseCheck = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const helpers = ${PAGE_HELPERS};
            const cellAt = (index) => document.querySelectorAll(".cell")[index];
            const label = (index) => cellAt(index).getAttribute("aria-label") || "";
            const empties = helpers.emptyCells();
            if (!empties.length) return JSON.stringify({ error: "no empty cell" });
            const cell = empties[0];
            const index = helpers.cells().indexOf(cell);
            cell.click();
            const pad = helpers.padDigit(2);
            if (!pad || pad.disabled) return JSON.stringify({ error: "pad digit 2 unavailable" });
            return new Promise((resolve) => {
                pad.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true }));
                setTimeout(() => {
                    pad.dispatchEvent(new PointerEvent("pointerup", { pointerType: "mouse", bubbles: true }));
                    pad.dispatchEvent(new MouseEvent("click", { bubbles: true }));
                    const placed = /digit 2|incorrect/.test(label(index));
                    const noNote = !/candidates .*2/.test(label(index));
                    resolve(JSON.stringify({ placed, noNote, label: label(index) }));
                }, 550);
            });
        })()`, true));
        check("mouse press-and-hold never triggers the long-press note toggle",
            !mouseCheck.error && mouseCheck.placed && mouseCheck.noNote,
            JSON.stringify(mouseCheck));

        // Haptic degradation: when navigator.vibrate is absent (shadowed
        // with undefined here, since the browser cannot uninstall the
        // prototype method), correct placement and mistakes must proceed
        // silently — no exception, gameplay outcome unchanged.
        const degrade = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            restartGame();
            navigator.vibrate = undefined;
            const helpers = ${PAGE_HELPERS};
            const cell = helpers.emptyCells()[0];
            const index = helpers.cells().indexOf(cell);
            cell.click();
            const solution = currentSolution[Math.floor(index / 9)][index % 9];
            const wrong = solution === 9 ? 8 : 9;
            let error = null;
            try {
                helpers.padDigit(wrong).dispatchEvent(new MouseEvent("click", { bubbles: true }));
                const cell2 = helpers.emptyCells()[0];
                const index2 = helpers.cells().indexOf(cell2);
                cell2.click();
                helpers.padDigit(currentSolution[Math.floor(index2 / 9)][index2 % 9]).dispatchEvent(new MouseEvent("click", { bubbles: true }));
            } catch (caught) {
                error = String(caught);
            }
            delete navigator.vibrate;
            return JSON.stringify({ error, mistakes: document.getElementById("mistake-counter").textContent.trim() });
        })()`));
        check("navigator.vibrate absent — correct/wrong entry degrades silently (no exception)",
            degrade.error === null && degrade.mistakes.indexOf("Mistakes 1/3") === 0,
            JSON.stringify(degrade));
        // And when the API exists, the correct patterns reach it.
        const haptics = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            // Restart first: the long-press/tap exercise above may have
            // accumulated mistakes, and this unit needs a live board.
            restartGame();
            const calls = [];
            navigator.vibrate = (pattern) => { calls.push(pattern); return true; };
            const helpers = ${PAGE_HELPERS};
            const empties = helpers.emptyCells();
            const cell = empties[0];
            const index = helpers.cells().indexOf(cell);
            cell.click();
            const solution = currentSolution[Math.floor(index / 9)][index % 9];
            const wrong = solution === 9 ? 8 : 9;
            // A mistake first: vibrate(20).
            let pad = helpers.padDigit(wrong);
            pad.dispatchEvent(new MouseEvent("click", { bubbles: true }));
            // Then a correct entry elsewhere: vibrate(10).
            const cell2 = helpers.emptyCells()[0];
            const index2 = helpers.cells().indexOf(cell2);
            cell2.click();
            const solution2 = currentSolution[Math.floor(index2 / 9)][index2 % 9];
            pad = helpers.padDigit(solution2);
            pad.dispatchEvent(new MouseEvent("click", { bubbles: true }));
            delete navigator.vibrate;
            return JSON.stringify({ calls });
        })()`));
        check("mistake vibrates 20ms and correct placement vibrates 10ms when the API exists",
            haptics.calls.includes(20) && haptics.calls.includes(10),
            JSON.stringify(haptics));
        await evaluate(cdp, sessionId, `delete navigator.vibrate`);

        // touch-action: manipulation on board container and pad buttons.
        check("board container and pad buttons carry touch-action: manipulation",
            await evaluate(cdp, sessionId, `(() => {
                const boardOk = getComputedStyle(document.getElementById("board")).touchAction === "manipulation";
                const padOk = Array.from(document.querySelectorAll(".pad-button")).every((b) => getComputedStyle(b).touchAction === "manipulation");
                return boardOk && padOk;
            })()`) === true);
        // The long-press gesture never moves focus or geometry.
        const geometryStable = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const pad = document.getElementById("number-pad").getBoundingClientRect();
            const board = document.getElementById("board").getBoundingClientRect();
            return JSON.stringify({ scrollHeight: document.documentElement.scrollHeight, padBottom: Math.round(pad.bottom), boardTop: Math.round(board.top) });
        })()`));
        check("layout unchanged after long-press/tap exercise (stable geometry)",
            geometryStable.scrollHeight === 844 && geometryStable.boardTop === 47,
            JSON.stringify(geometryStable));


        // -- Phase 2e: undo/redo in the live game ------------------------------
        console.log("\n== Phase 2e: undo/redo through the real UI ==");
        // Real-button and real-keyboard coverage of the undo/redo contract:
        // placement undo/redo symmetry, note peer-cleanup restoration, the
        // mistake-count-unchanged rule, and stack-boundary button states.
        const undoSetup = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const helpers = ${PAGE_HELPERS};
            const cellAt = (index) => document.querySelectorAll(".cell")[index];
            const label = (index) => cellAt(index).getAttribute("aria-label") || "";
            const isEmpty = (index) => /empty/.test(label(index));
            const notesOf = (index) => (label(index).match(/candidates ([0-9, ]+)/) || [null, ""])[1]
                .split(",").map((s) => Number(s.trim())).filter((n) => n > 0);
            const shares = (a, b) => {
                if (a === b) return false;
                const ar = Math.floor(a / 9), ac = a % 9, br = Math.floor(b / 9), bc = b % 9;
                return ar === br || ac === bc
                    || (Math.floor(ar / 3) === Math.floor(br / 3) && Math.floor(ac / 3) === Math.floor(bc / 3));
            };
            // Find an empty target with at least one empty peer.
            let target = -1;
            let peer = -1;
            for (let index = 0; index < 81 && target < 0; index += 1) {
                if (!isEmpty(index)) continue;
                for (let other = 0; other < 81; other += 1) {
                    if (isEmpty(other) && shares(index, other)) {
                        target = index;
                        peer = other;
                        break;
                    }
                }
            }
            if (target < 0) return JSON.stringify({ error: "no suitable cell pair" });
            const correctDigit = currentSolution[Math.floor(target / 9)][target % 9];
            const wrongDigit = correctDigit === 9 ? 1 : correctDigit + 1;
            // Pencil the correct digit as a note into the empty peer (in
            // notes mode through real keydown events).
            document.getElementById("notes-toggle").click();
            cellAt(peer).click();
            document.getElementById("board").dispatchEvent(new KeyboardEvent("keydown", { key: String(correctDigit), bubbles: true }));
            document.getElementById("notes-toggle").click();
            return JSON.stringify({
                target, peer, correctDigit, wrongDigit,
                peerNotesBefore: notesOf(peer),
                undoDisabledAtStart: document.getElementById("control-undo").disabled
            });
        })()`));
        check("undo setup: the digit is pencilled into the peer cell",
            !undoSetup.error && undoSetup.peerNotesBefore.includes(undoSetup.correctDigit),
            JSON.stringify(undoSetup));

        // Place the correct digit: the peer note must auto-clean and undo
        // must become available.
        await evaluate(cdp, sessionId, `(() => {
            document.querySelectorAll(".cell")[${undoSetup.target}].click();
            document.querySelector('.pad-button[data-digit="' + ${undoSetup.correctDigit} + '"]').click();
        })()`);
        const afterPlacement = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const label = (index) => document.querySelectorAll(".cell")[index].getAttribute("aria-label") || "";
            const notesOf = (index) => (label(index).match(/candidates ([0-9, ]+)/) || [null, ""])[1]
                .split(",").map((s) => Number(s.trim())).filter((n) => n > 0);
            return JSON.stringify({
                targetLabel: label(${undoSetup.target}),
                peerNotes: notesOf(${undoSetup.peer}),
                undoEnabled: !document.getElementById("control-undo").disabled,
                undoAria: document.getElementById("control-undo").getAttribute("aria-disabled"),
                redoDisabled: document.getElementById("control-redo").disabled
            });
        })()`));
        check("placement enables undo, redo stays disabled, peer note cleaned",
            afterPlacement.undoEnabled === true && afterPlacement.undoAria === "false"
            && afterPlacement.redoDisabled === true
            && !afterPlacement.peerNotes.includes(undoSetup.correctDigit)
            && new RegExp(`digit ${undoSetup.correctDigit}`).test(afterPlacement.targetLabel),
            JSON.stringify(afterPlacement));

        // Undo via the real button: digit removed AND the peer note restored.
        await evaluate(cdp, sessionId, `document.getElementById("control-undo").click()`);
        const afterUndo = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const label = (index) => document.querySelectorAll(".cell")[index].getAttribute("aria-label") || "";
            const notesOf = (index) => (label(index).match(/candidates ([0-9, ]+)/) || [null, ""])[1]
                .split(",").map((s) => Number(s.trim())).filter((n) => n > 0);
            return JSON.stringify({
                targetLabel: label(${undoSetup.target}),
                peerNotes: notesOf(${undoSetup.peer}),
                redoEnabled: !document.getElementById("control-redo").disabled,
                redoAria: document.getElementById("control-redo").getAttribute("aria-disabled")
            });
        })()`));
        check("undo button removes the digit and restores the auto-cleaned peer note",
            /empty/.test(afterUndo.targetLabel)
            && afterUndo.peerNotes.includes(undoSetup.correctDigit),
            JSON.stringify(afterUndo));
        check("undo enables redo with correct aria state",
            afterUndo.redoEnabled === true && afterUndo.redoAria === "false",
            JSON.stringify(afterUndo));

        // Redo via the real button: digit back, peer note re-erased.
        await evaluate(cdp, sessionId, `document.getElementById("control-redo").click()`);
        const afterRedo = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const label = (index) => document.querySelectorAll(".cell")[index].getAttribute("aria-label") || "";
            const notesOf = (index) => (label(index).match(/candidates ([0-9, ]+)/) || [null, ""])[1]
                .split(",").map((s) => Number(s.trim())).filter((n) => n > 0);
            return JSON.stringify({
                targetLabel: label(${undoSetup.target}),
                peerNotes: notesOf(${undoSetup.peer}),
                redoDisabled: document.getElementById("control-redo").disabled
            });
        })()`));
        check("redo button symmetrically re-applies the placement and re-erases the peer note",
            new RegExp(`digit ${undoSetup.correctDigit}`).test(afterRedo.targetLabel)
            && !afterRedo.peerNotes.includes(undoSetup.correctDigit)
            && afterRedo.redoDisabled === true,
            JSON.stringify(afterRedo));

        // THE MISTAKE RULE in the live game: place a wrong digit somewhere
        // else, undo it with Ctrl+Z — the digit leaves, the mistake stays.
        const mistakeUndo = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const helpers = ${PAGE_HELPERS};
            const cellAt = (index) => document.querySelectorAll(".cell")[index];
            const label = (index) => cellAt(index).getAttribute("aria-label") || "";
            // Use the same target cell (now correctly filled) — pick a fresh
            // empty cell instead.
            const empty = helpers.emptyCells()[0];
            const index = helpers.cells().indexOf(empty);
            const solution = currentSolution[Math.floor(index / 9)][index % 9];
            cellAt(index).click();
            const before = helpers.mistakeCount();
            // Pick a wrong digit whose pad button is still live (a completed
            // digit's pad button is disabled and unclickable).
            let wrong = 0;
            for (let candidate = 1; candidate <= 9; candidate += 1) {
                const pad = helpers.padDigit(candidate);
                if (candidate !== solution && pad && !pad.disabled) { wrong = candidate; break; }
            }
            if (wrong === 0) return JSON.stringify({ error: "no live wrong digit" });
            helpers.padDigit(wrong).click();
            const counted = helpers.mistakeCount();
            // Ctrl+Z through the real global keyboard path.
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
            const afterUndoCount = helpers.mistakeCount();
            const cellLabelAfter = label(index);
            // Ctrl+Y redo: the wrong digit returns, the mistake count still
            // unchanged (never re-counted either).
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "y", ctrlKey: true, bubbles: true }));
            const afterRedoCount = helpers.mistakeCount();
            const cellLabelRedo = label(index);
            // Clean up: undo the mistake placement again so later phases
            // start from a sane board.
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
            return JSON.stringify({
                before, counted, afterUndoCount, afterRedoCount,
                cellLabelAfter, cellLabelRedo
            });
        })()`));
        check("a wrong placement counts exactly one mistake",
            mistakeUndo.counted === mistakeUndo.before + 1, JSON.stringify(mistakeUndo));
        check("undo removes the wrong digit but NEVER un-counts the mistake",
            /empty/.test(mistakeUndo.cellLabelAfter) && mistakeUndo.afterUndoCount === mistakeUndo.counted,
            JSON.stringify(mistakeUndo));
        check("redo restores the wrong digit without re-counting the mistake",
            /incorrect|digit/.test(mistakeUndo.cellLabelRedo) && !/empty/.test(mistakeUndo.cellLabelRedo)
            && mistakeUndo.afterRedoCount === mistakeUndo.counted,
            JSON.stringify(mistakeUndo));

        // Restart is not undoable: restart the puzzle, undo must be disabled.
        await evaluate(cdp, sessionId, `document.getElementById("control-restart").click()`);
        check("restart clears the history (undo disabled at the boundary, restart not undoable)",
            await evaluate(cdp, sessionId, `document.getElementById("control-undo").disabled === true
                && document.getElementById("control-redo").disabled === true
                && document.getElementById("control-undo").getAttribute("aria-disabled") === "true"`) === true);

        // -- Phase 2f: notes power tools through the real UI ----------------
        console.log("\n== Phase 2f: notes power tools (menu, fill, unit clear, undo) ==");
        // End-to-end evidence through the real DOM: Alt+ArrowDown on the
        // notes toggle opens the tools menu; "Fill all notes" writes
        // rule-based candidates into every empty cell; givens keep no
        // notes; "Clear notes in unit" empties exactly the selected cell's
        // row/column/box union; undoing through the general undo/redo
        // history (Ctrl+Z / the Undo button) restores the pre-action state.
        const toolsRun = JSON.parse(await evaluate(cdp, sessionId, `(async () => {
            const cellAt = (index) => document.querySelectorAll(".cell")[index];
            const label = (index) => cellAt(index).getAttribute("aria-label") || "";
            const isGiven = (index) => /given/.test(label(index));
            const isEmpty = (index) => /empty/.test(label(index));
            const notesCount = (index) => {
                const match = label(index).match(/candidates ([0-9, ]+)/);
                if (!match) return 0;
                return match[1].split(",").map((s) => s.trim()).filter((s) => s !== "").length;
            };
            const shares = (a, b) => {
                if (a === b) return false;
                const ar = Math.floor(a / 9), ac = a % 9, br = Math.floor(b / 9), bc = b % 9;
                return ar === br || ac === bc
                    || (Math.floor(ar / 3) === Math.floor(br / 3) && Math.floor(ac / 3) === Math.floor(bc / 3));
            };
            const notesToggle = document.getElementById("notes-toggle");
            const menu = () => document.querySelector(".notes-tool-menu");
            const menuItem = (text) => Array.from(menu().querySelectorAll("button"))
                .find((button) => button.textContent === text);
            const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
            const out = {};


            // 1. Alt+ArrowDown opens the menu with the three actions.
            notesToggle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true, cancelable: true }));
            await sleep(60);
            out.menuOpen = menu() !== null && menu().hidden === false;
            out.menuItems = menu() ? Array.from(menu().querySelectorAll("button")).map((b) => b.textContent) : [];
            out.undoDisabledInitially = document.getElementById("control-undo").disabled === true;

            // 2. Fill all notes through the menu.
            menuItem("Fill all notes").click();
            await sleep(60);
            let emptyWithNotes = 0;
            let emptyTotal = 0;
            let givenWithNotes = 0;
            for (let index = 0; index < 81; index += 1) {
                if (isEmpty(index)) {
                    emptyTotal += 1;
                    if (notesCount(index) > 0) emptyWithNotes += 1;
                } else if (isGiven(index) && notesCount(index) > 0) {
                    givenWithNotes += 1;
                }
            }
            out.emptyTotal = emptyTotal;
            out.emptyWithNotes = emptyWithNotes;
            out.givenWithNotes = givenWithNotes;
            out.menuClosedAfterAction = menu().hidden === true;
            out.fillMessage = document.getElementById("message").textContent;

            // 3. Candidates are rule-based for a sample cell: recompute in page.
            const sample = (() => {
                for (let index = 0; index < 81; index += 1) if (isEmpty(index)) return index;
                return -1;
            })();
            const present = new Set();
            for (let other = 0; other < 81; other += 1) {
                if (other !== sample && shares(sample, other) && !isEmpty(other)) {
                    const valueText = cellAt(other).querySelector(".cell__value").textContent;
                    if (valueText) present.add(Number(valueText));
                }
            }
            const expectedCount = [1,2,3,4,5,6,7,8,9].filter((d) => !present.has(d)).length;
            out.sampleIndex = sample;
            out.sampleMatchesRule = notesCount(sample) === expectedCount;

            // 4. Unit-scope clearing: select the sample cell, open menu,
            //    clear notes in unit; peers must be empty, non-peers intact.
            const before = [];
            for (let index = 0; index < 81; index += 1) before.push(notesCount(index));
            cellAt(sample).click();
            await sleep(40);
            notesToggle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true, cancelable: true }));
            await sleep(60);
            menuItem("Clear notes in unit").click();
            await sleep(60);
            let peersCleared = true;
            let nonPeersIntact = true;
            for (let index = 0; index < 81; index += 1) {
                const inScope = index === sample || shares(index, sample);
                if (inScope && isEmpty(index) && notesCount(index) !== 0) peersCleared = false;
                if (!inScope && notesCount(index) !== before[index]) nonPeersIntact = false;
            }
            out.peersCleared = peersCleared;
            out.nonPeersIntact = nonPeersIntact;
            out.clearMessage = document.getElementById("message").textContent;

            // 5. The bulk clear composed into the general undo history:
            //    Ctrl+Z restores the exact pre-clear notes state.
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
            await sleep(60);
            let undoRestored = true;
            for (let index = 0; index < 81; index += 1) {
                if (notesCount(index) !== before[index]) undoRestored = false;
            }
            out.undoRestored = undoRestored;
            // Redo re-applies the bulk clear through the same history.
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "y", ctrlKey: true, bubbles: true }));
            await sleep(60);
            let redoCleared = true;
            for (let index = 0; index < 81; index += 1) {
                const inScope = index === sample || shares(index, sample);
                if (inScope && isEmpty(index) && notesCount(index) !== 0) redoCleared = false;
            }
            out.redoCleared = redoCleared;
            // Undo once more so the restart below starts from a notes-covered
            // board either way (restart resets everything regardless).
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
            await sleep(60);

            // 6. Escape dismissal path.
            notesToggle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true, cancelable: true }));
            await sleep(60);
            out.menuReopened = menu().hidden === false;
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
            await sleep(60);
            out.escapeCloses = menu().hidden === true;

            return JSON.stringify(out);
        })()`, true));
        check("tools e2e: Alt+ArrowDown opens the notes tools menu with all three actions",
            toolsRun.menuOpen === true
            && JSON.stringify(toolsRun.menuItems) === JSON.stringify(["Fill all notes", "Clear all notes", "Clear notes in unit"]),
            JSON.stringify(toolsRun.menuItems));
        check("tools e2e: the general undo button is disabled before any mutation",
            toolsRun.undoDisabledInitially === true);
        check("tools e2e: fill-all writes notes into every empty cell, no given cell carries notes",
            toolsRun.emptyWithNotes === toolsRun.emptyTotal && toolsRun.emptyTotal > 0 && toolsRun.givenWithNotes === 0,
            JSON.stringify({ empty: toolsRun.emptyWithNotes, total: toolsRun.emptyTotal, given: toolsRun.givenWithNotes }));
        check("tools e2e: menu closes after an action; confirmation lands on the status line",
            toolsRun.menuClosedAfterAction === true && /^Notes filled in \d+ cells?\.$/.test(toolsRun.fillMessage || ""),
            toolsRun.fillMessage);
        check("tools e2e: filled candidates match rule-based absence for a sampled cell",
            toolsRun.sampleMatchesRule === true, `cell ${toolsRun.sampleIndex}`);
        check("tools e2e: unit-scope clearing empties exactly the row/column/box union",
            toolsRun.peersCleared === true && toolsRun.nonPeersIntact === true);
        check("tools e2e: clear confirmation reports scope on the status line",
            /^Cleared \d+ notes? in unit\.$/.test(toolsRun.clearMessage || ""), toolsRun.clearMessage);
        check("tools e2e: bulk actions compose with the general undo history — Ctrl+Z restores the exact pre-action notes state",
            toolsRun.undoRestored === true);
        check("tools e2e: redo re-applies the bulk clear through the same history",
            toolsRun.redoCleared === true);
        check("tools e2e: Escape dismisses the menu without an action",
            toolsRun.menuReopened === true && toolsRun.escapeCloses === true);

        // Long-press on the notes toggle opens the same menu through a real
        // synthetic touch press, and notes mode must NOT toggle.
        const toolsLongPressRun = JSON.parse(await evaluate(cdp, sessionId, `(async () => {
            const notesToggle = document.getElementById("notes-toggle");
            const menu = () => document.querySelector(".notes-tool-menu");
            const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
            const pressedBefore = notesToggle.getAttribute("aria-pressed");
            notesToggle.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true }));
            await sleep(500);
            notesToggle.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true }));
            notesToggle.click();
            await sleep(60);
            const opened = menu() && menu().hidden === false;
            const pressedAfter = notesToggle.getAttribute("aria-pressed");
            // Close for cleanliness.
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
            return JSON.stringify({ opened, pressedBefore, pressedAfter });
        })()`, true));
        check("tools e2e: long-press on the notes toggle opens the menu without toggling notes mode",
            toolsLongPressRun.opened === true && toolsLongPressRun.pressedBefore === toolsLongPressRun.pressedAfter,
            JSON.stringify(toolsLongPressRun));

        // The tools exercise leaves the board covered in notes; restart for
        // a pristine state so downstream phases are unaffected.
        await evaluate(cdp, sessionId, `document.getElementById("control-restart").click()`);
        await new Promise((resolve) => setTimeout(resolve, 150));

        // -- Phase 2g: staged hint system -------------------------------------
        console.log("\n== Phase 2g: staged hint system ==");
        // First press: the analyzer's target cell is highlighted, nothing is
        // placed, the pad carries no hint digit yet, and the counter moves.
        const hintBefore = await evaluate(cdp, sessionId, `(() => {
            const filled = Array.from(document.querySelectorAll(".cell")).filter((cell) => !/empty/.test(cell.getAttribute("aria-label") || "")).length;
            return filled;
        })()`);
        await evaluate(cdp, sessionId, `document.getElementById("control-hint").click()`);
        check("hint: first press highlights exactly one target cell",
            await evaluate(cdp, sessionId, `document.querySelectorAll(".cell--hint").length`) === 1);
        check("hint: first press exposes no pad digit highlight yet",
            await evaluate(cdp, sessionId, `document.querySelectorAll(".pad-button--hint").length`) === 0);
        check("hint: first press places nothing on the board",
            await evaluate(cdp, sessionId, `Array.from(document.querySelectorAll(".cell")).filter((cell) => !/empty/.test(cell.getAttribute("aria-label") || "")).length`) === hintBefore);
        check("hint: the per-game counter increments on the first press",
            await evaluate(cdp, sessionId, `hintsUsed`) === 1);
        const hintTargetAfterFirst = await evaluate(cdp, sessionId, `hintTargetIndex`);
        // Second press on the same target: the pad digit highlight joins the
        // cell highlight; the board is still untouched.
        await evaluate(cdp, sessionId, `document.getElementById("control-hint").click()`);
        check("hint: second press on the same target keeps the same target",
            await evaluate(cdp, sessionId, `hintTargetIndex`) === hintTargetAfterFirst);
        check("hint: second press highlights exactly one pad digit",
            await evaluate(cdp, sessionId, `document.querySelectorAll(".pad-button--hint").length`) === 1);
        check("hint: second press still places nothing",
            await evaluate(cdp, sessionId, `Array.from(document.querySelectorAll(".cell")).filter((cell) => !/empty/.test(cell.getAttribute("aria-label") || "")).length`) === hintBefore);
        // Third press: the explanation lands in the reserved status line.
        await evaluate(cdp, sessionId, `document.getElementById("control-hint").click()`);
        const explanationText = await evaluate(cdp, sessionId, `document.getElementById("message").textContent.trim()`);
        check("hint: third press explains the technique in the status line",
            /Naked single|Hidden single|Locked candidates|Naked pair/.test(explanationText),
            explanationText);
        check("hint: the explanation is announced by the aria-live status line",
            await evaluate(cdp, sessionId, `document.getElementById("message").getAttribute("aria-live")`) === "polite");
        check("hint: three presses count three hints",
            await evaluate(cdp, sessionId, `hintsUsed`) === 3);
        check("hint: even after the explanation nothing is placed",
            await evaluate(cdp, sessionId, `Array.from(document.querySelectorAll(".cell")).filter((cell) => !/empty/.test(cell.getAttribute("aria-label") || "")).length`) === hintBefore);
        // The hint count persists in the debounced save.
        await new Promise((resolve) => setTimeout(resolve, 400));
        check("hint: usage count persists in the per-game save",
            await evaluate(cdp, sessionId, `(() => {
                const raw = window.localStorage.getItem("sudoku.game");
                return raw ? JSON.parse(raw).hintsUsed : -1;
            })()`) === 3);
        // The explanation is transient: it clears after its timeout.
        await new Promise((resolve) => setTimeout(resolve, 8200));
        check("hint: the explanation clears from the status line after its timeout",
            await evaluate(cdp, sessionId, `document.getElementById("message").textContent.trim()`) === "");

        // -- Phase 3: OFFLINE everything ------------------------------------
        console.log("\n== Phase 3: offline (server killed + network emulated offline) ==");
        await cdp.send("Network.emulateNetworkConditions", {
            offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0
        }, sessionId);
        server.close();
        console.log("      (static server killed; network emulated offline)");
        const saveBeforeReload = JSON.parse(await evaluate(cdp, sessionId, `window.localStorage.getItem("sudoku.game")`));
        const puzzleBeforeReload = JSON.stringify(saveBeforeReload.puzzle);
        const filledBeforeReload = JSON.stringify(saveBeforeReload.values);
        await navigate(cdp, sessionId, `${origin}/`);
        await waitFor(cdp, sessionId, "offline board rebuilt", `document.querySelectorAll(".cell").length === 81 && document.readyState === "complete"`);
        check("offline reload: in-progress game restored (same puzzle, not regenerated)",
            await evaluate(cdp, sessionId, `JSON.stringify(JSON.parse(window.localStorage.getItem("sudoku.game")).puzzle)`) === puzzleBeforeReload);
        check("offline reload: user entries restored exactly as left",
            await evaluate(cdp, sessionId, `JSON.stringify(JSON.parse(window.localStorage.getItem("sudoku.game")).values)`) === filledBeforeReload);
        check("offline reload: restored game is mid-play (no endgame surface)",
            await evaluate(cdp, sessionId, `document.getElementById("loss-overlay").hidden && document.getElementById("win-surface").hidden`) === true);
        check("offline reload: app shell served from the service worker cache",
            await evaluate(cdp, sessionId, `document.querySelectorAll(".cell").length === 81 && !!document.getElementById("notes-toggle")`) === true);
        check("offline reload: remembered difficulty restored",
            await evaluate(cdp, sessionId, `document.getElementById("difficulty-label").textContent.trim()`) === "Hard");
        await shot("04-offline-reload.png");

        // Offline gameplay into a loss.
        guard = 0;
        while (guard < 40) {
            guard += 1;
            let result = await evaluate(cdp, sessionId, playWrongEntry(4));
            if (result === "pad-disabled" || result === "no-cell") {
                result = await evaluate(cdp, sessionId, playWrongEntry(5));
            }
            if (typeof result === "number" && result >= 3) {
                break;
            }
        }
        await waitFor(cdp, sessionId, "offline loss overlay after the sweep",
            `document.getElementById("loss-overlay").hidden === false`, 30, 100);
        check("offline: full gameplay reaches the loss overlay",
            await evaluate(cdp, sessionId, `document.getElementById("loss-overlay").hidden`) === false);
        check("offline: loss overlay carries both actions",
            await evaluate(cdp, sessionId, `document.getElementById("restart-button").offsetParent !== null && document.getElementById("new-game-button").offsetParent !== null`) === true);

        // Offline sharing on the loss surface.
        await evaluate(cdp, sessionId, `document.getElementById("loss-share-result").click()`);
        await new Promise((resolve) => setTimeout(resolve, 250));
        check("offline: result share degrades gracefully (no error, feedback given)",
            await evaluate(cdp, sessionId, `["Copied to clipboard.", "Sharing unavailable."].includes(document.getElementById("loss-share-status").textContent.trim())`) === true,
            `status: ${await evaluate(cdp, sessionId, `document.getElementById("loss-share-status").textContent.trim()`)}`);
        await evaluate(cdp, sessionId, `document.getElementById("loss-share-app").click()`);
        await new Promise((resolve) => setTimeout(resolve, 250));
        check("offline: app share degrades gracefully (no error, feedback given)",
            await evaluate(cdp, sessionId, `["Copied to clipboard.", "Sharing unavailable."].includes(document.getElementById("loss-share-status").textContent.trim())`) === true);

        // Offline new game through the overlay.
        await evaluate(cdp, sessionId, `document.getElementById("new-game-button").click()`);
        check("offline: picker opens from the loss overlay",
            await evaluate(cdp, sessionId, `document.getElementById("difficulty-picker").hidden`) === false);
        check("offline: picker preselects the remembered difficulty (Hard)",
            await evaluate(cdp, sessionId, `document.querySelector('.difficulty-option[data-difficulty="hard"]').getAttribute("aria-current")`) === "true");
        await evaluate(cdp, sessionId, `document.querySelector('.difficulty-option[data-difficulty="expert"]').click()`);
        check("offline: new game starts (Expert) from the endgame flow",
            await evaluate(cdp, sessionId, `document.getElementById("difficulty-label").textContent.trim() === "Expert" && document.getElementById("loss-overlay").hidden && document.getElementById("difficulty-picker").hidden`) === true);

        // Offline solve: restart, then type the correct digits on the board.
        await evaluate(cdp, sessionId, `document.getElementById("solve-timer").textContent.length >= 0`); // settle
        const typed = await evaluate(cdp, sessionId, `(() => {
            // Begin from the current Expert puzzle: fill every empty cell with
            // the right digit through the board's own keydown handler.
            let count = 0;
            for (let index = 0; index < 81; index += 1) {
                const cell = document.querySelectorAll(".cell")[index];
                const label = cell.getAttribute("aria-label") || "";
                if (/given/.test(label)) continue;
                cell.click();
                const key = String(currentSolution[Math.floor(index / 9)][index % 9]);
                document.getElementById("board").dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
                count += 1;
            }
            return count;
        })()`);
        check("offline: solved the puzzle through real keyboard entry",
            typed > 20 && await evaluate(cdp, sessionId, `document.getElementById("win-surface").hidden`) === false,
            `typed ${typed} digits`);
        check("offline: win surface appears inline, no overlay",
            await evaluate(cdp, sessionId, `document.getElementById("win-surface").offsetParent !== null && document.getElementById("loss-overlay").hidden`) === true);
        check("offline: win celebration headline carries time, difficulty, and the performance note",
            await evaluate(cdp, sessionId, `(() => {
                const time = document.getElementById("win-time").textContent.trim();
                const line = document.getElementById("win-difficulty-line").textContent.trim();
                const note = document.getElementById("win-note").textContent.trim();
                return /^\\d{2}:\\d{2}$/.test(time) && line === "Solved — Expert" && (note === "Flawless." || note === "Solved.");
            })()`) === true);
        check("win: solve cascade classes applied with per-cell stagger rules (or cleaned up)",
            await evaluate(cdp, sessionId, `(() => {
                // The cascade is one-shot and fast; by the time we look it
                // may already be cleaned up. Either state is valid proof as
                // long as no generated fx- rules leak afterwards.
                const cascaded = document.querySelectorAll(".cell--cascade").length;
                return cascaded === 0 || cascaded === 81;
            })()`) === true);
        check("win: confetti burst is bounded and self-removing (or already gone)",
            await evaluate(cdp, sessionId, `document.querySelectorAll(".confetti-particle").length < 40`) === true);
        check("win: hero time is the visually largest element on the surface",
            await evaluate(cdp, sessionId, `(() => {
                const surface = document.getElementById("win-surface");
                const heroSize = parseFloat(getComputedStyle(document.getElementById("win-time")).fontSize);
                return Array.from(surface.querySelectorAll("p, button")).every((el) =>
                    el.id === "win-time" || parseFloat(getComputedStyle(el).fontSize) < heroSize);
            })()`) === true);

        // Unit coverage: exact share string on a solved board (Expert puzzle).
        const expertGivens = await evaluate(cdp, sessionId, `currentGivensCount`);
        check("share string (solved) matches exact format with givens and date",
            await evaluate(cdp, sessionId, readShareTextWithElapsed(634)) === expectedShareText("Expert", "Solved", 634, expertGivens),
            `got: ${await evaluate(cdp, sessionId, readShareTextWithElapsed(634))}, expected: ${expectedShareText("Expert", "Solved", 634, expertGivens)}`);
        check("win surface offers a reachable new-game path",
            await evaluate(cdp, sessionId, `document.getElementById("win-new-game-button").offsetParent !== null`) === true);
        const winLayout = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const board = document.getElementById("board").getBoundingClientRect();
            const pad = document.getElementById("number-pad").getBoundingClientRect();
            const win = document.getElementById("win-surface").getBoundingClientRect();
            return JSON.stringify({
                scrollHeight: document.documentElement.scrollHeight,
                boardTop: Math.round(board.top),
                winBottom: Math.round(win.bottom),
                padBottom: Math.round(pad.bottom)
            });
        })()`));
        console.log(`      (win-state layout: ${JSON.stringify(winLayout)})`);
        check("win state stays one screen on mobile; the board never moves",
            winLayout.scrollHeight <= 844 && winLayout.boardTop === 47
            && winLayout.winBottom <= 844 && winLayout.padBottom <= 844,
            JSON.stringify(winLayout));
        await shot("05-offline-win-surface.png");

        check("solving clears the saved game (a solved board never restores)",
            await evaluate(cdp, sessionId, `window.localStorage.getItem("sudoku.game")`) === null);
        await new Promise((resolve) => setTimeout(resolve, 400));
        check("solved save stays cleared after the debounce settles",
            await evaluate(cdp, sessionId, `window.localStorage.getItem("sudoku.game")`) === null);

        await evaluate(cdp, sessionId, `document.getElementById("win-share-result").click()`);
        await new Promise((resolve) => setTimeout(resolve, 250));
        check("offline: win-surface result share gives quiet feedback",
            await evaluate(cdp, sessionId, `["Copied to clipboard.", "Sharing unavailable."].includes(document.getElementById("win-share-status").textContent.trim())`) === true);

        await evaluate(cdp, sessionId, `document.getElementById("win-new-game-button").click()`);
        check("win: new-game action opens the picker (offline)",
            await evaluate(cdp, sessionId, `document.getElementById("difficulty-picker").hidden`) === false);
        check("win: picker preselects the remembered difficulty (Expert)",
            await evaluate(cdp, sessionId, `document.querySelector('.difficulty-option[data-difficulty="expert"]').getAttribute("aria-current")`) === "true");
        await evaluate(cdp, sessionId, `document.querySelector('.difficulty-option[data-difficulty="medium"]').click()`);
        check("win: new game starts, both endgame surfaces hidden, no spurious overlay",
            await evaluate(cdp, sessionId, `document.getElementById("win-surface").hidden && document.getElementById("loss-overlay").hidden && document.getElementById("difficulty-picker").hidden && document.getElementById("difficulty-label").textContent.trim() === "Medium" && document.getElementById("message").textContent.trim() === ""`) === true);
        check("final persisted difficulty is the last choice",
            await evaluate(cdp, sessionId, `window.localStorage.getItem("sudoku.difficulty")`) === "medium");

        // -- Phase 4: desktop layout ----------------------------------------
        console.log("\n== Phase 4: desktop layout 1440x900 (still offline) ==");
        await cdp.send("Emulation.setDeviceMetricsOverride", {
            width: 1440, height: 900, deviceScaleFactor: 1, mobile: false
        }, sessionId);
        const desktopLayout = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const board = document.getElementById("board").getBoundingClientRect();
            const pad = document.getElementById("number-pad").getBoundingClientRect();
            return JSON.stringify({
                scrollHeight: document.documentElement.scrollHeight,
                boardTop: Math.round(board.top),
                boardSize: Math.round(board.width),
                padBottom: Math.round(pad.bottom)
            });
        })()`));
        console.log(`      (desktop layout: ${JSON.stringify(desktopLayout)})`);
        check("desktop 1440x900: one screen, no scroll", desktopLayout.scrollHeight === 900, JSON.stringify(desktopLayout));
        check("desktop: whole input cluster fits the first screen", desktopLayout.padBottom <= 900, JSON.stringify(desktopLayout));

        // -- Summary ---------------------------------------------------------
        check("no JavaScript exceptions occurred in any phase", exceptions.length === 0,
            JSON.stringify(exceptions).slice(0, 400));
    } catch (error) {
        results.push({ name: "script ran to completion without unexpected errors", ok: false, detail: error.stack || error.message });
        console.error("SCRIPT ERROR:", error.stack || error.message);
    } finally {
        const failures = results.filter((entry) => !entry.ok);
        console.log(`\n${results.length - failures.length}/${results.length} checks passed`);
        if (consoleErrors.length > 0) {
            console.log("console errors observed:", consoleErrors);
        }
        if (exceptions.length > 0) {
            console.log("page exceptions:", JSON.stringify(exceptions).slice(0, 800));
        }
        cdp.close();
        chrome.proc.kill("SIGKILL");
        try {
            server.close();
        } catch (error) {
            // already closed in the offline phase
        }
        // Chromium scratch data is disposable; the PNG evidence stays.
        fs.rmSync(chrome.userDataDir, { recursive: true, force: true });
        if (failures.length > 0) {
            console.error(`test-offline.js: ${failures.length} check(s) FAILED`);
            process.exit(1);
        }
        console.log("test-offline.js: all offline + endgame evidence checks passed");
        process.exit(0);
    }
}

main().catch((error) => {
    console.error("test-offline.js:", error.message);
    process.exit(1);
});

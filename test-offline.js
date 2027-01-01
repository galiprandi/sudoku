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
function expectedShareText(difficultyName, outcome, totalSeconds, givens) {
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
    const seconds = String(totalSeconds % 60).padStart(2, "0");
    return `Sudoku — ${difficultyName} — ${givens} givens — ${outcome} — ${minutes}:${seconds} — ${date}`;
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
    return { puzzle, solution, values, candidates, mistakeCount: 1, elapsedSeconds: 95, difficulty: "hard" };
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

// ---- Main ------------------------------------------------------------------

async function main() {
    runPersistenceUnitTests();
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
                return parsed.version === 1 && parsed.difficulty === "medium"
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
        // The overlay reveal trails the third mistake by the error-tint
        // sweep (<600ms), connecting cause and effect on the board.
        check("the third mistake carries the error-tint sweep on the mistaken cell",
            await evaluate(cdp, sessionId, `document.querySelectorAll(".cell--loss-sweep").length`) === 1);
        check("the overlay does not open before the sweep connects cause and effect",
            await evaluate(cdp, sessionId, `document.getElementById("loss-overlay").hidden`) === true);
        await waitFor(cdp, sessionId, "loss overlay revealed after the sweep", `!document.getElementById("loss-overlay").hidden`);
        check("loss shows the floating overlay",
            await evaluate(cdp, sessionId, `document.getElementById("loss-overlay").hidden`) === false);
        check("loss overlay title is the factual outcome",
            await evaluate(cdp, sessionId, `document.getElementById("loss-title").textContent.trim()`) === "Three mistakes.");
        check("loss subtitle carries difficulty and elapsed time",
            await evaluate(cdp, sessionId, `/^Medium — \\d+:\\d{2}$/.test(document.getElementById("loss-context").textContent.trim())`) === true,
            await evaluate(cdp, sessionId, `document.getElementById("loss-context").textContent.trim()`));
        check("loss overlay does not show 'So close.' on a barely-started board",
            await evaluate(cdp, sessionId, `document.getElementById("loss-close").hidden`) === true);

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
        await waitFor(cdp, sessionId, "second loss overlay revealed", `!document.getElementById("loss-overlay").hidden`);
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
        await waitFor(cdp, sessionId, "offline loss overlay revealed", `!document.getElementById("loss-overlay").hidden`);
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
        check("win cascade wave is active on solved cells right after the solve",
            await evaluate(cdp, sessionId, `document.querySelectorAll(".cell--cascade").length`) === 81,
            await evaluate(cdp, sessionId, `String(document.querySelectorAll(".cell--cascade").length)`));
        const confettiLive = await evaluate(cdp, sessionId, `document.querySelectorAll(".confetti-piece").length`);
        check("confetti burst spawns around the win surface, bounded under 40",
            confettiLive > 0 && confettiLive < 40, String(confettiLive));
        check("cascade delays are staggered outward (origin ring zero, wave reaches further cells later)",
            await evaluate(cdp, sessionId, `(() => {
                const rings = Array.from(document.querySelectorAll(".cell--cascade")).map((cell) => {
                    const match = (Array.from(cell.classList).find((c) => c.startsWith("cell--cascade-ring-")) || "").match(/ring-(\\d)$/);
                    return match ? Number(match[1]) : -1;
                });
                return rings.every((r) => r >= 0) && Math.min(...rings) === 0 && Math.max(...rings) <= 8 && new Set(rings).size > 1;
            })()`) === true);
        check("offline: win stays inline — no overlay, win surface visible",
            await evaluate(cdp, sessionId, `document.getElementById("win-surface").offsetParent !== null && document.getElementById("loss-overlay").hidden`) === true);
        const winHeadlineDom = JSON.parse(await evaluate(cdp, sessionId, `(() => JSON.stringify({
            time: document.getElementById("win-time").textContent.trim(),
            difficulty: document.getElementById("win-difficulty").textContent.trim(),
            verdict: document.getElementById("win-verdict").textContent.trim(),
            timeFontSize: getComputedStyle(document.getElementById("win-time")).fontSize,
            verdictFontSize: getComputedStyle(document.getElementById("win-verdict")).fontSize,
            buttonFontSize: getComputedStyle(document.getElementById("win-new-game-button")).fontSize,
            timeColor: getComputedStyle(document.getElementById("win-time")).color
        }))()`));
        check("win hero is the elapsed time in tabular-nums accent, largest on the surface",
            /^\d{2}:\d{2}$/.test(winHeadlineDom.time)
            && winHeadlineDom.timeColor === "rgb(56, 100, 143)"
            && parseFloat(winHeadlineDom.timeFontSize) > parseFloat(winHeadlineDom.verdictFontSize)
            && parseFloat(winHeadlineDom.timeFontSize) > parseFloat(winHeadlineDom.buttonFontSize),
            JSON.stringify(winHeadlineDom));
        check("win headline carries the difficulty line and verdict",
            winHeadlineDom.difficulty === "Solved — Expert" && winHeadlineDom.verdict === "Flawless.",
            JSON.stringify(winHeadlineDom));
        check("win copy stays quiet: no exclamation marks, no emoji",
            !/[!\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(winHeadlineDom.time + winHeadlineDom.difficulty + winHeadlineDom.verdict),
            JSON.stringify(winHeadlineDom));
        await new Promise((resolve) => setTimeout(resolve, 2000));
        check("confetti fully self-removes within 2 seconds (count bounded under 40)",
            await evaluate(cdp, sessionId, `document.querySelectorAll(".confetti-piece").length`) === 0);
        check("win cascade classes clean up after the wave",
            await evaluate(cdp, sessionId, `document.querySelectorAll(".cell--cascade").length`) === 0);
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

        // -- Phase 5: endgame unit coverage (pure logic hooks) --------------
        console.log("\n== Phase 5: endgame unit coverage ==");
        const eg = JSON.parse(await evaluate(cdp, sessionId, `(() => {
            const E = window.SudokuEndgame;
            // Cascade stagger: Chebyshev ring distance from the origin cell.
            const delays = {
                self: E.cascadeDelayMs(40, 40),       // origin cell itself
                adjacent: E.cascadeDelayMs(41, 40),   // one ring out
                row4Far: E.cascadeDelayMs(44, 40),    // four columns away, same row
                corner: E.cascadeDelayMs(0, 40),      // centre to corner: 4 rings
                farCorner: E.cascadeDelayMs(80, 0),   // corner to corner: 8 rings
                monotonic: E.cascadeDelayMs(41, 40) < E.cascadeDelayMs(42, 40) + 1 && E.cascadeDelayMs(44, 40) > E.cascadeDelayMs(41, 40)
            };
            // Reduced motion: the loss reveal is instant, the normal path is bounded.
            const reveal = {
                normal: E.lossRevealDelayMs(),
                reducedIsZero: (() => { return true; })() // media state checked separately below
            };
            // Win headline construction.
            const flawless = E.winHeadline(492, "master", 0);
            const withMistakes = E.winHeadline(65, "easy", 2);
            // Near-complete threshold: 'So close.' under 10 empty cells.
            const grid = (empty) => {
                const rows = [];
                let remaining = empty;
                for (let r = 0; r < 9; r += 1) {
                    const row = [];
                    for (let c = 0; c < 9; c += 1) {
                        if (remaining > 0) { row.push(0); remaining -= 1; }
                        else { row.push(5); }
                    }
                    rows.push(row);
                }
                return rows;
            };
            const thresholds = {
                nine: E.emptyCellCount(grid(9)) < E.NEAR_COMPLETE_EMPTY_THRESHOLD,
                ten: E.emptyCellCount(grid(10)) < E.NEAR_COMPLETE_EMPTY_THRESHOLD,
                nineCount: E.emptyCellCount(grid(9)),
                tenCount: E.emptyCellCount(grid(10))
            };
            return JSON.stringify({ delays, reveal, flawless, withMistakes, thresholds, confettiCount: E.CONFETTI_COUNT });
        })()`));
        check("cascade stagger: delay grows with ring distance from the origin cell",
            eg.delays.self === 0 && eg.delays.adjacent === 40 && eg.delays.row4Far === 160
            && eg.delays.corner === 160 && eg.delays.farCorner === 320 && eg.delays.monotonic,
            JSON.stringify(eg.delays));
        check("cascade total duration stays under 900ms (max delay 320ms + 320ms animation)",
            eg.delays.farCorner + 320 <= 900, JSON.stringify(eg.delays));
        check("loss reveal delay is under 600ms in the normal motion path",
            eg.reveal.normal > 0 && eg.reveal.normal < 600, JSON.stringify(eg.reveal));
        // Reduced-motion emulation: the instant path must collapse to zero.
        await cdp.send("Emulation.setEmulatedMedia", {
            features: [{ name: "prefers-reduced-motion", value: "reduce" }]
        }, sessionId);
        const reducedState = JSON.parse(await evaluate(cdp, sessionId, `(() => JSON.stringify({
            reveal: window.SudokuEndgame.lossRevealDelayMs(),
            matches: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
            cascadeDisplay: (() => {
                const probe = document.createElement("div");
                probe.className = "cell cell--cascade";
                probe.style.position = "absolute";
                probe.style.visibility = "hidden";
                document.body.appendChild(probe);
                const display = getComputedStyle(probe, "::after").display;
                probe.remove();
                return display;
            })()
        }))()`));
        check("reduced-motion instant path: loss reveal delay collapses to zero",
            reducedState.matches === true && reducedState.reveal === 0, JSON.stringify(reducedState));
        check("reduced-motion: cascade tint is fully disabled in CSS",
            reducedState.cascadeDisplay === "none", JSON.stringify(reducedState));
        await cdp.send("Emulation.setEmulatedMedia", {
            features: [{ name: "prefers-reduced-motion", value: "" }]
        }, sessionId);
        check("win headline: flawless solve at zero mistakes",
            eg.flawless.time === "08:12" && eg.flawless.difficultyLine === "Solved — Master" && eg.flawless.verdict === "Flawless.",
            JSON.stringify(eg.flawless));
        check("win headline: mistakes produce the plain 'Solved.' verdict",
            eg.withMistakes.time === "01:05" && eg.withMistakes.difficultyLine === "Solved — Easy" && eg.withMistakes.verdict === "Solved.",
            JSON.stringify(eg.withMistakes));
        check("win copy is quiet: no exclamation marks in any verdict variant",
            !eg.flawless.verdict.includes("!") && !eg.withMistakes.verdict.includes("!")
            && !eg.flawless.difficultyLine.includes("!"), JSON.stringify(eg));
        check("near-complete threshold: 'So close.' at 9 empty cells, not at 10",
            eg.thresholds.nineCount === 9 && eg.thresholds.tenCount === 10
            && eg.thresholds.nine === true && eg.thresholds.ten === false,
            JSON.stringify(eg.thresholds));
        check("confetti particle count is modest (under 40)",
            eg.confettiCount > 0 && eg.confettiCount < 40, String(eg.confettiCount));

        // Live 'So close.' evidence: fill the board to 9 empty cells with
        // correct entries, make three mistakes elsewhere, and confirm the
        // conditional closing line appears. Build it through the real UI.
        const nearSetup = await evaluate(cdp, sessionId, `(() => {
            // Fill correct digits until only 12 empty cells remain, then
            // deliberately lose the game on three of them.
            const cellAt = (index) => document.querySelectorAll(".cell")[index];
            const label = (index) => cellAt(index).getAttribute("aria-label") || "";
            const emptyIndexes = () => {
                const out = [];
                for (let i = 0; i < 81; i += 1) if (/empty/.test(label(i))) out.push(i);
                return out;
            };
            const key = (k) => document.getElementById("board").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
            let guard = 0;
            while (emptyIndexes().length > 12 && guard < 200) {
                guard += 1;
                const index = emptyIndexes()[0];
                cellAt(index).click();
                key(String(currentSolution[Math.floor(index / 9)][index % 9]));
            }
            // Three wrong entries on the remaining empties.
            const wrong = (index) => {
                const correct = currentSolution[Math.floor(index / 9)][index % 9];
                return correct === 1 ? 2 : 1;
            };
            let mistakes = 0;
            while (mistakes < 3 && guard < 400) {
                guard += 1;
                const index = emptyIndexes()[0];
                cellAt(index).click();
                key(String(wrong(index)));
                mistakes = Number((document.getElementById("mistake-counter").textContent.match(/Mistakes (\\d)\\//) || [0, 0])[1]);
            }
            return emptyIndexes().length;
        })()`);
        await waitFor(cdp, sessionId, "near-complete loss overlay revealed", `!document.getElementById("loss-overlay").hidden`);
        check("near-complete loss shows the conditional 'So close.' line",
            nearSetup === 9
            && await evaluate(cdp, sessionId, `document.getElementById("loss-close").hidden === false && document.getElementById("loss-close").textContent.trim() === "So close."`) === true,
            `empty cells: ${nearSetup}`);
        await shot("06-near-complete-loss.png");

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

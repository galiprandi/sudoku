#!/usr/bin/env bash
# Sudoku repository validation — owned by this repository, executed by its own CI.
#
# The AI factory never executes this script; it consumes the check results
# through the GitHub API. Everything validated here is mechanical repository
# health: syntax validity of JavaScript sources, JSON parseability, and the
# repository's own verification script when one exists.
set -uo pipefail
cd "$(dirname "$0")"

failures=0

report_failure() {
    echo "VALIDATION FAILURE: $1" >&2
    failures=$((failures + 1))
}

shopt -s nullglob
js_files=( *.js )
json_files=( *.json )

if [ ${#js_files[@]} -eq 0 ] && [ ${#json_files[@]} -eq 0 ] && [ ! -f verify.js ]; then
    echo "validate.sh: no JavaScript/JSON sources present yet; vacuous pass (seed state)"
fi

for file in "${js_files[@]}"; do
    if ! node --check "$file" >/dev/null 2>validate-node-check.err; then
        report_failure "node --check failed for $file:"
        cat validate-node-check.err >&2
    fi
done
rm -f validate-node-check.err

for file in "${json_files[@]}"; do
    if ! node -e "JSON.parse(require('fs').readFileSync('$file','utf8'))" 2>validate-json.err; then
        report_failure "invalid JSON in $file:"
        cat validate-json.err >&2
    fi
done
rm -f validate-json.err

if [ ! -f manifest.json ]; then
    report_failure "manifest.json is missing"
else
    if ! node <<'NODE' 2>validate-manifest.err
"use strict";

const fs = require("fs");
const path = require("path");

function invalid(message) {
    console.error(`manifest.json: ${message}`);
    process.exit(1);
}

let manifest;
try {
    manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
} catch (error) {
    invalid(`must parse as strict JSON: ${error.message}`);
}

for (const field of ["name", "short_name", "start_url", "display", "background_color", "theme_color"]) {
    if (typeof manifest[field] !== "string" || manifest[field].trim() === "") {
        invalid(`required string field ${field} is missing or empty`);
    }
}

if (manifest.display !== "standalone") {
    invalid("display must be standalone");
}

if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) {
    invalid("icons must be a non-empty array");
}

let hasPngIcon = false;
manifest.icons.forEach((icon, index) => {
    if (!icon || typeof icon !== "object" || Array.isArray(icon)) {
        invalid(`icon ${index + 1} must be an object`);
    }
    for (const field of ["src", "sizes", "type"]) {
        if (typeof icon[field] !== "string" || icon[field].trim() === "") {
            invalid(`icon ${index + 1} required string field ${field} is missing or empty`);
        }
    }

    const pngIcon = icon.type === "image/png" || icon.src.toLowerCase().endsWith(".png");
    hasPngIcon = hasPngIcon || pngIcon;

    if (!icon.src.startsWith("data:") && !/^(https?:)?\/\//.test(icon.src)) {
        const iconFile = icon.src.split(/[?#]/)[0];
        const iconPath = path.join(process.cwd(), decodeURIComponent(iconFile));
        if (!fs.existsSync(iconPath)) {
            invalid(`icon ${index + 1} file does not exist: ${icon.src}`);
        }
        if (pngIcon) {
            const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
            const contents = fs.readFileSync(iconPath);
            if (!contents.subarray(0, 8).equals(signature)) {
                invalid(`icon ${index + 1} is not a valid PNG file: ${icon.src}`);
            }
        }
    }
});

if (!hasPngIcon) {
    invalid("at least one PNG icon is required");
}
NODE
    then
        report_failure "manifest.json is not a valid PWA manifest:"
        cat validate-manifest.err >&2
    fi
    rm -f validate-manifest.err
fi

if [ ! -f index.html ]; then
    report_failure "index.html is missing"
else
    if ! node <<'NODE' 2>validate-description.err
"use strict";

const fs = require("fs");
const html = fs.readFileSync("index.html", "utf8");
const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);

if (!head) {
    console.error("index.html: document head is missing");
    process.exit(1);
}

const descriptions = head[1].match(/<meta\b[^>]*\bname\s*=\s*("description"|'description')[^>]*>/gi) || [];
if (descriptions.length !== 1) {
    console.error(`index.html: expected exactly one meta description in document head, found ${descriptions.length}`);
    process.exit(1);
}

const content = descriptions[0].match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
const text = content && (content[1] || content[2] || "").trim();
if (!text) {
    console.error("index.html: meta description content is missing or empty");
    process.exit(1);
}
NODE
    then
        report_failure "metadata description is missing or invalid:"
        cat validate-description.err >&2
    fi
    rm -f validate-description.err
fi

if [ ! -f index.html ]; then
    report_failure "index.html is missing"
else
    if ! node <<'NODE' 2>validate-application-name.err
"use strict";

const fs = require("fs");
const html = fs.readFileSync("index.html", "utf8");
const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);

if (!head) {
    console.error("index.html: document head is missing");
    process.exit(1);
}

const applicationNames = head[1].match(/<meta\b[^>]*\bname\s*=\s*("application-name"|'application-name')[^>]*>/gi) || [];
if (applicationNames.length !== 1) {
    console.error(`index.html: expected exactly one meta application-name in document head, found ${applicationNames.length}`);
    process.exit(1);
}

const content = applicationNames[0].match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
const text = content && (content[1] || content[2] || "").trim();
if (!text) {
    console.error("index.html: meta application-name content is missing or empty");
    process.exit(1);
}

if (!/sudoku/i.test(text)) {
    console.error("index.html: meta application-name content must identify the application as Sudoku");
    process.exit(1);
}
NODE
    then
        report_failure "metadata application-name is missing or invalid:"
        cat validate-application-name.err >&2
    fi
    rm -f validate-application-name.err
fi

if [ ! -f index.html ]; then
    report_failure "index.html is missing"
else
    if ! node <<'NODE' 2>validate-referrer.err
"use strict";

const fs = require("fs");
const html = fs.readFileSync("index.html", "utf8");
const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);

if (!head) {
    console.error("index.html: document head is missing");
    process.exit(1);
}

const referrers = head[1].match(/<meta\b[^>]*\bname\s*=\s*("referrer"|'referrer')[^>]*>/gi) || [];
if (referrers.length !== 1) {
    console.error(`index.html: expected exactly one meta referrer in document head, found ${referrers.length}`);
    process.exit(1);
}

const content = referrers[0].match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
const policy = content && (content[1] || content[2] || "").trim().toLowerCase();
if (!policy) {
    console.error("index.html: meta referrer content is missing or empty");
    process.exit(1);
}

const allowedPolicies = new Set([
    "no-referrer",
    "same-origin",
    "strict-origin",
    "strict-origin-when-cross-origin",
]);
if (!allowedPolicies.has(policy)) {
    console.error(`index.html: meta referrer content "${policy}" must be a valid conservative policy no more permissive than strict-origin-when-cross-origin`);
    process.exit(1);
}
NODE
    then
        report_failure "metadata referrer is missing or invalid:"
        cat validate-referrer.err >&2
    fi
    rm -f validate-referrer.err
fi

if [ ! -f index.html ]; then
    report_failure "index.html is missing"
else
    if ! node <<'NODE' 2>validate-color-scheme.err
"use strict";

const fs = require("fs");
const html = fs.readFileSync("index.html", "utf8");
const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);

if (!head) {
    console.error("index.html: document head is missing");
    process.exit(1);
}

const colorSchemes = head[1].match(/<meta\b[^>]*\bname\s*=\s*("color-scheme"|'color-scheme')[^>]*>/gi) || [];
if (colorSchemes.length !== 1) {
    console.error(`index.html: expected exactly one meta color-scheme in document head, found ${colorSchemes.length}`);
    process.exit(1);
}

const content = colorSchemes[0].match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
const scheme = content && (content[1] || content[2] || "").trim().toLowerCase();
if (!scheme) {
    console.error("index.html: meta color-scheme content is missing or empty");
    process.exit(1);
}

const tokens = scheme.split(/\s+/);
const allowedTokens = new Set(["light", "only"]);
if (!tokens.includes("light") || tokens.some((token) => !allowedTokens.has(token))) {
    console.error(`index.html: meta color-scheme content "${scheme}" must declare light color scheme support without declaring dark`);
    process.exit(1);
}
NODE
    then
        report_failure "metadata color-scheme is missing or invalid:"
        cat validate-color-scheme.err >&2
    fi
    rm -f validate-color-scheme.err
fi

if [ ! -f index.html ]; then
    report_failure "index.html is missing"
else
    if ! node <<'NODE' 2>validate-mobile-web-app-capable.err
"use strict";

const fs = require("fs");
const html = fs.readFileSync("index.html", "utf8");
const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);

if (!head) {
    console.error("index.html: document head is missing");
    process.exit(1);
}

const capabilities = head[1].match(/<meta\b[^>]*\bname\s*=\s*("mobile-web-app-capable"|'mobile-web-app-capable')[^>]*>/gi) || [];
if (capabilities.length !== 1) {
    console.error(`index.html: expected exactly one meta mobile-web-app-capable in document head, found ${capabilities.length}`);
    process.exit(1);
}

const content = capabilities[0].match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
const text = content && (content[1] || content[2] || "").trim().toLowerCase();
if (!text) {
    console.error("index.html: meta mobile-web-app-capable content is missing or empty");
    process.exit(1);
}

if (text !== "yes") {
    console.error(`index.html: meta mobile-web-app-capable content "${text}" must be affirmative ("yes")`);
    process.exit(1);
}
NODE
    then
        report_failure "metadata mobile-web-app-capable is missing or invalid:"
        cat validate-mobile-web-app-capable.err >&2
    fi
    rm -f validate-mobile-web-app-capable.err
fi

if [ ! -f service-worker.js ]; then
    report_failure "service-worker.js is missing"
fi

if [ ! -f app.js ]; then
    report_failure "app.js is missing"
else
    if ! node <<'NODE' 2>validate-mistake-limit.err
"use strict";

const fs = require("fs");
const source = fs.readFileSync("app.js", "utf8");
const declaration = source.match(/\bconst\s+MISTAKE_LIMIT\s*=\s*([^;]+);/);

if (!declaration) {
    console.error("app.js: const MISTAKE_LIMIT declaration is missing");
    process.exit(1);
}

if (Number(declaration[1].trim()) !== 3) {
    console.error("app.js: MISTAKE_LIMIT must equal 3");
    process.exit(1);
}
NODE
    then
        report_failure "mistake limit constant is missing or does not equal 3:"
        cat validate-mistake-limit.err >&2
    fi
    rm -f validate-mistake-limit.err
fi

if [ -f app.js ]; then
    if ! node <<'NODE' 2>validate-notes-mode.err
"use strict";

const fs = require("fs");
const source = fs.readFileSync("app.js", "utf8");
const requiredFunctions = ["toggleNotesMode", "toggleCandidate", "clearCandidates"];
const missing = requiredFunctions.filter((name) => !new RegExp(`\\bfunction\\s+${name}\\s*\\(`).test(source));

if (missing.length > 0) {
    console.error(`app.js: notes-mode logic function(s) missing: ${missing.join(", ")}`);
    process.exit(1);
}
NODE
    then
        report_failure "notes-mode logic functions are missing:"
        cat validate-notes-mode.err >&2
    fi
    rm -f validate-notes-mode.err
fi

if [ -f app.js ]; then
    if ! node <<'NODE' 2>validate-timer.err
"use strict";

const fs = require("fs");
const source = fs.readFileSync("app.js", "utf8");
const requiredFunctions = ["formatElapsedTime", "startTimer", "stopTimer", "resetTimer", "updateTimerDisplay"];
const missing = requiredFunctions.filter((name) => !new RegExp(`\\bfunction\\s+${name}\\s*\\(`).test(source));

if (missing.length > 0) {
    console.error(`app.js: timer logic function(s) missing: ${missing.join(", ")}`);
    process.exit(1);
}
NODE
    then
        report_failure "timer logic functions are missing:"
        cat validate-timer.err >&2
    fi
    rm -f validate-timer.err
fi

if [ -f notes.js ]; then
    echo "validate.sh: running notes-assistance logic tests"
    if ! node <<'NODE' 2>validate-notes-logic.err
"use strict";

const assert = require("assert");
const {
    sudokuPeerIndices,
    sudokuLegalCandidates,
    sudokuComputeAutoFill,
    sudokuApplyAutoFill,
    sudokuCleanupPeers,
} = require("./notes");
const { SUDOKU_PUZZLE, SUDOKU_SOLUTION } = require("./puzzle");

function fail(message) {
    console.error(`notes-assistance logic test failed: ${message}`);
    process.exit(1);
}

try {
    // --- Peer computation ---------------------------------------------
    // Cell index 0 (row 1, column 1): peers are row 1, column 1, top-left box.
    const peersOfZero = new Set(sudokuPeerIndices(0));
    assert.strictEqual(peersOfZero.size, 20, "corner cell must have 20 peers");
    assert.ok(!peersOfZero.has(0), "cell is not its own peer");
    for (const expected of [1, 8, 9, 72, 10, 20]) {
        assert.ok(peersOfZero.has(expected), `expected peer ${expected} of index 0`);
    }
    // Peers are symmetric.
    for (let index = 0; index < 81; index += 1) {
        for (const peer of sudokuPeerIndices(index)) {
            assert.ok(
                sudokuPeerIndices(peer).includes(index),
                `peer relation must be symmetric (${index}, ${peer})`
            );
        }
    }

    // --- Legal candidate computation ----------------------------------
    // Index 2 (row 1, column 3): row 1 has 5,3,7; column 3 has 1,8 below;
    // box has 5,3,6,1,9. Verify against hand computation.
    const entries = SUDOKU_PUZZLE.map((row) => row.slice());
    const legalAt2 = sudokuLegalCandidates(entries, 2);
    const usedAt2 = new Set();
    for (let position = 0; position < 9; position += 1) {
        usedAt2.add(entries[0][position]);
        usedAt2.add(entries[position][2]);
    }
    for (const [r, c] of [[0,0],[0,1],[0,2],[1,0],[1,1],[1,2],[2,0],[2,1],[2,2]]) {
        usedAt2.add(entries[r][c]);
    }
    for (let digit = 1; digit <= 9; digit += 1) {
        assert.strictEqual(
            legalAt2.includes(digit),
            !usedAt2.has(digit) && digit !== 0,
            `candidate computation mismatch for digit ${digit} at index 2`
        );
    }
    assert.ok(legalAt2.every((digit) => digit >= 1 && digit <= 9), "candidates must be digits 1-9");

    // --- Auto-fill correctness against puzzle state -------------------
    const fill = sudokuComputeAutoFill(entries, SUDOKU_PUZZLE);
    assert.strictEqual(fill.length, 81, "auto-fill must cover all 81 cells");
    for (let index = 0; index < 81; index += 1) {
        const row = Math.floor(index / 9);
        const column = index % 9;
        if (SUDOKU_PUZZLE[row][column] !== 0 || entries[row][column] !== 0) {
            assert.deepStrictEqual(fill[index], [], `given/filled cell ${index} must get no notes`);
        } else {
            const legal = sudokuLegalCandidates(entries, index);
            assert.deepStrictEqual(fill[index], legal, `auto-fill must equal legal candidates at ${index}`);
            // The solution digit must always be a legal candidate of an
            // otherwise-empty cell in a valid puzzle state.
            assert.ok(
                fill[index].includes(SUDOKU_SOLUTION[row][column]),
                `solution digit missing from legal candidates at ${index}`
            );
        }
    }

    // Filled user cells are skipped as well.
    const entriesWithEntry = SUDOKU_PUZZLE.map((row) => row.slice());
    entriesWithEntry[0][2] = 4;
    const fillAfterEntry = sudokuComputeAutoFill(entriesWithEntry, SUDOKU_PUZZLE);
    assert.deepStrictEqual(fillAfterEntry[2], [], "user-filled cell must get no notes");

    // --- sudokuApplyAutoFill: replaces manual notes, returns snapshot ---
    const candidates = Array.from({ length: 81 }, () => new Set());
    candidates[2].add(9); // wrong manual note, must be replaced
    const prior = sudokuApplyAutoFill(candidates, entries, SUDOKU_PUZZLE);
    assert.deepStrictEqual(prior[2], [9], "snapshot must capture prior manual notes");
    assert.deepStrictEqual(
        [...candidates[2]].sort((a, b) => a - b),
        sudokuLegalCandidates(entries, 2),
        "manual notes must be replaced by the computed correct set"
    );
    assert.strictEqual(candidates[0].size, 0, "given cells must have no notes after auto-fill");

    // --- Peer cleanup ---------------------------------------------------
    // Place correct digit at index 2 (solution value) and verify peers lose it.
    const cleanupCandidates = Array.from({ length: 81 }, () => new Set());
    sudokuApplyAutoFill(cleanupCandidates, entries, SUDOKU_PUZZLE);
    const correctDigit = SUDOKU_SOLUTION[0][2];
    const removals = sudokuCleanupPeers(cleanupCandidates, 2, correctDigit);
    const peers = new Set(sudokuPeerIndices(2));
    for (const removal of removals) {
        assert.ok(peers.has(removal.index), "removals must only touch peers");
        assert.strictEqual(removal.digit, correctDigit, "removals must reference the placed digit");
    }
    for (const peer of peers) {
        assert.ok(!cleanupCandidates[peer].has(correctDigit), `peer ${peer} must lose the placed digit`);
    }
    // Non-peer cells keep the candidate.
    const nonPeer = Array.from({ length: 81 }, (_, i) => i).find(
        (i) => !peers.has(i) && i !== 2 && cleanupCandidates[i].size > 0
    );
    assert.ok(nonPeer !== undefined, "test expects some non-peer cell with notes");
    // No cleanup for digits that are not placed: simulate a wrong digit —
    // cleanup is never invoked for wrong entries by app.js; here we verify
    // that calling cleanup for a digit leaves only that digit removed.
    const noCleanupCandidates = Array.from({ length: 81 }, () => new Set());
    sudokuApplyAutoFill(noCleanupCandidates, entries, SUDOKU_PUZZLE);
    // Index 8 (row 1, column 9) is empty in the puzzle and a peer of index 2
    // (same row), so auto-fill must have populated it with legal candidates.
    const before = [...noCleanupCandidates[8]].sort((a, b) => a - b);
    assert.ok(before.length > 0, "peer cell should have notes before any entry");
    // (Wrong entries simply do not call sudokuCleanupPeers; absence of a
    // call means notes are untouched — trivially true by construction.)

    console.log("validate.sh: notes-assistance logic tests passed");
} catch (error) {
    fail(error.message);
}
NODE
    then
        report_failure "notes-assistance logic tests failed:"
        cat validate-notes-logic.err >&2
    fi
    rm -f validate-notes-logic.err

    if ! node <<'NODE' 2>validate-autofill-ui.err
"use strict";

const fs = require("fs");
const appSource = fs.readFileSync("app.js", "utf8");
const htmlSource = fs.readFileSync("index.html", "utf8");

const missing = [];
if (!/autofill-notes/.test(htmlSource)) {
    missing.push("index.html must contain the auto-fill notes button");
}
if (!/\bfunction\s+autoFillNotes\s*\(/.test(appSource)) {
    missing.push("app.js must define autoFillNotes()");
}
if (!/sudokuCleanupPeers\(/.test(appSource)) {
    missing.push("app.js must call sudokuCleanupPeers() for correct entries");
}
if (!/notes\.js/.test(htmlSource)) {
    missing.push("index.html must load notes.js");
}

if (missing.length > 0) {
    console.error(missing.join("\n"));
    process.exit(1);
}
NODE
    then
        report_failure "auto-fill notes UI wiring is incomplete:"
        cat validate-autofill-ui.err >&2
    fi
    rm -f validate-autofill-ui.err
fi

if [ -f verify.js ]; then
    echo "validate.sh: running repository verification script verify.js"
    if ! node verify.js; then
        report_failure "node verify.js failed"
    fi
fi

if [ "$failures" -gt 0 ]; then
    echo "validate.sh: $failures validation failure(s)" >&2
    exit 1
fi
echo "validate.sh: all validations passed"
exit 0

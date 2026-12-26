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

if [ ! -f hints.js ]; then
    report_failure "hints.js is missing"
else
    if ! node <<'NODE' 2>validate-hints.err
"use strict";

const { candidatesForCell, findNakedSingle, findHiddenSingle, selectHint } = require("./hints");
const { SUDOKU_PUZZLE, SUDOKU_SOLUTION } = require("./puzzle");

function fail(message) {
    console.error(`hints.js logic test failure: ${message}`);
    process.exit(1);
}

// --- Naked single detector ---
// Craft a board where cell (0,0) is empty and every digit except 7
// appears in its row, column, or box. Then 7 must be the naked single.
const nakedGrid = [
    [0, 1, 2, 3, 0, 0, 0, 0, 0],
    [4, 0, 0, 0, 0, 0, 0, 0, 0],
    [5, 0, 0, 0, 0, 0, 0, 0, 0],
    [6, 0, 0, 0, 0, 0, 0, 0, 0],
    [8, 0, 0, 0, 0, 0, 0, 0, 0],
    [9, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0]
];
// digits present for cell (0,0): row has 1,2,3; column has 4,5,6,8,9 — only 7 remains.
{
    const solution = Array.from({ length: 9 }, () => Array(9).fill(0));
    solution[0][0] = 7;
    const candidates = candidatesForCell(nakedGrid, 0);
    if (candidates.length !== 1 || candidates[0] !== 7) {
        fail(`candidatesForCell expected [7] for crafted naked single, got [${candidates.join(",")}]`);
    }
    const naked = findNakedSingle(nakedGrid, solution);
    if (!naked || naked.index !== 0 || naked.digit !== 7) {
        fail(`findNakedSingle expected index 0 digit 7, got ${JSON.stringify(naked)}`);
    }
}

// A board where no cell is a naked single must report none.
{
    const emptyGrid = Array.from({ length: 9 }, () => Array(9).fill(0));
    const solution = Array.from({ length: 9 }, () => Array(9).fill(0));
    if (findNakedSingle(emptyGrid, solution) !== null) {
        fail("findNakedSingle must return null on a board with no naked singles");
    }
}

// Naked single must be rejected when the lone candidate contradicts the solution
// (board contains a player mistake) — a hint must never be incorrect.
{
    const wrongSolution = Array.from({ length: 9 }, () => Array(9).fill(0));
    wrongSolution[0][0] = 3; // solution says 3, candidate is 7 → must not be used
    if (findNakedSingle(nakedGrid, wrongSolution) !== null) {
        fail("findNakedSingle must reject a naked single that contradicts the solution");
    }
}

// --- Hidden single detector ---
// Row 0: digit 5 can only be placed in column 4 because columns 0-3,5-8
// are blocked by a 5 elsewhere in each column (or by occupancy).
{
    // Block digit 5 in every column except column 4 by placing a 5 in each of
    // rows 1..8, one per covered column, so no row or box conflict arises.
    const validGrid = Array.from({ length: 9 }, () => Array(9).fill(0));
    const cover = [[1, 0], [2, 1], [3, 2], [4, 3], [5, 5], [6, 6], [7, 7], [8, 8]];
    for (const [row, column] of cover) {
        validGrid[row][column] = 5;
    }
    // Now in row 0, digit 5 is impossible in columns 0,1,2,3,5,6,7,8 (column conflicts).
    // Only column 4 remains. Verify the detector finds it.
    const solution = Array.from({ length: 9 }, () => Array(9).fill(0));
    solution[0][4] = 5;
    const hidden = findHiddenSingle(validGrid, solution);
    if (!hidden || hidden.index !== 4 || hidden.digit !== 5 || hidden.unitType !== "row") {
        fail(`findHiddenSingle expected index 4 digit 5 in row, got ${JSON.stringify(hidden)}`);
    }
}

// Hidden single must be rejected when it contradicts the solution.
{
    const validGrid = Array.from({ length: 9 }, () => Array(9).fill(0));
    const cover = [[1, 0], [2, 1], [3, 2], [4, 3], [5, 5], [6, 6], [7, 7], [8, 8]];
    for (const [row, column] of cover) {
        validGrid[row][column] = 5;
    }
    const wrongSolution = Array.from({ length: 9 }, () => Array(9).fill(0));
    wrongSolution[0][4] = 6; // solution disagrees → must not be reported
    if (findHiddenSingle(validGrid, wrongSolution) !== null) {
        fail("findHiddenSingle must reject a hidden single that contradicts the solution");
    }
}

// --- Integration: hints against the real puzzle must always match the solution ---
{
    // Simulate solving the puzzle by repeatedly applying hints.
    const grid = SUDOKU_PUZZLE.map((row) => row.slice());
    let steps = 0;
    for (;;) {
        const hint = selectHint(grid, SUDOKU_SOLUTION);
        if (hint === null) {
            break;
        }
        steps += 1;
        const row = Math.floor(hint.index / 9);
        const column = hint.index % 9;
        if (hint.digit !== SUDOKU_SOLUTION[row][column]) {
            fail(`hint at step ${steps} contradicts the solution at row ${row + 1}, column ${column + 1}`);
        }
        if (!["naked-single", "hidden-single", "advanced-fallback"].includes(hint.technique)) {
            fail(`unknown technique label "${hint.technique}"`);
        }
        if (typeof hint.explanation !== "string" || hint.explanation.trim() === "") {
            fail("hint explanation must be a non-empty string");
        }
        grid[row][column] = hint.digit;
        if (steps > 200) {
            fail("hint loop did not terminate");
        }
    }
    for (let row = 0; row < 9; row += 1) {
        for (let column = 0; column < 9; column += 1) {
            if (grid[row][column] !== SUDOKU_SOLUTION[row][column]) {
                fail("repeated hints did not complete the solution");
            }
        }
    }
    if (selectHint(SUDOKU_SOLUTION, SUDOKU_SOLUTION) !== null) {
        fail("selectHint must return null on a complete board");
    }
}
NODE
    then
        report_failure "hint technique detector logic tests failed:"
        cat validate-hints.err >&2
    fi
    rm -f validate-hints.err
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

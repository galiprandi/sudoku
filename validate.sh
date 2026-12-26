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

if [ ! -f index.html ]; then
    report_failure "index.html is missing"
else
    if ! node <<'NODE' 2>validate-number-pad-markup.err
"use strict";

const fs = require("fs");
const html = fs.readFileSync("index.html", "utf8");

if (!/<div\b[^>]*\bid\s*=\s*"number-pad"[^>]*>/.test(html)) {
    console.error("index.html: number pad container element with id \"number-pad\" is missing");
    process.exit(1);
}
NODE
    then
        report_failure "number pad markup is missing or invalid:"
        cat validate-number-pad-markup.err >&2
    fi
    rm -f validate-number-pad-markup.err
fi

if [ -f app.js ]; then
    if ! node <<'NODE' 2>validate-number-pad-wiring.err
"use strict";

const fs = require("fs");
const source = fs.readFileSync("app.js", "utf8");

const requiredFunctions = ["remainingCount", "updateNumberPad"];
const missingFunctions = requiredFunctions.filter((name) => !new RegExp(`\\bfunction\\s+${name}\\s*\\(`).test(source));
if (missingFunctions.length > 0) {
    console.error(`app.js: number pad logic function(s) missing: ${missingFunctions.join(", ")}`);
    process.exit(1);
}

if (!/getElementById\(\s*"number-pad"\s*\)/.test(source)) {
    console.error("app.js: number pad element lookup by id \"number-pad\" is missing");
    process.exit(1);
}

if (!/addEventListener\(\s*"click"[\s\S]{0,200}enterDigit\(digit\)/.test(source)) {
    console.error("app.js: number pad digit buttons are not wired to enterDigit on click");
    process.exit(1);
}

if (!/addEventListener\(\s*"click"[\s\S]{0,200}clearEntry\(\)/.test(source)) {
    console.error("app.js: number pad erase button is not wired to clearEntry on click");
    process.exit(1);
}
NODE
    then
        report_failure "number pad wiring is missing or invalid:"
        cat validate-number-pad-wiring.err >&2
    fi
    rm -f validate-number-pad-wiring.err
fi

if [ ! -f index.html ]; then
    report_failure "index.html is missing"
else
    if ! node <<'NODE' 2>validate-new-game-markup.err
"use strict";

const fs = require("fs");
const html = fs.readFileSync("index.html", "utf8");

if (!/<button\b[^>]*\bid\s*=\s*"new-game-button"[^>]*>/.test(html)) {
    console.error("index.html: new game button element with id \"new-game-button\" is missing");
    process.exit(1);
}

if (!/id\s*=\s*"difficulty-label"/.test(html)) {
    console.error("index.html: difficulty label element with id \"difficulty-label\" is missing");
    process.exit(1);
}

if (!/id\s*=\s*"difficulty-picker"/.test(html)) {
    console.error("index.html: difficulty picker element with id \"difficulty-picker\" is missing");
    process.exit(1);
}

for (const difficulty of ["easy", "medium", "hard", "expert"]) {
    if (!new RegExp(`data-difficulty\\s*=\\s*"${difficulty}"`).test(html)) {
        console.error(`index.html: difficulty option for \"${difficulty}\" is missing`);
        process.exit(1);
    }
}

if (!/<script\b[^>]*\bsrc\s*=\s*"generator\.js"/.test(html)) {
    console.error("index.html: generator.js script tag is missing");
    process.exit(1);
}
NODE
    then
        report_failure "new-game markup is missing or invalid:"
        cat validate-new-game-markup.err >&2
    fi
    rm -f validate-new-game-markup.err
fi

if [ -f app.js ]; then
    if ! node <<'NODE' 2>validate-new-game-wiring.err
"use strict";

const fs = require("fs");
const source = fs.readFileSync("app.js", "utf8");

const requiredFunctions = ["startNewGame", "handleNewGameClick", "resetGameState"];
const missingFunctions = requiredFunctions.filter((name) => !new RegExp(`\\bfunction\\s+${name}\\s*\\(`).test(source));
if (missingFunctions.length > 0) {
    console.error(`app.js: new-game logic function(s) missing: ${missingFunctions.join(", ")}`);
    process.exit(1);
}

if (!/getElementById\(\s*"new-game-button"\s*\)/.test(source)) {
    console.error("app.js: new game button lookup by id \"new-game-button\" is missing");
    process.exit(1);
}

if (!/generatePuzzle\(/.test(source)) {
    console.error("app.js: generator consumption via generatePuzzle() is missing");
    process.exit(1);
}

if (!/confirm\(/.test(source)) {
    console.error("app.js: mid-game discard confirmation is missing");
    process.exit(1);
}
NODE
    then
        report_failure "new-game wiring is missing or invalid:"
        cat validate-new-game-wiring.err >&2
    fi
    rm -f validate-new-game-wiring.err
fi

if [ -f app.js ] && [ -f style.css ]; then
    if ! node <<'NODE' 2>validate-highlight-wiring.err
"use strict";

const fs = require("fs");
const source = fs.readFileSync("app.js", "utf8");
const css = fs.readFileSync("style.css", "utf8");

let failed = false;
function err(message) {
    console.error(message);
    failed = true;
}

// Highlight classes must be wired via classList toggling in app.js.
for (const className of ["cell--peer", "cell--same-value", "cell--conflict"]) {
    if (!new RegExp(`classList\\.toggle\\(\\s*"${className}"`).test(source)) {
        err(`app.js: classList.toggle for "${className}" is missing`);
    }
    if (!new RegExp(`\\.${className.replace(/-/g, "\\-")}\\b`).test(css)) {
        err(`style.css: rule for "${className}" is missing`);
    }
}

// Conflict detection must consider row/column/box sharing and digit duplicates.
if (!/\bfunction\s+sharesUnitWith\s*\(/.test(source)) {
    err("app.js: sharesUnitWith() helper is missing");
}
if (!/\bfunction\s+isConflicted\s*\(/.test(source)) {
    err("app.js: isConflicted() helper is missing");
}

// Highlighting must be class-driven: no inline style churn on board cells.
if (/\.style\./.test(source)) {
    err("app.js: inline style manipulation (.style.) found; highlighting must use class toggling");
}
if (/<div\b[^>]*\bid\s*=\s*"board"[^>]*\sstyle\s*=/.test(fs.readFileSync("index.html", "utf8"))) {
    err("index.html: inline style on board element found");
}

process.exit(failed ? 1 : 0);
NODE
    then
        report_failure "smart-highlighting class wiring is missing or invalid:"
        cat validate-highlight-wiring.err >&2
    fi
    rm -f validate-highlight-wiring.err
fi

if [ -f verify.js ]; then
    echo "validate.sh: running repository verification script verify.js"
    if ! node verify.js; then
        report_failure "node verify.js failed"
    fi
fi

if [ -f test-generator.js ]; then
    echo "validate.sh: running puzzle generator verification test-generator.js"
    # Full contract run: 100 puzzles per difficulty, each uniqueness-checked by
    # an actual solver. Completes in a few seconds on CI hardware.
    if ! node test-generator.js 100; then
        report_failure "node test-generator.js failed"
    fi
fi

if [ "$failures" -gt 0 ]; then
    echo "validate.sh: $failures validation failure(s)" >&2
    exit 1
fi
echo "validate.sh: all validations passed"
exit 0

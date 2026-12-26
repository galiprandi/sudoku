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
const allowedTokens = new Set(["light", "dark"]);
if (!tokens.includes("light") || !tokens.includes("dark") || tokens.some((token) => !allowedTokens.has(token))) {
    console.error(`index.html: meta color-scheme content "${scheme}" must declare both light and dark color scheme support`);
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

# Theme system discipline: colors must be defined as CSS custom properties in
# :root / [data-theme] blocks; component rules must consume variables instead
# of hardcoded color literals.
if [ ! -f style.css ]; then
    report_failure "style.css is missing"
else
    if ! node <<'NODE' 2>validate-theme.err
"use strict";

const fs = require("fs");
const css = fs.readFileSync("style.css", "utf8");

// Both themes must be defined.
if (!/:root\s*\{/.test(css)) {
    console.error("style.css: :root theme variable block is missing");
    process.exit(1);
}
if (!/\[data-theme\s*=\s*"dark"\]\s*\{/.test(css)) {
    console.error("style.css: dark theme variable block ([data-theme=\"dark\"]) is missing");
    process.exit(1);
}

// Strip comments.
const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");

// Extract the theme-definition blocks (:root and [data-theme=...]).
const themeBlocks = new Set();
for (const match of stripped.matchAll(/(:root|\[data-theme[^\]]*\])\s*\{/g)) {
    themeBlocks.add(match.index);
}

// Scan all declarations outside the theme blocks: no hardcoded color hexes allowed.
// Remove theme blocks wholesale before scanning the component styles.
let componentCss = "";
let cursor = 0;
const spans = [];
for (const match of stripped.matchAll(/(:root|\[data-theme[^\]]*\])\s*\{/g)) {
    // find matching closing brace
    let depth = 1;
    let i = match.index + match[0].length;
    while (i < stripped.length && depth > 0) {
        if (stripped[i] === "{") depth += 1;
        else if (stripped[i] === "}") depth -= 1;
        i += 1;
    }
    spans.push([match.index, i]);
}
let last = 0;
for (const [start, end] of spans) {
    componentCss += stripped.slice(last, start) + " ";
    last = end;
}
componentCss += stripped.slice(last);

// Hex colors in component styles are forbidden. #fff/#ffffff etc.
const hexMatches = componentCss.match(/#[0-9a-fA-F]{3,8}\b/g);
if (hexMatches && hexMatches.length > 0) {
    console.error(`style.css: hardcoded color hexes found outside theme variable definitions: ${[...new Set(hexMatches)].join(", ")}`);
    process.exit(1);
}

// Every theme variable defined in :root must also be defined in the dark block.
function blockVariables(block) {
    const vars = new Set();
    for (const match of block.matchAll(/--[a-zA-Z0-9-]+\s*:/g)) {
        vars.add(match[0].slice(0, -1).trim());
    }
    return vars;
}

const firstSpan = spans[0];
if (!firstSpan) {
    console.error("style.css: no theme variable block found");
    process.exit(1);
}

// Identify :root block specifically.
const rootMatch = stripped.match(/:root\s*\{/);
let rootEnd = -1;
{
    let depth = 1;
    let i = rootMatch.index + rootMatch[0].length;
    while (i < stripped.length && depth > 0) {
        if (stripped[i] === "{") depth += 1;
        else if (stripped[i] === "}") depth -= 1;
        i += 1;
    }
    rootEnd = i;
}
const rootBlock = stripped.slice(rootMatch.index, rootEnd);

const darkMatch = stripped.match(/\[data-theme\s*=\s*"dark"\]\s*\{/);
let darkEnd = -1;
{
    let depth = 1;
    let i = darkMatch.index + darkMatch[0].length;
    while (i < stripped.length && depth > 0) {
        if (stripped[i] === "{") depth += 1;
        else if (stripped[i] === "}") depth -= 1;
        i += 1;
    }
    darkEnd = i;
}
const darkBlock = stripped.slice(darkMatch.index, darkEnd);

const rootVars = blockVariables(rootBlock);
const darkVars = blockVariables(darkBlock);
const missingInDark = [...rootVars].filter((name) => !darkVars.has(name));
if (missingInDark.length > 0) {
    console.error(`style.css: dark theme is missing variable definitions present in :root: ${missingInDark.join(", ")}`);
    process.exit(1);
}
NODE
    then
        report_failure "theme variable discipline is violated:"
        cat validate-theme.err >&2
    fi
    rm -f validate-theme.err
fi

# Theme system wiring: pre-paint theme script, toggle control, persistence keys.
if [ -f index.html ]; then
    if ! node <<'NODE' 2>validate-theme-markup.err
"use strict";

const fs = require("fs");
const html = fs.readFileSync("index.html", "utf8");

if (!/data-theme/.test(html)) {
    console.error("index.html: pre-paint theme application (data-theme attribute) is missing");
    process.exit(1);
}

if (!/<button\b[^>]*\bid\s*=\s*"theme-toggle"[^>]*>/.test(html)) {
    console.error("index.html: theme toggle button with id \"theme-toggle\" is missing");
    process.exit(1);
}
NODE
    then
        report_failure "theme markup is missing or invalid:"
        cat validate-theme-markup.err >&2
    fi
    rm -f validate-theme-markup.err
fi

if [ -f app.js ]; then
    if ! node <<'NODE' 2>validate-theme-logic.err
"use strict";

const fs = require("fs");
const source = fs.readFileSync("app.js", "utf8");

if (!/getElementById\(\s*"theme-toggle"\s*\)/.test(source)) {
    console.error("app.js: theme toggle element lookup by id \"theme-toggle\" is missing");
    process.exit(1);
}

if (!/localStorage\.setItem\(\s*THEME_STORAGE_KEY/.test(source)) {
    console.error("app.js: explicit theme choice is not persisted to localStorage");
    process.exit(1);
}

if (!/meta\[name=.?theme-color/.test(source)) {
    console.error("app.js: theme-color meta tag is not updated dynamically");
    process.exit(1);
}
NODE
    then
        report_failure "theme toggle logic is missing or invalid:"
        cat validate-theme-logic.err >&2
    fi
    rm -f validate-theme-logic.err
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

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

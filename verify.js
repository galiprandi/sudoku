const fs = require('fs');
const path = require('path');

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

// check: manifest.json exists and parses as strict JSON
const manifestPath = path.join(__dirname, 'manifest.json');
assert(fs.existsSync(manifestPath), 'manifest.json must exist');
const raw = fs.readFileSync(manifestPath, 'utf8');
const manifestSummary = JSON.parse(raw);
assert(manifestSummary.name, 'manifest must carry a name');
assert(manifestSummary.display === 'standalone', 'manifest display must be standalone');

// check: index.html links the manifest
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
assert(html.includes('rel="manifest"'), 'index.html must link the manifest');

console.log('verify.js: all checks passed for ' + manifestSummaryy.name);

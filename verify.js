const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');

function extractGrid(name) {
  const match = source.match(new RegExp(`const ${name} = (\\[[\\s\\S]*?\\]);`));
  if (!match) {
    throw new Error(`${name} was not found in app.js`);
  }
  return JSON.parse(match[1]);
}

const puzzle = extractGrid('SUDOKU_PUZZLE');
const solution = extractGrid('SUDOKU_SOLUTION');

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function validCompleteGrid(grid) {
  const expected = '123456789';
  for (let index = 0; index < 9; index += 1) {
    if ([...grid[index]].sort().join('') !== expected) return false;

    const column = grid.map((row) => row[index]);
    if ([...column].sort().join('') !== expected) return false;

    const boxRow = Math.floor(index / 3) * 3;
    const boxCol = (index % 3) * 3;
    const box = [];
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 3; c += 1) {
        box.push(grid[boxRow + r][boxCol + c]);
      }
    }
    if ([...box].sort().join('') !== expected) return false;
  }
  return true;
}

function validShape(grid, emptyAllowed) {
  return Array.isArray(grid)
    && grid.length === 9
    && grid.every((row) => Array.isArray(row)
      && row.length === 9
      && row.every((value) => Number.isInteger(value)
        && value >= (emptyAllowed ? 0 : 1)
        && value <= 9));
}

function countSolutions(grid, limit = 2) {
  let count = 0;

  function isValidMove(board, row, col, value) {
    for (let i = 0; i < 9; i += 1) {
      if (board[row][i] === value || board[i][col] === value) return false;
    }

    const boxRow = Math.floor(row / 3) * 3;
    const boxCol = Math.floor(col / 3) * 3;
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 3; c += 1) {
        if (board[boxRow + r][boxCol + c] === value) return false;
      }
    }
    return true;
  }

  function solve() {
    if (count >= limit) return;

    let emptyRow = -1;
    let emptyCol = -1;
    for (let row = 0; row < 9 && emptyRow === -1; row += 1) {
      for (let col = 0; col < 9; col += 1) {
        if (grid[row][col] === 0) {
          emptyRow = row;
          emptyCol = col;
          break;
        }
      }
    }

    if (emptyRow === -1) {
      count += 1;
      return;
    }

    for (let value = 1; value <= 9; value += 1) {
      if (isValidMove(grid, emptyRow, emptyCol, value)) {
        grid[emptyRow][emptyCol] = value;
        solve();
        grid[emptyRow][emptyCol] = 0;
        if (count >= limit) return;
      }
    }
  }

  solve();
  return count;
}

assert(validShape(puzzle, true), 'Puzzle must be a 9x9 grid using digits 0-9');
assert(validShape(solution, false), 'Solution must be a 9x9 grid using digits 1-9');
assert(validCompleteGrid(solution), 'Embedded solution is not a valid completed Sudoku grid');
assert(puzzle.every((row, r) => row.every((value, c) => value === 0 || value === solution[r][c])), 'Puzzle givens conflict with the embedded solution');
assert(puzzle.every((row) => row.every((value) => value !== 5)), 'Puzzle givens must not contain the digit 5');

const puzzleCopy = puzzle.map((row) => [...row]);
const solutions = countSolutions(puzzleCopy);
assert(solutions === 1, `Puzzle must have a unique solution; found ${solutions}`);

const hintLimitMatch = source.match(/const HINT_LIMIT = (\d+);/);
assert(hintLimitMatch, 'HINT_LIMIT constant was not found in app.js');
assert(Number(hintLimitMatch[1]) === 3, `Hint limit must be exactly 3; found ${hintLimitMatch[1]}`);

const requiredHintFunctions = [
  'loadGameState',
  'saveGameState',
  'getRemainingHints',
  'updateHintControls',
  'setHintMode',
  'applyHint'
];

for (const name of requiredHintFunctions) {
  assert(new RegExp(`function ${name}\\s*\\(`).test(source), `Hint logic function ${name} was not found in app.js`);
}

const requiredTimerFunctions = [
  'formatTime',
  'startTimer',
  'updateTimer'
];

for (const name of requiredTimerFunctions) {
  assert(new RegExp(`function ${name}\\s*\\(`).test(source), `Timer logic function ${name} was not found in app.js`);
}

assert(source.includes('localStorage.getItem') && source.includes('localStorage.setItem'), 'Hint and board state persistence must use localStorage');

console.log('Verification passed: puzzle is valid and unique, hint logic is present with a limit of 3, and timer logic is present.');

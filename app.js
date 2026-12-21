const SUDOKU_PUZZLE = [
  [0, 3, 0, 0, 7, 0, 0, 0, 0],
  [6, 0, 0, 1, 9, 0, 0, 0, 0],
  [0, 9, 8, 0, 0, 0, 0, 6, 0],
  [8, 0, 0, 0, 6, 0, 0, 0, 3],
  [4, 0, 0, 8, 0, 3, 0, 0, 1],
  [7, 0, 0, 0, 2, 0, 0, 0, 6],
  [0, 6, 0, 0, 0, 0, 2, 8, 0],
  [0, 0, 0, 4, 1, 9, 0, 0, 0],
  [0, 0, 0, 0, 8, 0, 0, 7, 9]
];

const SUDOKU_SOLUTION = [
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

const HINT_LIMIT = 3;
const STORAGE_KEY = 'sudoku-game-state-v1';
const SOLVED_MESSAGE = 'Solved! Well done.';
const HINT_PROMPT = 'Select an empty cell to reveal its digit.';

const board = document.getElementById('board');
const status = document.getElementById('status');
const hintButton = document.getElementById('hint-button');
const hintCount = document.getElementById('hint-count');
const timerDisplay = document.getElementById('timer');

let entries = Array(81).fill('');
let hintedCells = [];
let hintMode = false;
let timerStartedAt = null;
let timerInterval = null;

function isPlayableIndex(index) {
  const row = Math.floor(index / 9);
  const col = index % 9;
  return Number.isInteger(index) && index >= 0 && index < 81 && SUDOKU_PUZZLE[row][col] === 0;
}

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function updateTimer() {
  const elapsedSeconds = timerStartedAt === null ? 0 : Math.floor((Date.now() - timerStartedAt) / 1000);
  timerDisplay.textContent = formatTime(elapsedSeconds);
}

function startTimer() {
  if (timerStartedAt !== null) return;

  timerStartedAt = Date.now();
  updateTimer();
  clearInterval(timerInterval);
  timerInterval = setInterval(updateTimer, 1000);
}

function loadGameState() {
  let state = null;

  try {
    state = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch (error) {
    return;
  }

  if (!state || typeof state !== 'object') return;

  if (Array.isArray(state.entries)) {
    entries = entries.map((_, index) => (/^[1-9]$/.test(state.entries[index]) ? state.entries[index] : ''));
  }

  if (Array.isArray(state.hintedCells)) {
    hintedCells = [...new Set(state.hintedCells.filter(isPlayableIndex))].slice(0, HINT_LIMIT);
  }
}

function getRemainingHints() {
  return HINT_LIMIT - hintedCells.length;
}

function saveGameState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      entries,
      hintedCells,
      hintsUsed: hintedCells.length,
      remainingHints: getRemainingHints()
    }));
  } catch (error) {
  }
}

function updateHintControls() {
  const remaining = getRemainingHints();

  if (remaining === 0) {
    hintMode = false;
  }

  hintCount.textContent = String(remaining);
  hintButton.disabled = remaining === 0;
  hintButton.classList.toggle('active', hintMode);
  hintButton.setAttribute('aria-pressed', String(hintMode));
  hintButton.title = remaining === 0 ? 'No hints remaining' : 'Reveal the digit in one empty cell';
}

function isSolved() {
  const inputs = board.querySelectorAll('input.cell');
  return Array.from(inputs).every((input) => input.value === input.dataset.solution);
}

function checkCompletion() {
  const solved = isSolved();

  if (solved) {
    hintMode = false;
    updateHintControls();
    status.textContent = SOLVED_MESSAGE;
  } else if (status.textContent === SOLVED_MESSAGE) {
    status.textContent = '';
  }

  return solved;
}

function setHintMode(active) {
  hintMode = active && getRemainingHints() > 0;
  updateHintControls();

  if (hintMode) {
    status.textContent = HINT_PROMPT;
  } else if (!checkCompletion()) {
    status.textContent = '';
  }
}

function applyHint(input) {
  const index = Number(input.dataset.index);

  if (!hintMode || getRemainingHints() <= 0 || input.disabled || input.value !== '') {
    return false;
  }

  const digit = input.dataset.solution;
  startTimer();
  hintedCells.push(index);
  entries[index] = digit;
  input.value = digit;
  input.disabled = true;
  input.classList.remove('error');
  input.classList.add('given', 'hinted');
  input.setAttribute('aria-label', `${input.dataset.label}, revealed hint ${digit}`);
  saveGameState();
  setHintMode(false);

  if (!checkCompletion()) {
    status.textContent = 'Correct digit revealed.';
  }

  return true;
}

function validateInput(input) {
  startTimer();

  const index = Number(input.dataset.index);
  const value = input.value.trim();

  if (!/^[1-9]$/.test(value)) {
    input.value = '';
    input.classList.remove('error');
  } else if (value === input.dataset.solution) {
    input.classList.remove('error');
  } else {
    input.classList.add('error');
  }

  entries[index] = input.value;
  saveGameState();
  checkCompletion();
}

function restoreInputState(input) {
  const index = Number(input.dataset.index);

  if (hintedCells.includes(index)) {
    const digit = input.dataset.solution;
    entries[index] = digit;
    input.value = digit;
    input.disabled = true;
    input.classList.add('given', 'hinted');
    input.setAttribute('aria-label', `${input.dataset.label}, revealed hint ${digit}`);
    return;
  }

  if (/^[1-9]$/.test(entries[index])) {
    input.value = entries[index];
    input.classList.toggle('error', entries[index] !== input.dataset.solution);
  }
}

loadGameState();

for (let row = 0; row < 9; row += 1) {
  for (let col = 0; col < 9; col += 1) {
    const value = SUDOKU_PUZZLE[row][col];
    const index = row * 9 + col;
    const label = `row ${row + 1}, column ${col + 1}`;

    if (value !== 0) {
      const given = document.createElement('div');
      given.className = 'cell given';
      given.textContent = value;
      given.setAttribute('aria-label', `${label}, given ${value}`);
      board.appendChild(given);
    } else {
      const input = document.createElement('input');
      input.className = 'cell';
      input.type = 'text';
      input.inputMode = 'numeric';
      input.autocomplete = 'off';
      input.maxLength = 1;
      input.dataset.index = String(index);
      input.dataset.label = label;
      input.dataset.solution = String(SUDOKU_SOLUTION[row][col]);
      input.setAttribute('aria-label', `${label}, empty`);
      input.addEventListener('input', () => validateInput(input));
      input.addEventListener('click', () => {
        if (!hintMode || input.disabled) return;

        if (input.value === '') {
          applyHint(input);
        } else {
          status.textContent = 'Hints can only be used on empty cells.';
        }
      });
      input.addEventListener('keydown', (event) => {
        if (/^[1-9]$/.test(event.key)) {
          input.value = '';
        } else if (!['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
          event.preventDefault();
        }
      });
      board.appendChild(input);
      restoreInputState(input);
    }
  }
}

hintButton.addEventListener('click', () => setHintMode(!hintMode));
updateHintControls();
updateTimer();
timerInterval = setInterval(updateTimer, 1000);
checkCompletion();

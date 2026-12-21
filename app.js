const SUDOKU_PUZZLE = [
  [5, 3, 0, 0, 7, 0, 0, 0, 0],
  [6, 0, 0, 1, 9, 5, 0, 0, 0],
  [0, 9, 8, 0, 0, 0, 0, 6, 0],
  [8, 0, 0, 0, 6, 0, 0, 0, 3],
  [4, 0, 0, 8, 0, 3, 0, 0, 1],
  [7, 0, 0, 0, 2, 0, 0, 0, 6],
  [0, 6, 0, 0, 0, 0, 2, 8, 0],
  [0, 0, 0, 4, 1, 9, 0, 0, 5],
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

const board = document.getElementById('board');
const status = document.getElementById('status');

function checkCompletion() {
  const inputs = board.querySelectorAll('input.cell');
  const solved = Array.from(inputs).every((input) => input.value === input.dataset.solution);
  status.textContent = solved ? 'Solved! Well done.' : '';
}

function validateInput(input) {
  const value = input.value.trim();

  if (!/^[1-9]$/.test(value)) {
    input.value = '';
    input.classList.remove('error');
    status.textContent = '';
    return;
  }

  if (value === input.dataset.solution) {
    input.classList.remove('error');
  } else {
    input.classList.add('error');
  }

  checkCompletion();
}

for (let row = 0; row < 9; row += 1) {
  for (let col = 0; col < 9; col += 1) {
    const value = SUDOKU_PUZZLE[row][col];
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
      input.dataset.solution = String(SUDOKU_SOLUTION[row][col]);
      input.setAttribute('aria-label', `${label}, empty`);
      input.addEventListener('input', () => validateInput(input));
      input.addEventListener('keydown', (event) => {
        if (/^[1-9]$/.test(event.key)) {
          input.value = '';
        } else if (!['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
          event.preventDefault();
        }
      });
      board.appendChild(input);
    }
  }
}

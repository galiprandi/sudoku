"""Minimal backtracking sudoku solver (MP-11 evidence actor work)."""


def solve(grid):
    """Solve a 9x9 grid in place; zeros are blanks. Returns True if solved."""
    for row in range(9):
        for col in range(9):
            if grid[row][col] == 0:
                for digit in range(1, 10):
                    if _valid(grid, row, col, digit):
                        grid[row][col] = digit
                        if solve(grid):
                            return True
                        grid[row][col] = 0
                return False
    return True


def _valid(grid, row, col, digit):
    if digit in grid[row]:
        return False
    if digit in [grid[r][col] for r in range(9)]:
        return False
    box_r, box_c = 3 * (row // 3), 3 * (col // 3)
    for r in range(box_r, box_r + 3):
        for c in range(box_c, box_c + 3):
            if grid[r][c] == digit:
                return False
    return True

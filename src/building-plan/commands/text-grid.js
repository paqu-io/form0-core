/**
 * A drawing in characters, on a grid of cells: a character is as wide as `scale` metres, and a line
 * twice as high, as they are on a screen.
 */

/** Metres a character can stand for, from the nearest view. */
const SCALES = [0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.75, 1, 1.5, 2, 3, 5, 10];
/** What fits on one screen. */
const LINES = 40;

const cellsIn = (size, step) => Math.round(size / step) + 1;

/** The nearest view of a place that fits in so many characters. */
export const scaleFor = ({ width, height }, columns) =>
  SCALES.find((scale) => cellsIn(width, scale) <= columns && cellsIn(height, 2 * scale) <= LINES) ??
  SCALES.at(-1);

/** The character of a line that goes so many cells across and down. */
function strokeOf(across, down) {
  const steep = Math.abs(down) / Math.abs(across || 1e-9);
  if (steep < 1 / 3) return '-';
  if (steep > 3) return '|';
  return across > 0 === down > 0 ? '\\' : '/';
}

/**
 * @param {{ left: number, top: number, width: number, height: number }} place in metres, y down
 * @param {number} scale
 */
export function createTextGrid({ left, top, width, height }, scale) {
  const columns = cellsIn(width, scale);
  const lines = cellsIn(height, 2 * scale);
  // Each cell: its character, who drew it, and whether it is part of a label.
  const cells = Array.from({ length: lines }, () =>
    Array.from({ length: columns }, () => ({ character: ' ', owners: new Set(), label: false }))
  );
  const cellAt = ({ x, y }) => ({
    column: Math.round((x - left) / scale),
    line: Math.round((y - top) / (2 * scale)),
  });
  const put = ({ column, line }, character, owner) => {
    const cell = cells[line]?.[column];
    if (!cell) return;
    cell.character = character;
    cell.owners.add(owner);
  };

  /** Whether a label can stand there: on empty cells, or on `over` of its own, apart from others. */
  function takes({ column, line }, length, { over = '', owner }) {
    const around = cells[line]?.slice(Math.max(0, column - 1), column + length + 1) ?? [];
    const under = cells[line]?.slice(Math.max(0, column), column + length) ?? [];
    return (
      column >= 0 &&
      under.length === length &&
      around.every(({ label }) => !label) &&
      under.every(
        ({ character, owners }) =>
          character === ' ' || (over.includes(character) && owners.size === 1 && owners.has(owner))
      )
    );
  }

  return {
    cellAt,
    /** The place in the middle of a cell. */
    placeOf: ({ column, line }) => ({ x: left + column * scale, y: top + line * 2 * scale }),
    isFree: ({ column, line }) => cells[line]?.[column]?.character === ' ',
    /** @returns {string} the character the line is drawn with, its own when none is given */
    line(start, end, owner, character = null, { onlyFree = false } = {}) {
      const [from, to] = [start, end].map(cellAt);
      const [across, down] = [to.column - from.column, to.line - from.line];
      const stroke = character ?? strokeOf(across, down);
      // A slanted one has a character on each line, side by side with nothing.
      const isSlanted = character === null && '/\\'.includes(stroke);
      const steps = isSlanted ? Math.abs(down) : Math.max(Math.abs(across), Math.abs(down), 1);
      for (let step = 0; step <= steps; step += 1) {
        const cell = {
          column: Math.round(from.column + (across * step) / steps),
          line: Math.round(from.line + (down * step) / steps),
        };
        if (!onlyFree || cells[cell.line]?.[cell.column]?.character === ' ')
          put(cell, stroke, owner);
      }
      return stroke;
    },
    /** Every cell of an upright rectangle. */
    fill(start, end, owner, character) {
      const [from, to] = [start, end].map(cellAt);
      for (let line = from.line; line <= to.line; line += 1)
        for (let column = from.column; column <= to.column; column += 1)
          put({ column, line }, character, owner);
    },
    point: (place, character, owner) => put(cellAt(place), character, owner),
    /**
     * Writes a label at the first of these cells that takes it.
     * @param {string} text
     * @param {{ column: number, line: number }[]} candidates
     * @param {{ over?: string, owner?: string }} [options] `over`: characters of its owner's own
     *   that it can stand on
     * @returns {boolean} whether there was room
     */
    write(text, candidates, options = {}) {
      const cell = candidates.find((candidate) => takes(candidate, text.length, options));
      if (!cell) return false;
      [...text].forEach((character, index) =>
        Object.assign(cells[cell.line][cell.column + index], { character, label: true })
      );
      return true;
    },
    text: () =>
      cells
        .map((line) =>
          line
            .map(({ character }) => character)
            .join('')
            .trimEnd()
        )
        .join('\n'),
  };
}

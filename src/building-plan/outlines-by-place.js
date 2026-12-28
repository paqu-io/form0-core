import { boundsOf } from './geometry.js';

/**
 * Outlines kept by where they are, for a loop that asks for the ones near each of many places: a
 * floor's every edge against its every corner grew with the square of its rooms.
 * @param {Array<Array<{ x: number, y: number }>>} outlines
 * @param {number} cell the side of the squares they are kept by, in their unit: about a metre
 */
export function outlinesByPlace(outlines, cell) {
  const boxes = outlines.map(boundsOf);
  const kept = new Map();
  const squares = (box, margin, visit) => {
    const [left, right] = [box.left - margin, box.right + margin].map((x) => Math.floor(x / cell));
    const [top, bottom] = [box.top - margin, box.bottom + margin].map((y) => Math.floor(y / cell));
    for (let x = left; x <= right; x++) for (let y = top; y <= bottom; y++) visit(`${x}:${y}`);
  };
  boxes.forEach((box, index) =>
    squares(box, 0, (square) => {
      if (!kept.has(square)) kept.set(square, []);
      kept.get(square).push(index);
    })
  );
  return {
    /** Those whose box is within `margin` of `box`, each once, as they were given. */
    near(box, margin = 1e-6) {
      const found = new Set();
      squares(box, margin, (square) => {
        for (const index of kept.get(square) || []) {
          const other = boxes[index];
          if (
            other.left <= box.right + margin &&
            other.right >= box.left - margin &&
            other.top <= box.bottom + margin &&
            other.bottom >= box.top - margin
          )
            found.add(index);
        }
      });
      return [...found].sort((a, b) => a - b).map((index) => outlines[index]);
    },
  };
}

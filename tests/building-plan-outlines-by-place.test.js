import assert from 'node:assert/strict';
import test from 'node:test';

import { boundsOf } from '../src/building-plan/geometry.js';
import { outlinesByPlace } from '../src/building-plan/outlines-by-place.js';

const square = (x, y, size) => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
];

test('the outlines near a box are those a look at every one finds, in their order', () => {
  // Steps that never repeat a place, on both sides of zero, from less than a cell to several.
  const outlines = Array.from({ length: 60 }, (_, index) =>
    square(((index * 37) % 101) / 7 - 6, ((index * 53) % 97) / 7 - 6, 0.2 + (index % 9) / 3)
  );
  for (const cell of [0.5, 1, 20]) {
    const kept = outlinesByPlace(outlines, cell);
    for (const margin of [1e-6, 0.3])
      for (const outline of outlines) {
        const box = boundsOf(outline);
        const near = outlines.filter((other) => {
          const { left, right, top, bottom } = boundsOf(other);
          return (
            left <= box.right + margin &&
            right >= box.left - margin &&
            top <= box.bottom + margin &&
            bottom >= box.top - margin
          );
        });
        assert.deepEqual(kept.near(box, margin), near);
      }
  }
  assert.deepEqual(outlinesByPlace([], 1).near(boundsOf(square(0, 0, 1))), []);
});

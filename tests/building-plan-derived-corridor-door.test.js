import test from 'node:test';
import assert from 'node:assert/strict';
import { applied, box, layout } from './helpers/room-layouts.js';

// A corridor with two rooms above and two below, a door to each (the wider check, number 3). Two
// shared walls end a wall's width apart there: a corner dragged at the corridor's far end moved the
// end of one onto the other's, and its door 0.2 m along, at every drag.

const corridor = (mirror) =>
  layout({
    rooms: [
      box(0, 3.2, 9, 1.2), // the corridor
      box(0, 0, 4.4, 3),
      box(4.6, 0, 4.4, 3),
      box(0, 4.6, 3, 3),
      box(3.2, 4.6, 5.8, 3),
    ],
    doors: [
      [2.2, 3.1, 0.8],
      [6.8, 3.1, 0.8],
      [1.5, 4.5, 0.8],
      [6, 4.5, 0.8],
    ],
    mirror,
  });
const others = (plan) =>
  plan
    .doors()
    .filter(([x]) => x > 5)
    .sort();

test('the corridor’s top-left corner dragged: the doors at the other end stay', () => {
  for (const mirror of [undefined, 9])
    for (const distance of [-0.3, -0.1, 0.1, 0.3]) {
      const plan = corridor(mirror);
      const before = others(plan);
      assert.equal(before.length, 2);
      applied(plan, plan.corner(0, [0, 3.2], [distance, 0]), mirror, distance);
      assert.deepEqual(others(plan), before, `${mirror} ${distance}`);
      plan.save();
      applied(plan, plan.corner(0, [distance, 3.2], [-distance, 0]), mirror, distance, 'back');
      assert.deepEqual(others(plan), before, `${mirror} ${distance} back`);
    }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { applied, box, layout, twoRooms } from './helpers/room-layouts.js';

// An own wall dragged out beside a shared wall makes a step clear of the other room's corner (the
// wider check, number 5). The block at that corner counted only when it was drawn with the other
// room's own wall, so at a wall's other end, and in a mirrored plan, the step stood elsewhere.

const near = (outline, x, y) => outline.filter(([a, b]) => Math.hypot(a - x, b - y) < 0.6).sort();

test('W3 and W5 dragged out make the same step, as drawn and mirrored', () => {
  for (const [room, at, corner, step] of [
    [0, [1.5, 3], [3, 3], 2.8],
    [1, [6.5, 3.2], [5, 3.2], 5.2],
  ])
    for (const distance of [0.05, 0.1, 0.19, 0.2, 0.3]) {
      const steps = [undefined, 8].map((mirror) => {
        const plan = layout({ rooms: twoRooms(0.2), mirror });
        applied(plan, plan.wall(room, at, distance), mirror, room, distance);
        return near(plan.outline(room), ...corner);
      });
      assert.deepEqual(steps[1], steps[0], `room ${room} ${distance}`);
      assert.ok(
        steps[0].some(([x]) => x === step),
        `room ${room} ${distance} ${JSON.stringify(steps[0])}`
      );
    }
});

test('beside a slant the mirrored drag goes through too', () => {
  for (const mirror of [undefined, 8]) {
    const plan = layout({ rooms: twoRooms(0.2), mirror });
    applied(plan, plan.corner(1, [8, 3.2], [0, -0.6]), mirror);
    applied(plan, plan.wall(1, [6.5, 2.78], 0.1), mirror);
  }
});

test('a wall no longer than the corner is thick is still dragged out', () => {
  const plan = layout({
    rooms: [
      [
        [0, 0],
        [6, 0],
        [6, 3],
        [3, 3],
        [3, 6],
        [0, 6],
      ],
      box(3.2, 3.2, 4, 3),
    ],
  });
  applied(plan, plan.corner(0, [3, 6], [0.1, 0]));
  plan.save();
  // Room 2's left wall below the shared one, 0.2 m long.
  applied(plan, plan.wall(1, [3.303, 6.1], 0.1));
});

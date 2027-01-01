import test from 'node:test';
import assert from 'node:assert/strict';
import { facingGap } from '../src/building-plan/derive/contact-window.js';
import { lineFrame } from '../src/building-plan/derive/grid.js';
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

// A part of a divided wall no longer than two walls are wide, pushed outwards: the other room's wall
// that stands past its far end pulled the step back over the whole part. The push was refused, or
// said "applied" and changed nothing.
const splitAndPush = (plan, room, on, offset, part) => {
  const split = plan.apply({ type: 'split_face', faceId: plan.faceAt(room, on).id, offset });
  applied(plan, split, 'split');
  applied(plan, plan.wall(room, part, 0.1), 'pushed');
};

test("a short part of a divided wall moves out beside the other room's thicker wall", () => {
  // The Bedroom's bottom 0.3 thick beside Room 2's corner: 0.1 of it stands past Room 2's top side.
  for (const [turn, length] of ['asDrawn', 'mirrored'].flatMap((name) =>
    [0.3, 0.5, 0.7, 0.9].map((value) => [name, value])
  )) {
    const own = [
      [0, [1.5, 3], 0.3],
      [1, [3, 5], 0.3],
    ];
    const plan = layout({ rooms: twoRooms(), own, turn, width: 8, height: 6.2 });
    const y = +(3.2 + length).toFixed(3);
    const offset = turn === 'asDrawn' ? 3 - length : length;
    splitAndPush(plan, 1, [3, 5], offset, [3, 3.2 + length / 2]);
    const outline = plan.outline(1);
    for (const corner of [
      [2.9, 3.2],
      [2.9, y],
      [3, y],
    ])
      assert.ok(
        outline.some((at) => String(at) === String(corner)),
        `${turn} ${length}: ${corner} in ${JSON.stringify(outline)}`
      );
  }
});

test('a short part beside the end of a shared wall moves out, its step clear of that end', () => {
  const plan = layout({ rooms: twoRooms() });
  splitAndPush(plan, 1, [6.5, 3.2], 0.5, [5.25, 3.2]);
  const outline = plan.outline(1).map(String);
  for (const corner of ['5.2,3.2', '5.2,3.1', '5.5,3.1', '5.5,3.2'])
    assert.ok(outline.includes(corner), `${corner} in ${outline.join(' ')}`);
});

test('a push that is done has moved the wall, as drawn and mirrored', () => {
  // Room 2's top right corner 0.1 up and its left wall 0.1 out: 10 cm of its top side stand beside the
  // Bedroom's. Mirrored, 0.2 or more stepped back over all of it: "applied", and nothing had changed.
  for (const turn of ['asDrawn', 'mirrored'])
    for (const distance of [0.1, 0.19, 0.2, 0.3, 0.5]) {
      const moved = [[1, [8, 3.2], [0, -0.1]]];
      const plan = layout({ rooms: twoRooms(), moved, turn, width: 8, height: 6.2 });
      applied(plan, plan.wall(1, [3, 5], 0.1), turn);
      const before = JSON.stringify(plan.outline(1));
      const { status } = plan.wall(1, [2.95, 3.201], distance);
      const isMoved = before !== JSON.stringify(plan.outline(1));
      assert.equal(status === 'applied', isMoved, `${turn} ${distance}: ${status}`);
    }
});

test('a line nearly square to another doesn’t face it, however short their overlap', () => {
  // Room 2's short top side, 1.1 degrees off level, and the step of the Bedroom beside it: 2 mm of them
  // overlap, over which their gap hardly changes.
  const line = (start, end, outward) => ({ frame: lineFrame(start, end), outward });
  const step = line({ x: 2.7, y: 2.7 }, { x: 2.7, y: 3 }, -1);
  const top = line({ x: 2.9, y: 2.902 }, { x: 2.996, y: 2.9 }, -1);
  const side = line({ x: 2.9, y: 6.2 }, { x: 2.9, y: 2.902 }, -1);
  assert.equal(facingGap(step, top), null);
  assert.ok(Math.abs(facingGap(step, side).gap - 0.2) < 1e-9);
});

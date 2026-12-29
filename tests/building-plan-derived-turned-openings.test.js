import test from 'node:test';
import assert from 'node:assert/strict';
import { applied, far, layout, twoRooms } from './helpers/room-layouts.js';

// A corner dragged sideways left the door on its wall where it was, but with a few millimetres up or
// down as well, so that the wall turned, the door went along in proportion: 24 cm for a drag of 0.3 m.
// What is on a turned wall keeps its distance from the wall's end that stays, from both rooms.
// Places are as drawn: the Bedroom is top left, Room 2 bottom right, the shared wall between them.

const TURNS = ['asDrawn', 'mirrored', 'quarter'];
const HALF_MM = 5e-4;
const plus = ([x, y], [dx, dy]) => [x + dx, y + dy];
const minus = (by) => by.map((value) => -value);

const example = (turn = 'asDrawn', options = {}) =>
  layout({
    rooms: twoRooms(0.2),
    doors: [[4.05, 3.1, 0.9]],
    turn,
    width: 8,
    height: 6.2,
    ...options,
  });

/** How far along the line from `end` to `corner` an opening's middle is. */
const fromEnd = ({ at }, [x, y], corner) => {
  const length = far({ x, y }, { x: corner[0], y: corner[1] });
  return ((at.x - x) * (corner[0] - x) + (at.y - y) * (corner[1] - y)) / length;
};
const isNear = (value, expected, told) =>
  assert.ok(Math.abs(value - expected) <= HALF_MM, `${told}: ${value}, not ${expected}`);

// [room, the corner dragged, the end of its wall that stays, away from the other room]: the door is
// on that wall.
const SIDES = [
  [0, [5, 3], [0, 3], -1],
  [1, [3, 3.2], [8, 3.2], 1],
];
const SIDEWAYS = [-0.3, -0.1, 0.1, 0.3];

test('a corner dragged sideways and a little up or down leaves the door where it is', () => {
  for (const turn of TURNS)
    for (const [room, corner, end, away] of SIDES)
      for (const dx of SIDEWAYS)
        for (const dy of [0, 0.005, 0.1, 0.3].map((distance) => distance * away)) {
          const told = `${turn}: room ${room}, ${corner} by ${dx}, ${dy}`;
          const plan = example(turn);
          const before = fromEnd(plan.openings()[0], end, corner);
          applied(plan, plan.corner(room, corner, [dx, dy]), told);
          isNear(fromEnd(plan.openings()[0], end, plus(corner, [dx, dy])), before, told);
        }
});

test('the way back after a Save puts the door back', () => {
  const drags = [
    ...SIDES.flatMap(([room, corner]) => [
      [room, corner, [0.3, -0.3]],
      [room, corner, [-0.3, 0.3]],
      [room, corner, [0, 0.5]],
      [room, corner, [0, -0.5]],
    ]),
    // The point where the shared wall ends.
    [0, [3, 3], [0, 0.5]],
    [1, [5, 3.2], [0, -0.5]],
  ];
  for (const turn of TURNS)
    for (const [room, corner, by] of drags) {
      const told = `${turn}: room ${room}, ${corner} by ${by}`;
      const plan = example(turn);
      applied(plan, plan.corner(room, corner, by), told);
      plan.save();
      applied(plan, plan.corner(room, plus(corner, by), minus(by)), `${told}, back`);
      const [{ at }] = plan.openings();
      assert.ok(far(at, { x: 4.05, y: 3.1 }) <= HALF_MM, `${told}: ${at.x}, ${at.y}`);
    }
});

// The Bedroom's top wall, 5 m, turned about its left end.
const onTopWall = (kind, offset, size) => {
  const plan = example();
  const { id: wallId } = plan.wallAt(0, [2.5, 0]);
  const result = plan.apply({ type: 'create_opening', kind, wallId, offset, ...size });
  applied(plan, result, kind);
  return plan;
};

test('a window on an outside wall keeps its place too', () => {
  const plan = onTopWall('window', 3, { width: 1, height: 1.2, sillHeight: 0.9 });
  const place = (corner) =>
    fromEnd(
      plan.openings().find(({ kind }) => kind === 'window'),
      [0, 0],
      corner
    );
  const before = place([5, 0]);
  applied(plan, plan.corner(0, [5, 0], [0.4, -0.02]));
  isNear(place([5.4, -0.02]), before, 'the window');
});

test('so does a wall beam: its free ends stay, and an end at the corner follows it', () => {
  const size = { width: 0.2, depth: 0.3, underside: 2.7, values: {} };
  for (const [offset, length, longer] of [
    [1, 2, 0],
    [0, 2, 0],
    [3, 2, 0.4],
    [0, 5, 0.4],
  ]) {
    const told = `${offset} to ${offset + length}`;
    const plan = onTopWall('beam', offset, { length, ...size });
    applied(plan, plan.corner(0, [5, 0], [0.4, -0.02]), told);
    const [beam] = plan.wallAt(0, [2.5, -0.01]).beams;
    assert.ok(Math.abs(beam.offset - offset) <= 1e-3, `${told}: from ${beam.offset}`);
    const expected = length + longer;
    assert.ok(Math.abs(beam.length - expected) <= 1e-3, `${told}: ${beam.length} long`);
  }
});

test('a corner dragged in until the door no longer fits asks about it, up a little or not', () => {
  for (const dy of [0, -0.005, -0.1]) {
    const plan = example();
    const result = plan.corner(0, [5, 3], [-0.6, dy]);
    const [issue] = result.issues || [];
    assert.equal(issue?.code, 'opening_cut_requires_confirmation', `${dy}: ${result.status}`);
    assert.deepEqual(plan.doors(), [[4.05, 3.1]], `${dy}`);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, faceOf, lengthOf, plan, returns, splitPlan } from './helpers/example-rounds.js';

// A wall with a Split, beside a wall dragged out and back (chunk 6; decided 2026-12-21). The Split
// keeps its own two sides apart, and two walls that already stood side by side (G1, G12); it does
// not keep a wall apart from a piece an edit divided from it, or from one the edit just made.

const wallOf = (floor, label) => floor.walls.find((wall) => wall.autoLabel === label);

test('a wall dragged out and back beside a split wall leaves no extra wall', () => {
  // Bedroom (room 0) top-left, Room 2 (room 1) bottom-right, W3.1 between them.
  for (const [name, split, room, label, distance] of [
    ['square', [1, 'W5', 1.5], 0, 'W2', 0.3],
    ['square', [0, 'W3', 1.5], 1, 'W8', 0.3],
    ['square', [0, 'W3', 1.5], 1, 'W8', -0.1],
    ['square', [0, 'W2', 1.5], 1, 'W5', 0.3],
    ['square', [1, 'W8', 1.5], 0, 'W3', 0.3],
    ['square', [0, 'W3.1', 0.5], 1, 'W8', -0.3],
    ['c1', [1, 'W5', 1.5], 0, 'W2', 0.3],
    ['c1', [0, 'W3', 1.5], 0, 'W3', 0.3],
  ])
    for (const answers of [false, true])
      returns(
        splitPlan(name, answers, split),
        room,
        label,
        distance,
        `${name}, ${split[1]} split, ${label} ${distance}${answers ? ', answered' : ''}`
      );
});

test('the wall that was split keeps its name beside a longer piece', () => {
  // W5 split 0.5 m from W2's end: 0.3 m of that portion leaves, 0.2 m stays.
  const p = splitPlan('square', true, [1, 'W5', 0.5]);
  const lengths = ['W5', 'W5.1'].map((label) => lengthOf(p.floor(), 1, label));
  assert.ok(Math.abs(Math.min(...lengths) - 0.5) < 5e-6, lengths.join());
  returns(p, 0, 'W2', 0.3, 'W5 split near its end');
});

test('the two sides of a Split stay apart after the round, and rejoin when asked', () => {
  const whole = lengthOf(plan('square').floor(), 1, 'W5');
  const p = splitPlan('square', false, [1, 'W5', 1.5]);
  returns(p, 0, 'W2', 0.3, 'W5 split');
  for (const label of ['W5', 'W5.1'])
    assert.ok(Math.abs(lengthOf(p.floor(), 1, label) - 1.5) < 5e-6, label);
  const room = p.floor().rooms[1];
  const result = p.session.apply({
    type: 'rejoin_cut',
    floorId: p.floorId,
    roomId: room.id,
    cutId: cutsOf(p.floor())[0].editingCutId,
  });
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  assert.ok(Math.abs(lengthOf(p.floor(), 1, 'W5') - whole) < 5e-6);
  assert.equal(wallOf(p.floor(), 'W5.1'), undefined);
});

test('a piece the drag just made joins the split wall when their answers agree', () => {
  // W8 pulled in 0.3 m leaves 0.3 m of the shared wall to the Bedroom alone, beside W3.
  for (const answers of [false, true]) {
    const p = splitPlan('square', answers, [0, 'W3', 1.5]);
    const before = p.floor();
    p.applied(faceOf(before, 1, 'W8'), -0.3);
    const added = p.floor().walls.filter((wall) => !before.walls.some(({ id }) => id === wall.id));
    // Answered, W3 is brick and the shared wall concrete: a wall of its own.
    assert.deepEqual(
      added.map((wall) => wall.values.material),
      answers ? ['W3.1 concrete'] : []
    );
    const bottom = ['W3', 'W3.2'].map((label) => lengthOf(p.floor(), 0, label));
    const total = bottom[0] + bottom[1];
    assert.ok(Math.abs(total - (answers ? 3 : 3.3)) < 5e-6, `${total}`);
  }
});

test('without a Split, a wall dragged far out and back leaves its neighbour its name', () => {
  // More than half of the neighbour leaves and comes back: the longer piece was given the name.
  for (const [room, label, answers] of [
    [0, 'W2', true],
    [0, 'W3', false],
    [1, 'W5', false],
    [1, 'W8', true],
  ])
    returns(plan('square', 'move_wall', false, answers), room, label, 1.9, `${label} 1.9`);
});

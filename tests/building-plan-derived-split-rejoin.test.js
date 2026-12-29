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

// Room 0's bottom-right corner is Room 2's 5 m: pulled in, W3.1 leaves a piece of itself on Room 2's
// top side, beside W5, which it was never part of; pushed out, it covers a piece of W5.
const apart = (answers, distance) => {
  const p = plan('square', 'move_wall', false, answers);
  p.applied(faceOf(p.floor(), 0, 'W2'), distance);
  const { vertices } = p.floor().rooms[1];
  const joint = vertices.find((vertex) => vertex.y === 3.2 && Math.abs(vertex.x - 5) < 1e-6);
  const rejoin = () =>
    p.session.apply({
      type: 'rejoin_cut',
      floorId: p.floorId,
      cutId: joint.editingCutId || joint.physicalBoundaryId,
    });
  const doors = () => p.floor().walls.flatMap(({ doors: own }) => own.map(({ id }) => id));
  return { ...p, rejoin, doors };
};
const topOf = (floor) => ['W3.1', 'W3.2', 'W5.1', 'W5'].filter((name) => wallOf(floor, name));

test('two walls side by side that were never one rejoin when asked, the longer one staying', () => {
  for (const [distance, before, after] of [
    [-0.3, ['W3.1', 'W3.2', 'W5'], ['W3.1', 'W5']],
    [0.3, ['W3.1', 'W5.1', 'W5'], ['W3.1', 'W5']],
  ]) {
    const p = apart({ W5: 'stone' }, distance);
    assert.deepEqual(topOf(p.floor()), before);
    const doors = p.doors();
    const result = p.rejoin();
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(topOf(p.floor()), after, `${distance}`);
    assert.deepEqual(p.doors(), doors);
    assert.deepEqual(p.session.validate(), []);
    const [longer] = distance < 0 ? ['W5'] : ['W3.1'];
    assert.equal(wallOf(p.floor(), longer).values.material, 'stone');
  }
});

test('their Rejoin asks which value to keep when they differ', () => {
  for (const [distance, names] of [
    [-0.3, ['W5: stone', 'W3.2: concrete']],
    [0.3, ['W3.1: concrete', 'W5.1: stone']],
  ])
    for (const [index, name] of names.entries()) {
      const p = apart({ 'W3.1': 'concrete', W5: 'stone' }, distance);
      const asked = p.rejoin();
      assert.equal(asked.status, 'pending', `${distance}`);
      const { requestId, buttons } = asked.uiOperations[0].params;
      assert.deepEqual(
        buttons.slice(0, 2).map(({ label }) => label),
        names
      );
      const answered = p.session.resolveUIRequest(requestId, { value: buttons[index].id });
      assert.equal(answered.status, 'applied', JSON.stringify(answered.issues));
      assert.deepEqual(topOf(p.floor()), ['W3.1', 'W5']);
      const kept = wallOf(p.floor(), distance < 0 ? 'W5' : 'W3.1');
      assert.equal(kept.values.material, name.split(': ')[1]);
      assert.deepEqual(p.session.validate(), []);
    }
});

test('a side of the wall that goes keeps its answer on the same side of the one that stays', () => {
  const p = apart({ W5: 'stone' }, 0.3);
  const room2 = () => p.floor().rooms[1];
  const sideOf = (label) => {
    const wall = wallOf(p.floor(), label);
    const face = room2().faces.find(({ wallId }) => wallId === wall.id);
    return { face, side: wall.sides.find(({ id }) => id === face.sideId) };
  };
  const set = p.session.apply({
    type: 'set_property',
    floorId: p.floorId,
    faceId: sideOf('W5.1').face.id,
    property: 'finish',
    value: 'paint',
  });
  assert.equal(set.status, 'applied', JSON.stringify(set.issues));
  assert.equal(p.rejoin().status, 'applied');
  assert.equal(sideOf('W3.1').side.overrides.finish ?? sideOf('W3.1').side.values.finish, 'paint');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { applied, layout, twoRooms } from './helpers/room-layouts.js';

// The shared wall grows over a wall with a thickness of its own (the wider check, number 2): both
// claimed the stretch, and where the other room's won, its thickness didn't fit the gap between the
// rooms. The drag was accepted, and the saved floor then refused almost every edit.

const [bedroom, room2] = twoRooms(0.2);
/** W5, Room 2's own top wall, `value` thick; `first`: the room drawn first (its id sorts first). */
const withOwn = (value, first) => {
  const [b, r] = first === 'bedroom' ? [0, 1] : [1, 0];
  const plan = layout({ rooms: first === 'bedroom' ? [bedroom, room2] : [room2, bedroom] });
  applied(plan, plan.thickness(r, [6.5, 3.2], value), value);
  return { plan, b, r };
};
const thickness = (plan, room, at) => plan.wallAt(room, at).properties.wall_thickness;

test('W2 dragged out: the shared wall goes on, W5 keeps its thickness on the rest', () => {
  for (const value of [0.15, 0.3])
    for (const first of ['bedroom', 'room 2'])
      for (const distance of [0.1, 0.3, 1]) {
        const { plan, b, r } = withOwn(value, first);
        const told = [value, first, distance];
        const shared = plan.wallAt(b, [4, 3]).id;
        applied(plan, plan.wall(b, [5, 1.5], distance), ...told);
        assert.equal(plan.wallAt(b, [4.95 + distance, 3]).id, shared, told.join(' '));
        assert.equal(thickness(plan, b, [4.95 + distance, 3]), 0.2, told.join(' '));
        assert.equal(thickness(plan, r, [7, 3.2]), value, told.join(' '));
      }
});

test('after that drag and a Save the floor takes other edits', () => {
  for (const first of ['bedroom', 'room 2']) {
    const { plan, b, r } = withOwn(0.15, first);
    applied(plan, plan.wall(b, [5, 1.5], 0.3), first);
    plan.save();
    applied(plan, plan.wall(b, [2.5, 0], 0.1), first, 'W1');
    applied(plan, plan.wall(r, [5.5, 6.2], 0.1), first, 'W7');
    const wallId = plan.wallAt(r, [8, 5]).id;
    const set = { type: 'set_property', wallId, property: 'material', value: 'brick' };
    applied(plan, plan.apply(set), first, 'W6’s material');
  }
});

test('dragged back without a Save, every wall is as it was', () => {
  for (const first of ['bedroom', 'room 2']) {
    const { plan, b, r } = withOwn(0.15, first);
    const state = () => [
      plan.outline(0),
      plan.outline(1),
      plan
        .floor()
        .walls.map((wall) => `${wall.autoLabel} ${wall.properties.wall_thickness}`)
        .sort(),
    ];
    plan.save();
    const before = state();
    applied(plan, plan.wall(b, [5, 1.5], 0.3), first);
    applied(plan, plan.wall(b, [5.3, 1.5], -0.3), first, 'back');
    assert.deepEqual(state(), before, first);
    assert.equal(thickness(plan, r, [5.1, 3.2]), 0.15, first);
  }
});

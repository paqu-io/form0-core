import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { applyChanges, diffBuildingPlanSnapshots } from '../src/building-plan/history-changes.js';
import { copyBuildingPlanData as copy } from '../src/building-plan/model.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

const rows = (...ids) => ids.map((id) => ({ id, value: id.toUpperCase() }));

// G22: an edit that reorders a list and also adds or removes entries in it.
for (const [what, before, after] of [
  ['reordered with removals', rows('a', 'b', 'c', 'd', 'e'), rows('d', 'e', 'a')],
  ['reordered with additions', rows('a', 'b', 'c'), rows('c', 'x', 'a', 'b', 'y')],
  ['reordered with both', rows('a', 'b', 'c', 'd'), rows('d', 'x', 'b')],
  [
    'reordered with both, an entry changed',
    rows('a', 'b', 'c', 'd'),
    [...rows('c', 'x'), { id: 'a', value: 'changed' }],
  ],
])
  test(`a list ${what} undoes and redoes exactly (G22)`, () => {
    const plan = (list) => ({ floors: [{ id: 'f', rooms: [{ id: 'r', edges: list }] }] });
    const changes = diffBuildingPlanSnapshots(plan(before), plan(after));
    const undone = copy(plan(after));
    assert.equal(applyChanges(undone, changes, true), true);
    assert.deepEqual(undone, plan(before));
    const redone = copy(undone);
    assert.equal(applyChanges(redone, changes), true);
    assert.deepEqual(redone, plan(after));
  });

/**
 * The example with the shared wall dragged 0.6 into Room 2 (its top at 3.8 for x 3 to 5.2), then
 * Room 2's W7 dragged 2.5 up: the wall passes the step's top, so Room 2's part from x 3 to 5.2
 * leaves (its edges are removed and the rest reordered).
 */
for (const sharedWallDrag of ['widen', 'move_wall'])
  test(`a drag that removes part of a room undoes and redoes (${sharedWallDrag}, G22)`, () => {
    const f = createBuildingPlanExample();
    const session = createBuildingPlanSession({
      snapshot: f.snapshot,
      properties: f.meta.properties,
      editingPolicy: { sharedWallDrag },
    });
    const notch = { type: 'resize_face', floorId: f.floorId, faceId: f.faceA, distance: 0.6 };
    assert.equal(session.apply(notch).status, 'applied');
    const before = session.getSnapshot();
    const floor = before.floors[0];
    const w7 = floor.walls.find((wall) => wall.autoLabel === 'W7');
    const face = floor.rooms[1].faces.find((entry) => entry.wallId === w7.id);
    const drag = { type: 'resize_face', floorId: f.floorId, faceId: face.id, distance: -2.5 };
    assert.equal(session.apply(drag).status, 'applied');
    const after = session.getSnapshot();
    assert.equal(after.floors[0].rooms[1].vertices.length, 5);
    assert.equal(session.undo().status, 'undone');
    assert.deepEqual(session.getSnapshot(), before);
    assert.equal(session.redo().status, 'redone');
    assert.deepEqual(session.getSnapshot(), after);
    assert.deepEqual(session.validate(), []);
  });

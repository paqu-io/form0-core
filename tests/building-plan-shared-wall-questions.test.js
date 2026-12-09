import test from 'node:test';
import assert from 'node:assert/strict';
import { polygonArea } from '../src/building-plan/geometry.js';
import { buildingPlanBoundaryClearanceIssues } from '../src/building-plan/footprints.js';
import { fixture } from './helpers/building-plan-reconciliation.js';

/** An explicit thickness answer on a wall. */
const own = (overrides = {}) => Object.hasOwn(overrides, 'wall_thickness');

test('a shared-wall drag applies without an inherited-change question (G5, accepted at the switch)', () => {
  // The derived core asks only where a contact lands at a width other than the current one;
  // here the jogs copy their adjacent part (F1) and nothing inherited changes.
  const f = fixture();
  f.domain.setEditingPolicy({ inheritedChangePolicy: 'ask' });
  const before = f.domain.getSnapshot();
  const result = f.domain.apply({
    type: 'resize_face',
    floorId: f.floorId,
    faceId: f.sharedFaceId,
    distance: -0.3,
  });
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  assert.deepEqual(f.domain.validate(), []);
  assert.deepEqual(buildingPlanBoundaryClearanceIssues(f.domain.getSnapshot().floors[0]), []);
  assert.equal(f.domain.getSnapshot().floors[0].values.floor_exterior_wall_thickness, 0.5);
  const after = f.domain.getSnapshot();
  assert.equal(f.domain.undo().status, 'undone');
  assert.deepEqual(f.domain.getSnapshot(), before);
  assert.equal(f.domain.redo().status, 'redone');
  assert.deepEqual(f.domain.getSnapshot(), after);
});

for (const [exterior, interior] of [
  [0.5, 0.2],
  [0.2, 0.5],
])
  test(`a shared wall moved out and back writes no answers (G5) (${exterior}/${interior})`, () => {
    // Today's shared-wall drag (F5). Without the inherited-change question (G5, accepted at the
    // switch) no "Keep previous values" answers are written, so the drag back is free. At 0.5/0.2
    // the way out asks once (G25): the stretch of Room 2's west wall beside Room 1's new step
    // becomes their shared interior wall, as when Room 2's side is dragged.
    const f = fixture(exterior, interior, { sharedWallDrag: 'move_wall' });
    f.domain.setEditingPolicy({ inheritedChangePolicy: 'ask', sharedWallDrag: 'move_wall' });
    const start = f.domain.getSnapshot();
    const move = (distance) =>
      f.domain.apply({ type: 'resize_face', floorId: f.floorId, faceId: f.sharedFaceId, distance });
    let out = move(-0.3);
    if (exterior > interior) {
      assert.equal(out.status, 'pending');
      const { message, requestId } = out.uiOperations[0].params;
      assert.match(message, /^1 inherited physical value/);
      out = f.domain.resolveUIRequest(requestId, { value: 'apply' });
    }
    assert.equal(out.status, 'applied', JSON.stringify(out.issues));
    assert.ok(f.domain.getSnapshot().floors[0].walls.every((wall) => !own(wall.overrides)));
    const back = move(0.3);
    assert.equal(back.status, 'applied', JSON.stringify(back.issues));
    for (const previous of start.floors[0].rooms) {
      const room = f.domain.getSnapshot().floors[0].rooms.find((entry) => entry.id === previous.id);
      assert.ok(Math.abs(polygonArea(room.vertices) - polygonArea(previous.vertices)) < 1e-6);
    }
  });

import test from 'node:test';
import assert from 'node:assert/strict';
import { polygonArea } from '../src/building-plan/geometry.js';
import { buildingPlanBoundaryClearanceIssues } from '../src/building-plan/footprints.js';
import { fixture } from './helpers/building-plan-reconciliation.js';
import { sharedFacePair } from './helpers/building-plan-v2.js';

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
      assert.match(message, /^W8\.1 \(part of W8\) is now an interior wall/);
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

test('"Keep previous values" after move_wall: one shared wall at the kept width, from either room (G30)', () => {
  // At 0.5/0.2, W3.1 moved 0.3 into Room 1 asks once (G25): the stretch of Room 2's west wall W8
  // beside Room 1's new step would become their shared interior wall. Kept at W8's 0.5, the step
  // stands one W8 width away and that stretch is one shared wall with 0.5 as its own answer.
  // Before, move_wall edited both rooms and the kept width was dropped: Room 1's step wall and
  // W8, both exterior 0.5, overlapped in one band over 0.1 m.
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  for (const side of [0, 1]) {
    const f = fixture(0.5, 0.2, { sharedWallDrag: 'move_wall' });
    f.domain.setEditingPolicy({ inheritedChangePolicy: 'ask', sharedWallDrag: 'move_wall' });
    const start = f.domain.getSnapshot();
    const faceId = sharedFacePair(start.floors[0])[side];
    const move = (distance) =>
      f.domain.apply({ type: 'resize_face', floorId: f.floorId, faceId, distance });
    let out = move(side ? 0.3 : -0.3);
    assert.equal(out.status, 'pending', `side ${side}`);
    assert.match(
      out.uiOperations[0].params.message,
      /^W8\.1 \(part of W8\) is now an interior wall/
    );
    out = f.domain.resolveUIRequest(out.uiOperations[0].params.requestId, { value: 'preserve' });
    assert.equal(out.status, 'applied', JSON.stringify(out.issues));
    assert.deepEqual(f.domain.validate(), []);
    const floor = f.domain.getSnapshot().floors[0];
    // Walls on the line between Room 1's step (x 2.5) and W8's room face (x 3): one along any
    // stretch, and the stretch beside the step shared by both rooms.
    const onLine = floor.walls.filter((wall) =>
      wall.segments.every((segment) => near(segment.start.x, 2.75) && near(segment.end.x, 2.75))
    );
    const spans = onLine
      .flatMap((wall) =>
        wall.segments.map((s) => [Math.min(s.start.y, s.end.y), Math.max(s.start.y, s.end.y)])
      )
      .sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < spans.length; i++)
      assert.ok(spans[i][0] >= spans[i - 1][1] - 1e-9, `side ${side}: walls in one band`);
    const shared = onLine.find((wall) => wall.sides.filter((entry) => entry.roomId).length === 2);
    assert.ok(shared, `side ${side}: the step shares W8's stretch`);
    assert.equal(shared.exposure, 'interior');
    assert.equal(shared.overrides.wall_thickness, 0.5);
    // Back again: the plan returns and the kept answer goes with the stretch.
    const back = move(side ? -0.3 : 0.3);
    assert.equal(back.status, 'applied', JSON.stringify(back.issues));
    assert.ok(f.domain.getSnapshot().floors[0].walls.every((wall) => !own(wall.overrides)));
    for (const previous of start.floors[0].rooms) {
      const room = f.domain.getSnapshot().floors[0].rooms.find((entry) => entry.id === previous.id);
      assert.ok(Math.abs(polygonArea(room.vertices) - polygonArea(previous.vertices)) < 1e-6);
    }
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// G10 (switch triage, 2026-12-02): a Split divides with its wall. A Split of the shared wall has a
// vertex in each room with one cut id; it stays one cut while a piece of wall runs from it in both
// rooms. When the rooms part, the room that stayed keeps the id and the other's Split is its own,
// so a Rejoin in one room leaves the other's alone. The example's shared wall runs along y 3
// (the Bedroom) and y 3.2 (Room 2) from x 3 to 5; the Split is 1.5 m from its x 5 end.

function fixture(policy = {}) {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `divide-${++serial}`,
    editingPolicy: policy,
  });
  const apply = (operation) => {
    const result = session.apply({ floorId: f.floorId, ...operation });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    return result;
  };
  const rooms = () => session.getSnapshot().floors[0].rooms;
  // The cut ids on each room's vertices.
  const cutsIn = (index) => {
    const ids = rooms()[index].vertices.map((v) => v.editingCutId);
    return [...new Set(ids.filter(Boolean))];
  };
  const cutId = apply({ type: 'split_face', faceId: f.faceA, offset: 1.5 }).created.id;
  return { f, session, apply, rooms, cutsIn, cutId };
}

for (const moved of [0, 1])
  test(`a room moved away has a Split of its own; the room that stayed keeps the id (${moved})`, () => {
    const t = fixture();
    const stayed = 1 - moved;
    t.apply({
      type: 'move_room',
      roomId: t.rooms()[moved].id,
      delta: { x: moved ? 10 : -10, y: 0 },
    });
    assert.deepEqual(t.cutsIn(stayed), [t.cutId]);
    const [own] = t.cutsIn(moved);
    assert.ok(own && own !== t.cutId, 'The moved room has a cut id of its own.');

    t.apply({ type: 'rejoin_cut', cutId: own });
    assert.deepEqual(t.cutsIn(moved), []);
    assert.deepEqual(t.cutsIn(stayed), [t.cutId], "The other room's Split stays.");
    assert.deepEqual(t.session.validate(), []);
  });

test('moved back, the two Splits stay apart; a Rejoin in one leaves a boundary there', () => {
  const t = fixture();
  const bedroom = t.rooms()[0].id;
  t.apply({ type: 'move_room', roomId: bedroom, delta: { x: -10, y: 0 } });
  t.apply({ type: 'move_room', roomId: bedroom, delta: { x: 10, y: 0 } });
  const [own] = t.cutsIn(0);
  assert.notEqual(own, t.cutId);
  assert.deepEqual(t.cutsIn(1), [t.cutId]);

  t.apply({ type: 'rejoin_cut', cutId: own });
  const point = t.rooms()[0].vertices.find((v) => v.x === 3.5 && v.y === 3);
  assert.ok(point && !point.editingCutId && point.physicalBoundaryId, "Room 2's Split bounds it.");
  assert.deepEqual(t.cutsIn(1), [t.cutId]);
});

test('a Split stays one while a wall runs from it in both rooms: a side dragged away, a bend', () => {
  // One portion of the Bedroom's side dragged 1 m away (widen: Room 2 holds): the other portion is
  // still shared.
  const widened = fixture({ sharedWallDrag: 'widen' });
  widened.apply({ type: 'resize_face', faceId: widened.f.faceA, distance: -1 });
  assert.deepEqual(widened.cutsIn(0), [widened.cutId]);
  assert.deepEqual(widened.cutsIn(1), [widened.cutId]);

  // The Split point dragged off the line: the stretches beside it are caps, their source the
  // shared wall.
  const bent = fixture();
  const point = bent.rooms()[0].vertices.find((v) => v.editingCutId === bent.cutId);
  bent.apply({
    type: 'move_corner',
    roomId: bent.rooms()[0].id,
    vertexId: point.id,
    point: { x: point.x, y: point.y - 0.6 },
  });
  assert.deepEqual(bent.cutsIn(0), [bent.cutId]);
  assert.deepEqual(bent.cutsIn(1), [bent.cutId]);
});

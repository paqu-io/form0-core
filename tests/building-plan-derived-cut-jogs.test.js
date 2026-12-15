import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// G12 (switch triage, 2026-12-03): a jog the Split spans retires as an automatic piece. The
// example's shared wall (the Bedroom's face y 3, Room 2's y 3.2, x 3 to 5) Split at x 4.5 from
// Room 2; a piece made 0.4 notches the room that moves, and the notch's step at the Split is a
// wall (F4) carrying the cut at both ends and a copy of the piece's answers (F1). Closing the
// notch retires it: its copied thickness doesn't count, its copied values do (G7).

function fixture(editingPolicy = {}) {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `cut-jog-${++serial}`,
    editingPolicy,
  });
  let scopeId = null;
  const run = (operation) =>
    session.apply({ floorId: f.floorId, ...operation }, scopeId ? { scopeId } : undefined);
  const apply = (operation) => {
    const result = run(operation);
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    return result;
  };
  const rooms = () => session.getSnapshot().floors[0].rooms;
  const walls = () => session.getSnapshot().floors[0].walls;
  const outlines = () => rooms().map((room) => room.vertices.map((v) => [v.x, v.y]));
  apply({ type: 'split_face', faceId: f.faceB, offset: 1.5 });
  // Room 2's face of a Split piece: the retained one (x 3 to 4.5) or the other (x 4.5 to 5).
  const piece = (which) => {
    if (which === 'retained') return f.faceB;
    const room = rooms()[1];
    const at = (id) => room.vertices.find((v) => v.id === id);
    return room.faces.find((face) =>
      face.edgeIds.some((id) => {
        const edge = room.edges.find((entry) => entry.id === id);
        return [at(edge.startId), at(edge.endId)].every((v) => v.y === 3.2 && v.x >= 4.5);
      })
    ).id;
  };
  const enter = () => {
    scopeId = 'entry';
    session.beginScope({ id: scopeId });
  };
  return { f, session, run, apply, rooms, walls, outlines, piece, enter };
}

const thickness = (faceId, activeRoomId, change) => ({
  type: 'set_property',
  faceId,
  activeRoomId,
  property: 'wall_thickness',
  ...change,
});

for (const which of ['retained', 'other'])
  for (const anchoring of [1, 0])
    for (const anchor of ['room_face', 'midline'])
      test(`a thicker Split piece reset closes its notch (${which}, room ${anchoring}, ${anchor})`, () => {
        const t = fixture();
        const split = t.outlines();
        const count = t.walls().length;
        const faceId = t.piece(which);
        const roomId = t.rooms()[anchoring].id;
        t.apply({ ...thickness(faceId, roomId, { value: 0.4 }), anchor });
        assert.ok(t.walls().length > count, 'The notch has steps of its own.');
        t.apply({ ...thickness(faceId, roomId, { reset: true }), anchor });
        assert.deepEqual(t.outlines(), split);
        assert.equal(t.walls().length, count);
        assert.deepEqual(t.session.validate(), []);
      });

test('the inherited width typed back closes the notch too', () => {
  const t = fixture();
  const split = t.outlines();
  const roomId = t.rooms()[1].id;
  t.apply(thickness(t.f.faceB, roomId, { value: 0.4 }));
  t.apply(thickness(t.f.faceB, roomId, { value: 0.2 }));
  assert.deepEqual(t.outlines(), split);
});

for (const sharedWallDrag of ['widen', 'move_wall'])
  test(`inside an unsaved entry the reset closes the notch (${sharedWallDrag})`, () => {
    const t = fixture({ sharedWallDrag });
    t.enter();
    const split = t.outlines();
    const roomId = t.rooms()[1].id;
    t.apply(thickness(t.f.faceB, roomId, { value: 0.4 }));
    t.apply(thickness(t.f.faceB, roomId, { reset: true }));
    assert.deepEqual(t.outlines(), split);
  });

// The Bedroom's face of the retained piece, whose finish the step copies.
function finished(t) {
  const floor = t.session.getSnapshot().floors[0];
  const wallId = floor.rooms[1].faces.find((face) => face.id === t.f.faceB).wallId;
  const faceId = floor.rooms[0].faces.find((face) => face.wallId === wallId).id;
  t.apply({ type: 'set_property', faceId, property: 'finish', value: 'painted' });
  t.apply(thickness(t.f.faceB, floor.rooms[1].id, { value: 0.4 }));
  const step = t
    .walls()
    .find((wall) => wall.lineage?.dividedFromWallId === wallId && wall.id !== wallId);
  assert.equal(step.sides.find((side) => side.roomId).overrides.finish, 'painted');
  return faceId;
}

test("a step's copied finish closes with it while its wall keeps the finish", () => {
  const t = fixture();
  const split = t.outlines();
  finished(t);
  t.apply(thickness(t.f.faceB, t.rooms()[1].id, { reset: true }));
  assert.deepEqual(t.outlines(), split);
});

test("once its wall's finish changes, closing the step asks (as G7's heights)", () => {
  const t = fixture();
  const faceId = finished(t);
  t.apply({ type: 'set_property', faceId, property: 'finish', value: 'paper' });
  const before = t.session.getSnapshot();
  const result = t.run(thickness(t.f.faceB, t.rooms()[1].id, { reset: true }));
  // Queue item 1 (2026-12-15): it refused; now it asks, and kept, the plan is as before.
  assert.equal(result.status, 'pending', JSON.stringify(result.issues));
  const question = result.uiOperations[0].params;
  assert.match(question.title, / no longer in the plan$/);
  assert.match(question.message, /: painted\.$/);
  const kept = t.session.resolveUIRequest(question.requestId, { value: 'cancel' });
  assert.equal(kept.status, 'unchanged');
  assert.deepEqual(t.session.getSnapshot(), before);
});

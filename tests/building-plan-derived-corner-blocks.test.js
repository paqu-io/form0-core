import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// G9 (switch triage, 2026-12-02): a junction's corner block moves with the stretch, as caps do.
// The example's shared wall (the Bedroom's face y 3, Room 2's y 3.2, x 3 to 5) Split at x 3.5, the
// Bedroom's portion pushed 0.6 into Room 2: Room 2 wraps round the new 0.2 m step (its jog at
// x 3.3), and the 0.2 m between its jog and its Split (y 3.8) is a wall of its own, the corner
// block. Dragged back, that block goes too, unless answers of its own keep it a wall (M7).

function fixture(editingPolicy = { sharedWallDrag: 'move_wall' }, scopeId = null) {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `block-${++serial}`,
    editingPolicy,
  });
  const run = (operation, scope = scopeId) =>
    session.apply({ floorId: f.floorId, ...operation }, scope ? { scopeId: scope } : undefined);
  const apply = (operation, scope) => {
    const result = run(operation, scope);
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    return result;
  };
  const rooms = () => session.getSnapshot().floors[0].rooms;
  const outlines = () => rooms().map((room) => room.vertices.map((v) => [v.x, v.y]));
  const at = (index, x, y) =>
    rooms()[index].vertices.find((v) => Math.abs(v.x - x) < 1e-9 && Math.abs(v.y - y) < 1e-9);
  // The Bedroom's face on the line at `y`, between x 3.5 and 5.
  const bedroomFaceAt = (y) => {
    const room = rooms()[0];
    const edge = room.edges.find((entry) =>
      [entry.startId, entry.endId].every(
        (id) => Math.abs(room.vertices.find((v) => v.id === id).y - y) < 1e-9
      )
    );
    return room.faces.find((face) => face.edgeIds.includes(edge.id)).id;
  };
  apply({ type: 'split_face', faceId: f.faceA, offset: 1.5 }, null);
  const split = outlines();
  if (scopeId) session.beginScope({ id: scopeId });
  apply({ type: 'resize_face', faceId: f.faceA, distance: 0.6 });
  return { f, session, run, apply, rooms, outlines, at, bedroomFaceAt, split };
}

test('a pushed Split portion dragged back returns both rooms, their Splits facing (move_wall)', () => {
  const t = fixture();
  assert.ok(t.at(1, 3.3, 3.8), "Room 2's jog wraps round the step.");
  t.apply({ type: 'resize_face', faceId: t.bedroomFaceAt(3.6), distance: -0.6 });
  assert.deepEqual(t.outlines(), t.split);
  assert.ok(t.at(0, 3.5, 3).editingCutId && t.at(1, 3.5, 3.2).editingCutId);
  assert.deepEqual(t.session.validate(), []);
});

test("dragged back part way, the neighbour's corner wall goes with it: no finger left", () => {
  const t = fixture();
  t.apply({ type: 'resize_face', faceId: t.bedroomFaceAt(3.6), distance: -0.3 });
  assert.ok(t.at(1, 3.3, 3.5) && t.at(1, 3.5, 3.5), "Room 2's jog shortens to y 3.5.");
  assert.ok(
    t.rooms()[1].vertices.every((v) => Math.abs(v.y - 3.8) > 1e-9),
    'Nothing of Room 2 stays at y 3.8.'
  );
  assert.deepEqual(t.session.validate(), []);
});

test("inside an unsaved entry, widen's drag back returns both rooms (the entry return)", () => {
  const t = fixture({ sharedWallDrag: 'widen' }, 'entry');
  t.apply({ type: 'resize_face', faceId: t.bedroomFaceAt(3.6), distance: -0.6 });
  assert.deepEqual(t.outlines(), t.split);
  assert.deepEqual(t.session.validate(), []);
});

test('a corner wall with an answer of its own stays: the drag back refuses (M7)', () => {
  const t = fixture();
  const room = t.rooms()[1];
  const [a, b] = [t.at(1, 3.3, 3.8), t.at(1, 3.5, 3.8)];
  const edge = room.edges.find((entry) => entry.startId === a.id && entry.endId === b.id);
  const block = room.faces.find((face) => face.edgeIds.includes(edge.id));
  t.apply({ type: 'set_property', faceId: block.id, property: 'finish', value: 'tiled' });
  const result = t.run({ type: 'resize_face', faceId: t.bedroomFaceAt(3.6), distance: -0.6 });
  assert.equal(result.status, 'conflict');
  assert.equal(result.issues[0].code, 'wall_clearance_conflict');
});

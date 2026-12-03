import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession, expandBuildingPlanSchema } from '../src/index.js';
import { createBuildingPlanSnapshot } from '../src/building-plan/model.js';
import { roomBounds } from '../src/building-plan/geometry.js';

const meta = expandBuildingPlanSchema({
  form: { elements: [{ type: 'BuildingPlanSection', key: 'plan', data_name: 'plan' }] },
}).buildingPlanMeta[0];
const near = (a, b) => Math.abs(a - b) < 1e-6;

/** A session on the derived core with one floor (all walls 0.2). */
function fixture() {
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: createBuildingPlanSnapshot(),
    properties: meta.properties,
    createId: () => `rr-${++serial}`,
  });
  const floorId = session.apply({ type: 'create_floor', values: {} }).created.id;
  const apply = (operation) => {
    const result = session.apply({ floorId, ...operation });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(session.validate(), []);
    return result;
  };
  const room = (rectangle) => apply({ type: 'create_room', rectangle }).created.id;
  const floor = () => session.getSnapshot().floors[0];
  const byId = (id) => floor().rooms.find((entry) => entry.id === id);
  return { session, floorId, apply, room, floor, byId };
}
/** The row on a room's side at x (or y) = value. */
const faceAt = (room, axis, value) =>
  room.faces.find((face) =>
    face.edgeIds.some((id) => {
      const edge = room.edges.find((entry) => entry.id === id);
      return [edge.startId, edge.endId]
        .map((v) => room.vertices.find((p) => p.id === v))
        .every((p) => near(p[axis], value));
    })
  );

// Rule 4 (item 3, G16): a 0.9 m door 1 m along a 5 m wall keeps its distance from the end that
// stays; when both ends move, its proportional place. Where it was: x 1 to 1.9.
for (const [label, rectangle, from] of [
  ['the left side moves', { x: -1, y: 0, width: 6, height: 3 }, 1],
  ['the right side moves', { x: 0, y: 0, width: 6, height: 3 }, 1],
  ['both sides move', { x: -1, y: 0, width: 7, height: 3 }, -1 + 1.45 * (7 / 5) - 0.45],
  ['only the height changes', { x: 0, y: 0, width: 5, height: 4 }, 1],
])
  test(`resize_room scales a room that shares no wall; its door when ${label} (G16)`, () => {
    const t = fixture();
    const id = t.room({ x: 0, y: 0, width: 5, height: 3 });
    const wall = t.floor().walls.find((entry) => entry.segments[0].start.y < 0);
    t.apply({
      type: 'create_opening',
      wallId: wall.id,
      kind: 'door',
      offset: 1,
      width: 0.9,
      height: 2,
    });
    t.apply({ type: 'resize_room', roomId: id, rectangle });
    const bounds = roomBounds(t.byId(id));
    assert.deepEqual(
      [bounds.x, bounds.y, bounds.width, bounds.height],
      [rectangle.x, rectangle.y, rectangle.width, rectangle.height]
    );
    const after = t.floor().walls.find((entry) => entry.id === wall.id);
    const door = after.doors[0];
    const { start, end } = after.segments[0];
    const direction = Math.sign(end.x - start.x);
    const ends = [
      start.x + direction * door.offset,
      start.x + direction * (door.offset + door.width),
    ];
    assert.ok(near(door.width, 0.9));
    assert.ok(near(Math.min(...ends), from), `the door starts at x ${Math.min(...ends)}`);
  });

test('resize_room asks to remove a door that no longer fits its wall, as face drags do (G16, G6)', () => {
  const t = fixture();
  const id = t.room({ x: 0, y: 0, width: 5, height: 3 });
  const wall = t.floor().walls.find((entry) => entry.segments[0].start.y < 0);
  const doorId = t.apply({
    type: 'create_opening',
    wallId: wall.id,
    kind: 'door',
    offset: 3.5,
    width: 0.9,
    height: 2,
  }).created.id;
  const before = t.session.getSnapshot();
  const operation = {
    type: 'resize_room',
    floorId: t.floorId,
    roomId: id,
    rectangle: { x: 0, y: 0, width: 4, height: 3 },
  };
  // The command names the door, so the session offers its removal (G6; G16 refused unnamed).
  const result = t.session.apply(operation);
  assert.equal(result.status, 'conflict');
  assert.equal(result.issues[0].code, 'opening_cut_requires_confirmation');
  assert.deepEqual(result.issues[0].openingIds, [doorId]);
  assert.deepEqual(t.session.getSnapshot(), before);
  t.apply({ ...operation, removeOpeningIds: [doorId] });
  assert.ok(t.floor().walls.every((entry) => entry.doors.every((door) => door.id !== doorId)));
  assert.equal(t.session.undo().status, 'undone');
  assert.deepEqual(t.session.getSnapshot(), before);
});

test('resize_room moves the sides of a room sharing walls as face drags; the neighbour follows', () => {
  const t = fixture();
  const a = t.room({ x: 0, y: 0, width: 5, height: 3 });
  const b = t.room({ x: 5.2, y: 0, width: 4, height: 3 });
  t.apply({ type: 'resize_room', roomId: a, rectangle: { x: 0, y: 0, width: 5.5, height: 3.5 } });
  const [boundsA, boundsB] = [a, b].map((id) => roomBounds(t.byId(id)));
  assert.ok(near(boundsA.width, 5.5) && near(boundsA.height, 3.5));
  assert.ok(near(boundsB.x, 5.7), 'B follows the shared wall');
  assert.ok(near(boundsB.width, 3.5));
});

test('bounded size preservation propagates only through the supplied room group', () => {
  const t = fixture();
  const a = t.room({ x: 0, y: 0, width: 5, height: 3 });
  const b = t.room({ x: 5.2, y: 0, width: 4, height: 3 });
  const c = t.room({ x: 9.4, y: 0, width: 4, height: 3 });
  const faceA = faceAt(t.byId(a), 'x', 5).id;
  const before = t.session.getSnapshot();
  const operation = {
    type: 'resize_preserve_group',
    floorId: t.floorId,
    faceId: faceA,
    distance: 0.5,
    affectedRoomIds: [a, b],
    preserveRoomIds: [b],
  };
  const denied = t.session.apply(operation);
  assert.equal(denied.status, 'conflict');
  assert.equal(denied.issues[0].code, 'outside_affected_group');
  assert.deepEqual(t.session.getSnapshot(), before);
  t.apply({ ...operation, affectedRoomIds: [a, b, c], preserveRoomIds: [b, c] });
  assert.ok(near(roomBounds(t.byId(b)).width, 4));
  assert.ok(near(roomBounds(t.byId(c)).width, 4));
  assert.ok(near(roomBounds(t.byId(c)).x, 9.9));
  assert.equal(t.session.undo().status, 'undone');
  assert.deepEqual(t.session.getSnapshot(), before);
  const missing = t.session.apply({ ...operation, affectedRoomIds: [] });
  assert.equal(missing.issues[0].code, 'affected_group_required');
});

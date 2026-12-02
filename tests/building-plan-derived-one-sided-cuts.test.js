import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// G21 (switch triage, 2026-12-02): a room joining a wall that has a Split on the other room's side
// only. The Split divides the shared wall, and the joining room gets a station facing it (as the
// old engine did); before, the shared wall ran through the Split and the write-back refused
// (`invalid_binding`). The example's Bedroom is 0..5 × 0..3, Room 2 3..8 × 3.2..6.2; they share
// x 3 to 5.

function fixture() {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `one-sided-${++serial}`,
  });
  const apply = (operation) => {
    const result = session.apply({ floorId: f.floorId, ...operation });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    return result;
  };
  const rooms = () => session.getSnapshot().floors[0].rooms;
  const bedroom = rooms()[0].id;
  const moveBedroom = (dy) =>
    apply({ type: 'move_room', roomId: bedroom, delta: { x: 0, y: dy }, attach: true });
  const at = (index, x, y) =>
    rooms()[index].vertices.find((v) => Math.abs(v.x - x) < 1e-9 && Math.abs(v.y - y) < 1e-9);
  // The walls each room's faces show, in outline order.
  const walls = (index) => {
    const floor = session.getSnapshot().floors[0];
    return floor.rooms[index].faces.map(
      (face) => floor.walls.find((wall) => wall.id === face.wallId).autoLabel
    );
  };
  return { f, session, apply, rooms, moveBedroom, at, walls };
}

// Room 2's top side, x 3 to 8 once the Bedroom is away: Split 0.5 m from x 3.
function splitRoom2Top(t) {
  const room = t.rooms()[1];
  const start = t.at(1, 3, 3.2);
  const edge = room.edges.find((entry) => entry.startId === start.id);
  const face = room.faces.find((entry) => entry.edgeIds.includes(edge.id));
  return t.apply({ type: 'split_face', faceId: face.id, offset: 0.5 }).created.id;
}

function assertJoinedOverSplit(t, cutId) {
  assert.ok(t.at(1, 3.5, 3.2)?.editingCutId === cutId, "Room 2's Split stays.");
  const facing = t.at(0, 3.5, 3);
  assert.ok(facing && !facing.editingCutId && facing.physicalBoundaryId, 'A station faces it.');
  assert.ok(t.at(0, 3, 3)?.physicalBoundaryId, 'The contact starts at x 3.');
  assert.deepEqual(t.session.validate(), []);
}

test("a room joining a wall Split on the other room's side: a station faces the Split", () => {
  const t = fixture();
  t.moveBedroom(-3);
  const cutId = splitRoom2Top(t);
  t.moveBedroom(3);
  assertJoinedOverSplit(t, cutId);
  // Two shared walls, x 3 to 3.5 and 3.5 to 5: the same two in both rooms' lists.
  const shared = t.walls(0).filter((label) => t.walls(1).includes(label));
  assert.equal(shared.length, 2);

  // Rejoining Room 2's Split joins the shared wall again; the station facing it goes.
  t.apply({ type: 'rejoin_cut', cutId });
  assert.equal(t.at(0, 3.5, 3), undefined);
  assert.equal(t.at(1, 3.5, 3.2), undefined);
  assert.equal(t.walls(0).filter((label) => t.walls(1).includes(label)).length, 1);
  assert.deepEqual(t.session.validate(), []);
});

test("moved away, its own Split rejoined, moved back: it joins over the other room's Split", () => {
  const t = fixture();
  const cutId = t.apply({ type: 'split_face', faceId: t.f.faceA, offset: 1.5 }).created.id;
  t.moveBedroom(-3);
  const own = t.rooms()[0].vertices.find((v) => v.editingCutId).editingCutId;
  t.apply({ type: 'rejoin_cut', cutId: own });
  t.moveBedroom(3);
  assertJoinedOverSplit(t, cutId);
});

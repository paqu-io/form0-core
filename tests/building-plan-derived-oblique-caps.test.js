import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// G4a (switch triage): Room 2's north-west corner moved to (3, 2.6) slants the shared wall by
// about 6.8°. The Bedroom's line then runs 0.22 m past the shared stretch to a corner at x = 2.8,
// along Room 2's corner: material wholly inside Room 2's walls, so caps (F4), as on a square plan.
// The cap test measured them as rectangles, whose square ends cross the Bedroom's own space at that
// slanted corner, so they stayed walls and a drag made the Bedroom's outline double back.

const f = createBuildingPlanExample();
function slanted(sharedWallDrag) {
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: structuredClone(f.snapshot),
    properties: f.meta.properties,
    createId: () => `oblique-${++serial}`,
    editingPolicy: { inheritedChangePolicy: 'apply', sharedWallDrag },
  });
  const apply = (operation) => {
    const result = session.apply({ floorId: f.floorId, ...operation });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(session.validate(), []);
  };
  const room2 = f.snapshot.floors[0].rooms[1];
  const corner = room2.vertices.find((v) => v.x === 3 && v.y === 3.2);
  apply({ type: 'move_corner', roomId: room2.id, vertexId: corner.id, point: { x: 3, y: 2.6 } });
  // The example's shared faces stay the diagonal's (the Bedroom's, Room 2's).
  const faces = () => [f.faceA, f.faceB];
  return { session, apply, faces };
}

const outline = (room) => room.vertices.map((v) => [v.x, v.y]);
const near = (actual, expected) =>
  actual.length === expected.length &&
  actual.every(([x, y], i) => Math.hypot(x - expected[i][0], y - expected[i][1]) < 5e-4);
// The Bedroom once its side of the shared wall is 0.3 m further in Room 2: its corner beside
// Room 2's corner slides along Room 2's west wall (x = 2.8) to that wall's outer corner.
const followed = [
  [0, 0],
  [5, 0],
  [5, 2.864],
  [5, 2.941],
  [3.024, 2.704],
  [2.8, 2.677],
  [2.8, 2.902],
  [2.8, 3],
  [0, 3],
];

test("stretches along a neighbour's corner at a slanted corner are caps, without rows", () => {
  const { session } = slanted('widen');
  const bedroom = session.getSnapshot().floors[0].rooms[0];
  const bound = new Set(bedroom.faces.flatMap((face) => face.edgeIds));
  const vertex = (id) => bedroom.vertices.find((v) => v.id === id);
  const unbound = bedroom.edges
    .filter((edge) => !bound.has(edge.id))
    .map((edge) => [vertex(edge.startId), vertex(edge.endId)].map((v) => [v.x, v.y]));
  assert.equal(unbound.length, 2, JSON.stringify(unbound));
  assert.ok(
    near(unbound[0], [
      [3.024, 2.401],
      [2.8, 2.375],
    ]),
    JSON.stringify(unbound)
  );
  assert.ok(
    near(unbound[1], [
      [2.8, 2.375],
      [2.8, 2.6],
    ]),
    JSON.stringify(unbound)
  );
});

test("the following room's end slides along the neighbour's wall (move_wall, Room 2's side)", () => {
  const { session, apply, faces } = slanted('move_wall');
  apply({ type: 'resize_face', faceId: faces()[1], distance: -0.3 });
  const bedroom = session.getSnapshot().floors[0].rooms[0];
  assert.ok(near(outline(bedroom), followed), JSON.stringify(outline(bedroom)));
});

test("the dragged room's end slides along the neighbour's wall (widen, the Bedroom's side)", () => {
  const { session, apply, faces } = slanted('widen');
  apply({ type: 'resize_face', faceId: faces()[0], distance: 0.3 });
  const bedroom = session.getSnapshot().floors[0].rooms[0];
  assert.ok(near(outline(bedroom), followed), JSON.stringify(outline(bedroom)));
});

test('a shared wall pushed into the Bedroom and dragged back returns both rooms (move_wall)', () => {
  const { session, apply, faces } = slanted('move_wall');
  const before = session.getSnapshot().floors[0].rooms;
  apply({ type: 'resize_face', faceId: faces()[1], distance: 0.3 });
  apply({ type: 'resize_face', faceId: faces()[1], distance: -0.3 });
  // Corners keep their ids; the Bedroom's two stations are placed again (one passed by its corner
  // sliding back along x = 2.8, the other moved off the contact's end with its line).
  const corners = (room) => room.vertices.filter((v) => !v.physicalBoundaryId).map((v) => v.id);
  for (const [index, room] of session.getSnapshot().floors[0].rooms.entries()) {
    const old = before[index];
    assert.deepEqual(corners(room), corners(old), room.id);
    assert.ok(near(outline(room), outline(old)), JSON.stringify(outline(room)));
  }
});

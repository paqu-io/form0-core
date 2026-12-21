import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// G4b (switch triage, A2): Room 2's north-west or north-east corner moved to y = 2.6 slants the
// shared wall by about 6.8°. When Room 2's side pushes into the Bedroom, Room 2's return where
// the shared stretch ends runs on the Bedroom's east wall line (x = 5), so its wall continues that
// wall, as a shrinking room's return already ran along it (outside it, x = 5.2). A further push or
// pull slides along the return; dragged back onto the line beyond, it closes as a step does.

const f = createBuildingPlanExample();
function slanted(corner, sharedWallDrag = 'move_wall') {
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: structuredClone(f.snapshot),
    properties: f.meta.properties,
    createId: () => `oblique-return-${++serial}`,
    editingPolicy: { inheritedChangePolicy: 'apply', sharedWallDrag },
  });
  const apply = (operation, options) => {
    const result = session.apply({ floorId: f.floorId, ...operation }, options);
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(session.validate(), []);
  };
  const room2 = f.snapshot.floors[0].rooms[1];
  const vertex = room2.vertices.find((v) => v.x === (corner ? 8 : 3) && v.y === 3.2);
  apply({
    type: 'move_corner',
    roomId: room2.id,
    vertexId: vertex.id,
    point: { x: vertex.x, y: 2.6 },
  });
  // The example's shared faces (the Bedroom's, Room 2's) stay the slanted wall's.
  const drag = (distance, options) =>
    apply({ type: 'resize_face', faceId: f.faceB, distance }, options);
  const rooms = () => session.getSnapshot().floors[0].rooms;
  return { session, apply, drag, rooms };
}

const outline = (room) => room.vertices.map((v) => [v.x, v.y]);
const near = (actual, expected) =>
  actual.length === expected.length &&
  actual.every(([x, y], i) => Math.hypot(x - expected[i][0], y - expected[i][1]) < 5e-6);
const room2With = (front) => [...front, [8, 3.2], [8, 6.2], [3, 6.2], [3, 3]];

test("a growing room's return where the shared stretch ends continues the other room's wall", () => {
  const { drag, rooms } = slanted(0);
  drag(0.3);
  const expected = room2With([
    [3, 2.297848],
    [4.976171, 2.534988],
    [5, 2.537848],
    [5, 2.84],
  ]);
  assert.ok(near(outline(rooms()[1]), expected), JSON.stringify(outline(rooms()[1])));
});

test("a return short of the contact's end leaves nothing of the old line before it", () => {
  const { drag, rooms } = slanted(1);
  drag(0.3);
  // On x = 3 the Bedroom's return now meets Room 2's west wall down to y = 3 (G4, option B).
  const expected = [
    [3, 2.897848],
    [5, 2.657848],
    [5, 2.96],
    [8, 2.6],
    [8, 6.2],
    [3, 6.2],
    [3, 3],
  ];
  assert.ok(near(outline(rooms()[1]), expected), JSON.stringify(outline(rooms()[1])));
});

test('pushed further or partly back, the return slides along the wall it continues', () => {
  for (const [second, front] of [
    [
      0.2,
      [
        [3, 2.096413],
        [4.976171, 2.333553],
        [5, 2.336413],
        [5, 2.84],
      ],
    ],
    [
      -0.15,
      [
        [3, 2.448924],
        [4.976171, 2.686064],
        [5, 2.688924],
        [5, 2.84],
      ],
    ],
  ]) {
    const { drag, rooms } = slanted(0);
    drag(0.3);
    drag(second);
    assert.ok(near(outline(rooms()[1]), room2With(front)), JSON.stringify(outline(rooms()[1])));
  }
});

test('a return along a wall closes when its line goes back: both rooms return', () => {
  // Corners keep their ids; a station the drag moved may be placed again.
  const corners = (room) => room.vertices.filter((v) => !v.physicalBoundaryId).map((v) => v.id);
  const same = (session, before) =>
    session.getSnapshot().floors[0].rooms.forEach((room, index) => {
      assert.deepEqual(corners(room), corners(before[index]), room.id);
      assert.ok(near(outline(room), outline(before[index])), JSON.stringify(outline(room)));
    });
  // Room 2 dragged away (its return outside the Bedroom's wall, x = 5.2) and back.
  const away = slanted(0);
  const start = away.rooms();
  away.drag(-0.3);
  away.drag(0.3);
  same(away.session, start);
  // In an entry under `widen`: the Bedroom's side pushed into Room 2, then dragged back (the
  // entry returns the neighbour it pushed, F7 addendum).
  const entry = slanted(0, 'widen');
  const before = entry.rooms();
  entry.session.beginScope({ id: 'entry' });
  for (const distance of [0.3, -0.3])
    entry.apply({ type: 'resize_face', faceId: f.faceA, distance }, { scopeId: 'entry' });
  same(entry.session, before);
});

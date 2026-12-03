import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

const round = (value) => Math.round(value * 1000) / 1000 + 0;

/** The example. */
function example() {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `k-${++serial}`,
  });
  const floor = () => session.getSnapshot().floors[0];
  const moveCorner = (roomIndex, [x, y], point) => {
    const room = floor().rooms[roomIndex];
    const vertex = room.vertices.find((v) => v.x === x && v.y === y);
    return session.apply({
      type: 'move_corner',
      floorId: f.floorId,
      roomId: room.id,
      vertexId: vertex.id,
      point,
    });
  };
  return { f, session, floor, moveCorner };
}
const outline = (room) => room.vertices.map((v) => [round(v.x), round(v.y)]);

test('a corner moved along its wall gives the same plan as today', () => {
  // Today's engine gave these outlines (item 3 comparison); no wall is added or renamed.
  const t = example();
  const result = t.moveCorner(0, [5, 3], { x: 5.3, y: 3 });
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  assert.deepEqual(t.session.validate(), []);
  assert.deepEqual(t.floor().rooms.map(outline), [
    [
      [0, 0],
      [5, 0],
      [5.3, 3],
      [3, 3],
      [0, 3],
    ],
    [
      [3, 3.2],
      [5.3, 3.2],
      [8, 3.2],
      [8, 6.2],
      [3, 6.2],
    ],
  ]);
  assert.deepEqual(
    t.floor().walls.map((wall) => wall.autoLabel),
    ['W1', 'W2', 'W3', 'W3.1', 'W4', 'W5', 'W6', 'W7', 'W8']
  );
});

test('a shared corner turns the wall: the neighbour follows on the parallel line (F8)', () => {
  const derived = example();
  const id = derived.floor().rooms[0].id;
  const result = derived.moveCorner(0, [5, 3], { x: 5, y: 3.5 });
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  assert.deepEqual(derived.session.validate(), []);
  // Today's outlines: A's run turns about (0,3); B's facing stretch moves to the parallel line,
  // its corner where its own lines meet, with a square return at A's east wall.
  assert.deepEqual(derived.floor().rooms.map(outline), [
    [
      [0, 0],
      [5, 0],
      [5, 3.2],
      [5, 3.5],
      [3.02, 3.302],
      [0, 3],
    ],
    [
      [3, 3.501],
      [4.98, 3.699],
      [5.2, 3.721],
      [5.2, 3.5],
      [5.2, 3.2],
      [8, 3.2],
      [8, 6.2],
      [3, 6.2],
    ],
  ]);
  const floor = derived.floor();
  const [a, b] = floor.rooms;
  const shared = floor.walls.filter((wall) => wall.sides.filter((s) => s.roomId).length === 2);
  assert.ok(
    shared.some((wall) => wall.autoLabel === 'W3.1'),
    'W3.1 stays the shared wall'
  );
  assert.ok(
    shared.some((wall) => wall.autoLabel.startsWith('W2')),
    "B's return meets A's east wall: that wall continues over the contact (F2)"
  );
  assert.equal(a.id, id);
  assert.ok(b.vertices.some((v) => round(v.x) === 5.2));
});

test('an exterior corner turns its two walls; rows keep their walls', () => {
  const t = example();
  const before = t.floor();
  const result = t.moveCorner(1, [8, 6.2], { x: 8.5, y: 6.7 });
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  assert.deepEqual(t.session.validate(), []);
  const floor = t.floor();
  assert.deepEqual(
    floor.walls.map((wall) => wall.autoLabel).sort(),
    before.walls.map((wall) => wall.autoLabel).sort()
  );
  assert.ok(floor.rooms[1].vertices.some((v) => v.x === 8.5 && v.y === 6.7));
});

test('refusals: an unknown corner, a corner that turns the room inside out', () => {
  const t = example();
  const room = t.floor().rooms[0];
  const unknown = t.session.apply({
    type: 'move_corner',
    floorId: t.f.floorId,
    roomId: room.id,
    vertexId: 'nowhere',
    point: { x: 1, y: 1 },
  });
  assert.equal(unknown.issues[0].code, 'invalid_corner');
  const inverted = t.moveCorner(0, [5, 3], { x: -2, y: -2 });
  assert.notEqual(inverted.status, 'applied');
  assert.equal(inverted.issues[0].code, 'invalid_room_geometry');
});

const SMALLER = 'Try a smaller move.';

for (const [what, roomIndex, corner, point, message] of [
  ['onto the far end of its wall', 1, [8, 6.2], { x: 3, y: 6.2 }, 'collapse a wall'],
  ['onto the far end of its other wall', 1, [8, 6.2], { x: 8, y: 3.2 }, 'collapse a wall'],
  ['past the far end of its wall', 1, [8, 6.2], { x: 2, y: 6.2 }, "make the room's walls cross"],
  [
    'past the far end of its other wall',
    1,
    [8, 6.2],
    { x: 8, y: 2 },
    "make the room's walls cross",
  ],
  ['across the room', 0, [0, 0], { x: 7.5, y: 4.5 }, 'turn the room inside out'],
])
  test(`a corner moved ${what} refuses, saying what to do (G6)`, () => {
    const t = example();
    const before = t.session.getSnapshot();
    const result = t.moveCorner(roomIndex, corner, point);
    assert.equal(result.status, 'conflict');
    assert.equal(result.issues[0].code, 'invalid_room_geometry');
    assert.equal(result.issues[0].message, `This corner would ${message}. ${SMALLER}`);
    assert.deepEqual(t.session.getSnapshot(), before);
  });

test('a corner move that would break a notched outline refuses, saying what to do (G6)', () => {
  const t = example();
  const notch = { type: 'resize_face', floorId: t.f.floorId, faceId: t.f.faceA, distance: 0.6 };
  assert.equal(t.session.apply(notch).status, 'applied');
  const before = t.session.getSnapshot();
  const result = t.moveCorner(1, [3, 3.8], { x: 6, y: 3.8 });
  assert.equal(result.status, 'conflict');
  assert.equal(result.issues[0].code, 'invalid_room_geometry');
  assert.equal(result.issues[0].message, `This edit would break the room outline. ${SMALLER}`);
  assert.deepEqual(t.session.getSnapshot(), before);
});

const doorIds = (floor) => floor.walls.flatMap((wall) => wall.doors.map((door) => door.id));

for (const [what, point] of [
  ['along its wall, past the door', { x: 4, y: 3 }],
  ["onto the station, collapsing the door's stretch", { x: 3, y: 3 }],
])
  test(`a corner moved ${what} asks to remove the door, as face drags do (G23)`, () => {
    const t = example();
    const before = t.session.getSnapshot();
    const [door] = doorIds(t.floor());
    const result = t.moveCorner(0, [5, 3], point);
    assert.equal(result.status, 'conflict');
    assert.equal(result.issues[0].code, 'opening_cut_requires_confirmation');
    assert.deepEqual(result.issues[0].openingIds, [door]);
    assert.deepEqual(t.session.getSnapshot(), before);
    const room = t.floor().rooms[0];
    const confirmed = t.session.apply({
      type: 'move_corner',
      floorId: t.f.floorId,
      roomId: room.id,
      vertexId: room.vertices.find((v) => v.x === 5 && v.y === 3).id,
      point,
      removeOpeningIds: [door],
    });
    assert.equal(confirmed.status, 'applied', JSON.stringify(confirmed.issues));
    assert.deepEqual(doorIds(t.floor()), []);
    assert.deepEqual(t.session.validate(), []);
    assert.equal(t.session.undo().status, 'undone');
    assert.deepEqual(t.session.getSnapshot(), before);
  });

import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession, validateBuildingPlanSnapshot } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import {
  faceCentreline,
  newFreeWallFace,
  newFreeWallWidth,
} from '../src/building-plan/free-wall-lines.js';

// 4a-1 (2026-11-20): a column lies inside its room plus the room's own walls, and may touch but
// not overlap another column, a door or a window; the derived engine refuses any edit that breaks
// it. The example's bedroom is 0..5 × 0..3 m with 20 cm walls outside it (its right wall W2 from
// x 5 to 5.2), and a door "Shared door" in its lower wall from x 3.6 to 4.5.

function example() {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
  });
  const floor = () => session.getSnapshot().floors[0];
  const room = () => floor().rooms[0];
  const apply = (operation) => session.apply({ floorId: f.floorId, ...operation });
  const column = (x, y, size = 0.3) =>
    apply({
      type: 'create_element',
      roomId: room().id,
      collection: 'columns',
      element: { position: { x, y }, width: size, height: size },
      values: {},
    });
  return { f, session, floor, room, apply, column };
}
const codes = (result) => (result.issues || []).map((issue) => issue.code);

test('a column may stand in its room’s wall, up to the far face', () => {
  const t = example();
  // Flush with the far face of W2: 10 cm in the room, 20 cm in the wall, its centre in the wall.
  assert.equal(t.column(5.05, 1.5).status, 'applied');
  // Centred on a 20 cm wall, a 20 cm column; and a 30 cm one, standing out on both sides.
  assert.equal(t.column(5.1, 2.4, 0.2).status, 'applied');
  assert.equal(t.column(5.1, 0.6).status, 'applied');
  assert.deepEqual(t.session.validate(), []);
  assert.deepEqual(validateBuildingPlanSnapshot(t.session.getSnapshot()), []);
});

test('standing out of a wall: centred on it, or flush with its interior face; else refused', () => {
  const t = example();
  // In W2, its room-side face on the wall's interior face (x 5): 10 cm past the exterior face.
  assert.equal(t.column(5.15, 1.5).status, 'applied');
  // Centred where W1's and W2's midlines meet, a 30 cm column stands out of both.
  assert.equal(t.column(5.1, -0.1).status, 'applied');
  // Off the midline, partly in the room: refused.
  assert.equal(example().column(5.12, 1.5).issues[0].code, 'column_outside_room');
  // In the wall but not flush with its interior face: refused, naming the column.
  const result = example().column(5.18, 1.5);
  assert.notEqual(result.status, 'applied');
  assert.deepEqual(codes(result), ['column_outside_room']);
  assert.equal(result.issues[0].message, 'Column C#1 would leave its room.');
  assert.equal(result.issues[0].subject.type, 'columns');
});

test('over another column: refused, naming both', () => {
  const t = example();
  assert.equal(t.column(2, 1.5).status, 'applied');
  const first = t.room().columns[0];
  assert.equal(first.values.column_identifier, 'C#1');
  const result = t.column(2.2, 1.5);
  assert.deepEqual(codes(result), ['column_overlap']);
  assert.equal(result.issues[0].message, 'Column C#2 would overlap column C#1.');
  assert.deepEqual(result.issues[0].columnIds, [first.id]);
  // Touching it is fine.
  assert.equal(t.column(2.3, 1.5).status, 'applied');
});

test('a door: beside its jamb yes, flush across it no', () => {
  const t = example();
  const result = t.column(4, 2.85);
  assert.deepEqual(codes(result), ['column_overlap']);
  assert.equal(result.issues[0].message, 'Column C#1 would overlap Shared door.');
  assert.equal(result.issues[0].openingIds.length, 1);
  assert.equal(t.column(3.45, 2.85).status, 'applied');
});

test('a wall moved in past a column clear of it, or a size typed out of the room: refused', () => {
  // A column flush with the face follows it (4b, `building-plan-attached-follow.test.js`); one
  // clear of it, left past the wall's far face, is refused.
  const t = example();
  assert.equal(t.column(4.9, 1.5, 0.1).status, 'applied');
  const w2 = t.floor().walls.find((wall) => wall.autoLabel === 'W2');
  const face = t.room().faces.find((entry) => entry.wallId === w2.id);
  assert.deepEqual(codes(t.apply({ type: 'resize_face', faceId: face.id, distance: -0.35 })), [
    'column_outside_room',
  ]);
  // Clear of the walls, a resized column keeps its centre: into the wall yes, past it no.
  const s = example();
  assert.equal(s.column(4.5, 1.5).status, 'applied');
  const column = s.room().columns[0];
  const resize = (width) =>
    s.apply({
      type: 'update_element',
      roomId: s.room().id,
      collection: 'columns',
      elementId: column.id,
      element: { position: column.position, width, height: 0.3 },
      values: { column_width: width },
    });
  assert.equal(resize(1.2).status, 'applied');
  assert.deepEqual(codes(resize(1.6)), ['column_outside_room']);
});

test('an entry previewing its unchanged row (an empty batch): no refusal for a column in a wall', () => {
  // An empty batch is a plain data edit (the switch, S1): no placement rule runs.
  const t = example();
  assert.equal(t.column(5.05, 1.5).status, 'applied');
  const result = t.session.preview({ type: 'batch', operations: [], floorId: t.f.floorId });
  assert.deepEqual(result.issues || [], []);
});

// 4a-2 (2026-11-20): a free wall's centreline (since 4a-3; its drawn face before) lies inside its
// room's outline, touching allowed; the derived engine refuses any edit that breaks it, room edits
// included, naming the wall. The walls here are given by their centreline, as the canvas draws
// them; the operations take the face, half the wall's width (20 cm here) to the centreline's left.

const faceOf = (t, centreline, roomId) =>
  newFreeWallFace(centreline, newFreeWallWidth(t.floor(), roomId, t.f.meta.properties));
const freeWall = (t, centreline, roomId = t.room().id) =>
  t.apply({ type: 'create_wall', roomId, vertices: faceOf(t, centreline, roomId), values: {} });
const freeFace = (t, room = t.room()) => room.faces.find((face) => face.freePath);
const centrelineOf = (t) =>
  faceCentreline(t.floor(), t.room(), freeFace(t)).map(({ x, y }) =>
    [x, y].map((value) => Math.round(value * 1e6) / 1e6)
  );

test('a free wall drawn or moved out of its room: refused, naming it', () => {
  const result = freeWall(example(), [
    { x: 3, y: 1 },
    { x: 7, y: 1 },
  ]);
  assert.notEqual(result.status, 'applied');
  assert.deepEqual(codes(result), ['free_wall_outside_room']);
  assert.equal(result.issues[0].message, 'Wall W9 would leave its room.');
  assert.equal(result.issues[0].subject.type, 'room_face');
  // Its end on the right face touches the outline: accepted.
  const t = example();
  assert.equal(
    freeWall(t, [
      { x: 3, y: 1 },
      { x: 5, y: 1 },
    ]).status,
    'applied'
  );
  const face = freeFace(t);
  const move = (centreline) =>
    t.apply({
      type: 'update_wall',
      wallId: face.wallId,
      faceId: face.id,
      vertices: faceOf(t, centreline, t.room().id),
    });
  const moved = move([
    { x: 4, y: 1 },
    { x: 6, y: 1 },
  ]);
  assert.deepEqual(codes(moved), ['free_wall_outside_room']);
  assert.equal(moved.issues[0].subject.id, face.id);
  assert.equal(
    move([
      { x: 2, y: 1.5 },
      { x: 4, y: 1.5 },
    ]).status,
    'applied'
  );
  assert.deepEqual(t.session.validate(), []);
});

test('a face moved in past a free wall clear of it: refused; moved out, or the room moved: fine', () => {
  // A free wall ending on the face follows it (4b, `building-plan-attached-follow.test.js`).
  const t = example();
  freeWall(t, [
    { x: 3, y: 1 },
    { x: 4.8, y: 1 },
  ]);
  const w2 = t.floor().walls.find((wall) => wall.autoLabel === 'W2');
  const face = () => t.room().faces.find((entry) => entry.wallId === w2.id);
  const inwards = t.apply({ type: 'resize_face', faceId: face().id, distance: -0.5 });
  assert.deepEqual(codes(inwards), ['free_wall_outside_room']);
  assert.equal(inwards.issues[0].message, 'Wall W9 would leave its room.');
  // Outwards, the free wall stays where it was: it doesn't touch the face.
  assert.equal(
    t.apply({ type: 'resize_face', faceId: face().id, distance: 0.3 }).status,
    'applied'
  );
  assert.deepEqual(centrelineOf(t), [
    [3, 1],
    [4.8, 1],
  ]);
  // The whole room moved: the free wall goes with it.
  const moved = t.apply({ type: 'move_room', roomId: t.room().id, delta: { x: 0, y: -1 } });
  assert.equal(moved.status, 'applied');
  assert.deepEqual(centrelineOf(t), [
    [3, 0],
    [4.8, 0],
  ]);
});

test('an L-shaped room’s notch and corner, a slanted face within 0.1 mm', () => {
  const t = example();
  const room = (x) => t.floor().rooms.find((entry) => entry.vertices[0].x === x);
  const create = (vertices) => t.apply({ type: 'create_room', vertices, values: {} });
  assert.equal(
    create(
      [
        [12, 0],
        [16, 0],
        [16, 2],
        [14, 2],
        [14, 4],
        [12, 4],
      ].map(([x, y]) => ({ x, y }))
    ).status,
    'applied'
  );
  // Both ends inside, the line across the notch: refused. Its centreline through the notch's
  // corner: its body cuts the corner, refused (4a-3b); beside it, its body clear: accepted.
  const across = freeWall(
    t,
    [
      { x: 13.5, y: 3.5 },
      { x: 15.5, y: 1.5 },
    ],
    room(12).id
  );
  assert.deepEqual(codes(across), ['free_wall_outside_room']);
  const corner = freeWall(
    t,
    [
      { x: 13, y: 3 },
      { x: 15, y: 1 },
    ],
    room(12).id
  );
  assert.deepEqual(codes(corner), ['free_wall_outside_room']);
  assert.equal(
    freeWall(
      t,
      [
        { x: 13, y: 2.85 },
        { x: 15, y: 0.85 },
      ],
      room(12).id
    ).status,
    'applied'
  );
  // A slanted face from (22, 3) to (18, 4): an end on it, 0.05 mm past it, accepted; 2 mm, not.
  assert.equal(
    create(
      [
        [18, 0],
        [22, 0],
        [22, 3],
        [18, 4],
      ].map(([x, y]) => ({ x, y }))
    ).status,
    'applied'
  );
  const onFace = { x: 19.3, y: 3 + (22 - 19.3) / 4 };
  const end = (dy) => [
    { x: 19.3, y: 1 },
    { ...onFace, y: onFace.y + dy },
  ];
  assert.deepEqual(codes(freeWall(t, end(0.002), room(18).id)), ['free_wall_outside_room']);
  assert.equal(freeWall(t, end(0.00005), room(18).id).status, 'applied');
});

test('an entry’s empty batch: no free wall rule, even over a wall that breaks it', () => {
  // An entry previewing its unchanged row sends an empty batch, a plain data edit (S1). A plan
  // whose free wall leaves its room (a stored one, built here as data) gets no refusal from it;
  // any other edit names the wall.
  const t = example();
  assert.equal(
    freeWall(t, [
      { x: 3, y: 1 },
      { x: 4.5, y: 1 },
    ]).status,
    'applied'
  );
  const plan = t.session.getSnapshot();
  const face = plan.floors[0].rooms[0].faces.find((entry) => entry.freePath);
  const wall = plan.floors[0].walls.find((entry) => entry.id === face.wallId);
  for (const point of [...face.freePath, ...wall.segments.flatMap((s) => [s.start, s.end])])
    if (point.x > 4) point.x = 7;
  const stored = createBuildingPlanSession({ snapshot: plan, properties: t.f.meta.properties });
  const empty = stored.preview({ type: 'batch', operations: [], floorId: t.f.floorId });
  assert.deepEqual(empty.issues || [], []);
  const edit = stored.preview({ type: 'set_values', floorId: t.f.floorId, values: { a: 1 } });
  assert.deepEqual(codes(edit), ['free_wall_outside_room']);
});

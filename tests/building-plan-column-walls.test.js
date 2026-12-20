import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession, writeBuildingPlanRecord } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { newFreeWallFace, newFreeWallWidth } from '../src/building-plan/free-wall-lines.js';

// Column placement (roadmap chunk 3, option B, decided 2026-12-20): core saves the wall a column
// stands against, by id and label, and how it stands against it (Flush inside, Centred, Flush
// with the far face, In the wall), read from the contacts 4b keeps (`columnContacts`); a column
// touching two walls saves both, in the wall list's order; one touching none saves nothing.
// Hidden, read-only, written each time the record is written (role `reference`).
//
// The example's bedroom is 0..5 × 0..3 m: W1 above it (y −0.2..0), W2 on its right (x 5..5.2),
// W4 on its left, all 20 cm; the room below (3..8 × 3.2..6.2) shares W3.1 with it (y 3..3.2,
// x 3..5). Columns are 30 cm square unless said.

function example() {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
  });
  const floor = () => session.getSnapshot().floors[0];
  const room = (index = 0) => floor().rooms[index];
  const apply = (operation) => {
    const result = session.apply({ floorId: f.floorId, ...operation });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    return result;
  };
  return { f, session, floor, room, apply };
}
const wallOf = (t, label) => t.floor().walls.find((wall) => wall.autoLabel === label);
const faceOf = (t, label, room = t.room()) =>
  room.faces.find((face) => face.wallId === wallOf(t, label).id);
const column = (t, x, y, { size = 0.3, room = 0 } = {}) =>
  t.apply({
    type: 'create_element',
    roomId: t.room(room).id,
    collection: 'columns',
    element: { position: { x, y }, width: size, height: size },
    values: {},
  }).created.id;
const freeWall = (t, points) =>
  t.apply({
    type: 'create_wall',
    roomId: t.room().id,
    vertices: newFreeWallFace(
      points.map(([x, y]) => ({ x, y })),
      newFreeWallWidth(t.floor(), t.room().id, t.f.meta.properties)
    ),
    values: {},
  });

/** Each column's saved walls, by its id: `[label, placement]` for its wall, then its second. */
function savedWalls(t) {
  const { meta } = t.f;
  const record = writeBuildingPlanRecord({ meta, plan: t.session.getSnapshot() });
  const fields = meta.repeatablesByNodeKey.columns.fieldsByOriginalDataName;
  const key = (name) => {
    assert.ok(fields[name], `columns have ${name}`);
    return fields[name].dataName;
  };
  const result = {};
  (function walk(row) {
    for (const list of Object.values(row?.repeatable || {}))
      for (const child of Array.isArray(list) ? list : []) {
        if (child.values && Object.hasOwn(child.values, key('column_id'))) {
          const value = (name) => child.values[key(name)] ?? null;
          const placement = (name) => value(name)?.choice?.[0]?.value ?? null;
          const ids = [value('column_wall_id'), value('column_second_wall_id')];
          result[value('column_id')] = {
            ids,
            walls: [
              [value('column_wall_label'), placement('column_placement')],
              [value('column_second_wall_label'), placement('column_second_placement')],
            ],
          };
        }
        walk(child);
      }
  })(record);
  return result;
}
const NONE = [null, null];

test('against a wall: flush inside, centred, flush with the far face, in the wall', () => {
  const t = example();
  t.apply({ type: 'set_values', wallId: wallOf(t, 'W2').id, values: { wall_label: 'East' } });
  const flush = column(t, 4.85, 0.4);
  const centred = column(t, 5.1, 0.9);
  const far = column(t, 5.05, 1.4);
  const inWall = column(t, 4.95, 1.9); // 4.8..5.1: into the wall, flush with neither face
  const standingOut = column(t, 5.15, 2.4); // its room-side face on the interior face
  const saved = savedWalls(t);
  assert.deepEqual(saved[flush].walls, [['East', 'flush_inside'], NONE]);
  assert.deepEqual(saved[centred].walls, [['East', 'centred'], NONE]);
  assert.deepEqual(saved[far].walls, [['East', 'flush_far_face'], NONE]);
  assert.deepEqual(saved[inWall].walls, [['East', 'in_wall'], NONE]);
  assert.deepEqual(saved[standingOut].walls, [['East', 'in_wall'], NONE]);
  assert.deepEqual(saved[flush].ids, [wallOf(t, 'W2').id, null]);
});

test('a column touching nothing saves no wall', () => {
  const t = example();
  const free = column(t, 2.5, 1.5);
  const near = column(t, 4.8, 1.5); // 5 cm short of W2's face
  const saved = savedWalls(t);
  assert.deepEqual(saved[free], { ids: [null, null], walls: [NONE, NONE] });
  assert.deepEqual(saved[near], { ids: [null, null], walls: [NONE, NONE] });
});

test('two walls (a corner, or where two midlines meet): both, in the wall list’s order', () => {
  const t = example();
  const corner = column(t, 0.15, 0.15); // flush inside W1 (above) and W4 (left)
  const junction = column(t, 5.1, -0.1); // centred where W1's and W2's midlines meet
  // Flush inside the bottom face where W3.1 (x 3..5) gives way to W3 (x 0..3): the room's faces
  // run W3.1 first, the wall list W3 first.
  const across = column(t, 3, 2.85);
  const saved = savedWalls(t);
  assert.deepEqual(saved[across].walls, [
    ['W3', 'flush_inside'],
    ['W3.1', 'flush_inside'],
  ]);
  assert.deepEqual(saved[corner].walls, [
    ['W1', 'flush_inside'],
    ['W4', 'flush_inside'],
  ]);
  assert.deepEqual(saved[junction].walls, [
    ['W1', 'centred'],
    ['W2', 'centred'],
  ]);
});

test('a free wall: centred on it, beside it, or in it with a side on one of its faces', () => {
  const t = example();
  freeWall(t, [
    [1, 1],
    [4, 1],
  ]); // W9, its body y 0.9..1.1
  const centred = column(t, 1.5, 1);
  const beside = column(t, 2.5, 1.25); // 1.1..1.4
  const inIt = column(t, 3.5, 1.05); // 0.9..1.2: a side on its upper face, standing out below
  const saved = savedWalls(t);
  assert.deepEqual(saved[centred].walls, [['W9', 'centred'], NONE]);
  assert.deepEqual(saved[beside].walls, [['W9', 'flush_inside'], NONE]);
  assert.deepEqual(saved[inIt].walls, [['W9', 'in_wall'], NONE]);
});

test('a shared wall is the same wall from either room; flush inside means on the column’s side', () => {
  const t = example();
  const bedroom = column(t, 3.3, 2.85); // clear of the Shared door (x 3.6..4.5)
  const below = column(t, 3.3, 3.35, { room: 1 });
  const saved = savedWalls(t);
  assert.deepEqual(saved[bedroom].walls, [['W3.1', 'flush_inside'], NONE]);
  assert.deepEqual(saved[below].walls, [['W3.1', 'flush_inside'], NONE]);
  assert.equal(saved[bedroom].ids[0], wallOf(t, 'W3.1').id);
  assert.equal(saved[below].ids[0], wallOf(t, 'W3.1').id);
});

test('what core keeps, the record says: W2 made thicker, a centred column stays centred', () => {
  const t = example();
  const centred = column(t, 5.1, 1.5);
  const far = column(t, 5.05, 0.6);
  t.apply({
    type: 'set_property',
    faceId: faceOf(t, 'W2').id,
    property: 'wall_thickness',
    value: 0.4,
  });
  const saved = savedWalls(t);
  assert.deepEqual(saved[centred].walls, [['W2', 'centred'], NONE]);
  assert.deepEqual(saved[far].walls, [['W2', 'flush_far_face'], NONE]);
  // Moved away from the wall, it has none any more.
  t.apply({
    type: 'update_element',
    roomId: t.room().id,
    collection: 'columns',
    elementId: centred,
    element: { position: { x: 2.5, y: 1.5 }, width: 0.3, height: 0.3 },
  });
  assert.deepEqual(savedWalls(t)[centred].walls, [NONE, NONE]);
});

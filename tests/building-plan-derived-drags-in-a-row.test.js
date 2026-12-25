import test from 'node:test';
import assert from 'node:assert/strict';
import { faceOf, lengthOf, plan } from './helpers/example-rounds.js';
import { settleBuildingPlanQuestions } from '../src/index.js';
import { managedCanvas } from './helpers/managed-canvas.js';

// In an open entry, drags of the same wall or corner in a row are one drag from the plan before the
// first of them (chunk 6; agreed 2026-12-22): out and back is that plan again, whatever the first
// drag left. Anything else in between ends the row.
// The example: the Bedroom (0..5 × 0..3) over Room 2 (3..8 × 3.2..6.2), W3.1 their shared wall (x
// 3..5), W5 Room 2's top wall right of it. c0, c1: Room 2's top-left, top-right corner at y 2.6.

const r = (value) => (+value.toFixed(4) || 0).toString();
/** What a person sees of each room: its outline, and its walls by name with length and width. */
const shown = (floor) =>
  floor.rooms.map((room, index) => ({
    outline: room.vertices.map((v) => `${r(v.x)},${r(v.y)}`),
    walls: room.faces
      .map((face) => {
        const wall = floor.walls.find((entry) => entry.id === face.wallId);
        const length = lengthOf(floor, index, wall.autoLabel);
        return `${wall.autoLabel} ${r(length)} × ${r(wall.properties.wall_thickness)} ${wall.values?.material ?? ''}`;
      })
      .sort(),
  }));
const W5 = { W5: 'stone' };
/** The plan in an open entry, with a corner drag beside `drag` (a wall's). */
function opened(name, answers = false) {
  const p = plan(name, 'widen', true, answers);
  const { rooms } = p.floor();
  const corner = (room, x, y) =>
    rooms[room].vertices.find((v) => Math.hypot(v.x - x, v.y - y) < 1e-3 && !v.physicalBoundaryId);
  const move = (room, vertex, x, y) =>
    p.session.apply(
      {
        floorId: p.floorId,
        type: 'move_corner',
        roomId: rooms[room].id,
        vertexId: vertex.id,
        point: { x, y },
      },
      { scopeId: 'entry' }
    );
  return { ...p, corner, move };
}
const applied = (result, told) =>
  assert.equal(result.status, 'applied', `${told}: ${JSON.stringify(result.issues)}`);

test('Room 2’s top-right corner down and back up is as it was, however little it moved', () => {
  for (const by of [0.02, 0.1, 0.15, 0.2, 0.5]) {
    const p = opened('square');
    const start = p.session.getSnapshot();
    const corner = p.corner(1, 8, 3.2);
    applied(p.move(1, corner, 8, 3.2 + by), `down ${by}`);
    applied(p.move(1, corner, 8, 3.2), `up ${by}`);
    assert.deepEqual(p.session.getSnapshot(), start, `by ${by}`);
  }
});

test('the slanted shared wall out and back leaves nothing: no spike, no short wall, no refusal', () => {
  for (const [name, room, by, answers] of [
    ['c1', 0, -1.7, false],
    ['c1', 0, -2.3, W5],
    ['c1', 0, -0.3, W5],
    ['c1', 1, -0.9, W5],
    ['c0', 1, -0.7, W5],
    ['c0', 1, -0.7, true],
  ]) {
    const told = `${name}, room ${room}, ${by}`;
    const p = opened(name, answers);
    const start = p.session.getSnapshot();
    const face = faceOf(p.floor(), room, 'W3.1');
    p.applied(face, by);
    // Room 2's row can get another id as the rooms part: the wall that moved is grabbed.
    const { faces } = p.floor().rooms[room];
    const grabbed = faces.some((entry) => entry.id === face)
      ? face
      : faceOf(p.floor(), room, 'W3.2');
    p.applied(grabbed, -by);
    assert.deepEqual(p.session.getSnapshot(), start, told);
  }
});

test('every wall dragged twice, or three times, ends as in one drag', () => {
  for (const [name, answers] of [
    ['square', false],
    ['c0', W5],
    ['c1', W5],
  ]) {
    const start = plan(name, 'widen', true, answers).floor();
    for (const [room, { faces }] of start.rooms.entries())
      for (const { id, wallId } of faces)
        for (const [distances, sum] of [
          [[-0.5, 0.5], 0],
          [[0.3, -0.1], 0.2],
          [[0.2, -0.4, -0.1], -0.3],
        ]) {
          const label = start.walls.find((wall) => wall.id === wallId).autoLabel;
          const told = `${name}, room ${room}, ${label}: ${distances.join(', ')}`;
          const once = plan(name, 'widen', true, answers);
          if (sum && once.drag(id, sum).status !== 'applied') continue;
          const p = plan(name, 'widen', true, answers);
          // A first drag that is refused, or a row the drag gave another id: other tests' cases.
          const go = (distance) =>
            p.floor().rooms[room].faces.some((entry) => entry.id === id) &&
            p.drag(id, distance).status === 'applied';
          if (!go(distances[0])) continue;
          if (!p.floor().rooms[room].faces.some((entry) => entry.id === id)) continue;
          for (const distance of distances.slice(1)) p.applied(id, distance);
          assert.deepEqual(shown(p.floor()), shown(once.floor()), told);
        }
  }
});

test('every corner dragged twice ends as in one drag', () => {
  for (const [name, answers] of [
    ['square', false],
    ['c0', W5],
    ['c1', W5],
  ]) {
    const { rooms } = plan(name, 'widen', true, answers).floor();
    for (const [room, { vertices }] of rooms.entries())
      for (const v of vertices.filter((entry) => !entry.physicalBoundaryId))
        for (const [ux, uy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          for (const [first, then] of [
            [0.1, 0],
            [0.3, 0.2],
          ]) {
            const told = `${name}, room ${room}, ${r(v.x)},${r(v.y)} by ${ux * first},${uy * first}`;
            const once = opened(name, answers);
            const to = (p, by) => p.move(room, v, v.x + ux * by, v.y + uy * by);
            if (then && to(once, then).status !== 'applied') continue;
            const p = opened(name, answers);
            if (to(p, first).status !== 'applied') continue;
            applied(to(p, then), told);
            assert.deepEqual(shown(p.floor()), shown(once.floor()), told);
          }
  }
});

/**
 * The way back ran from where the first drag left the wall: c0 with an answer on W5, W3.1 down 0.7 by
 * Room 2 (the rooms part) and up 0.7. What had moved beyond the Bedroom's side is a wall of its own.
 */
const fromThere = (p) => p.floor().walls.some((wall) => wall.autoLabel === 'W3.2');
test('anything else in between ends the row: the drags run from there', () => {
  const between = {
    'another wall dragged': (p) => p.drag(faceOf(p.floor(), 1, 'W7'), 0.2),
    'an answer': (p) =>
      p.session.apply(
        {
          floorId: p.floorId,
          type: 'set_property',
          faceId: faceOf(p.floor(), 1, 'W7'),
          property: 'wall_thickness',
          value: 0.25,
        },
        { scopeId: 'entry' }
      ),
    'a Save': (p) => {
      p.session.acceptScope('entry');
      p.session.beginScope({ id: 'entry' });
      return { status: 'applied' };
    },
    'Undo and the drag again': (p, face) => {
      p.session.undo({ scopeId: 'entry' });
      return p.session.redo({ scopeId: 'entry' }).status === 'redone'
        ? { status: 'applied' }
        : { status: 'conflict', issues: [face] };
    },
  };
  for (const [told, act] of Object.entries(between)) {
    const p = opened('c0', W5);
    const face = faceOf(p.floor(), 1, 'W3.1');
    p.applied(face, -0.7);
    applied(act(p, face), told);
    p.applied(face, 0.7);
    assert.ok(fromThere(p), told);
  }
  const p = opened('c0', W5);
  const face = faceOf(p.floor(), 1, 'W3.1');
  p.applied(face, -0.7);
  p.applied(face, 0.7);
  assert.ok(!fromThere(p), 'nothing in between');
});

test('a wall the drag joined to another, or divided, moves as it stands', () => {
  // The Bedroom's W3 dragged in line with the wall beside it, one wall of 5 m: it moves whole.
  const joined = opened('square');
  joined.applied(faceOf(joined.floor(), 0, 'W3.1'), -0.9);
  joined.session.acceptScope('entry');
  joined.session.beginScope({ id: 'entry' });
  const w3 = faceOf(joined.floor(), 0, 'W3');
  joined.applied(w3, -0.9);
  assert.equal(r(lengthOf(joined.floor(), 0, 'W3')), '5');
  joined.applied(w3, -0.2);
  assert.equal(r(lengthOf(joined.floor(), 0, 'W3')), '5');
  // Its right side W2 dragged against a third room, which divides it: W2 is the last 1 m of it.
  const p = opened('square');
  const rectangle = { x: 6, y: 0.5, width: 2, height: 1.5 };
  const room = { type: 'create_room', floorId: p.floorId, attach: false, rectangle };
  applied(p.session.apply(room, { scopeId: 'entry' }), 'the third room');
  const w2 = faceOf(p.floor(), 0, 'W2');
  p.applied(w2, 0.8);
  assert.equal(r(lengthOf(p.floor(), 0, 'W2')), '1');
  p.applied(w2, -0.8);
  assert.equal(r(lengthOf(p.floor(), 0, 'W2')), '1');
  assert.equal(r(lengthOf(p.floor(), 0, 'W12')), '1.5');
});

test('a typed length ends the row too', () => {
  // The slanted W3.1 pulled down 0.7 by Room 2, its right side W6 typed longer, then W3.1 back.
  const p = opened('c0', W5);
  const face = faceOf(p.floor(), 1, 'W3.1');
  p.applied(face, -0.7);
  const room = p.floor().rooms[1];
  const end = (x, y) => ({ kind: 'corner', vertexId: p.corner(1, x, y).id });
  const typed = p.session.apply(
    {
      type: 'set_length',
      floorId: p.floorId,
      roomId: room.id,
      from: end(8, 3.2),
      to: end(8, 6.2),
      keep: 'from',
      length: 3.2,
    },
    { scopeId: 'entry' }
  );
  applied(typed, 'typed');
  p.applied(face, 0.7);
  assert.equal(r(lengthOf(p.floor(), 1, 'W6')), '3.2');
  assert.ok(fromThere(p));
});

test('a drag refused as one goes on from where the wall is', () => {
  // c0, the Bedroom's bottom-right corner (beside W8) up 0.8: refused in one drag, not from 0.4.
  const once = opened('c0');
  const corner = once.corner(0, 2.8, 3);
  assert.equal(once.move(0, corner, 2.8, 2.2).status, 'conflict');
  const p = opened('c0');
  applied(p.move(0, corner, 2.8, 2.6), 'up 0.4');
  applied(p.move(0, corner, 2.8, 2.2), 'up 0.4 more');
  applied(p.move(0, corner, 2.8, 3), 'back');
  assert.deepEqual(shown(p.floor()), shown(opened('c0').floor()));
});

test('each drag of a row is a step of its own for Undo', () => {
  const p = opened('c0', W5);
  const start = p.session.getSnapshot();
  const face = faceOf(p.floor(), 1, 'W3.1');
  p.applied(face, -0.7);
  const parted = p.session.getSnapshot();
  p.applied(face, 0.5);
  p.session.undo({ scopeId: 'entry' });
  assert.deepEqual(p.session.getSnapshot(), parted);
  p.session.undo({ scopeId: 'entry' });
  assert.deepEqual(p.session.getSnapshot(), start);
});

test('outside an entry, each drag runs from where the wall is', () => {
  const p = plan('c0', 'widen', false, W5);
  const face = faceOf(p.floor(), 1, 'W3.1');
  p.applied(face, -0.7);
  p.applied(face, 0.7);
  assert.ok(fromThere(p));
});

/** Room 2's W3.1 dragged on the example with an answer on W5 that isn't copied without asking. */
function asking(session, floorId, floor) {
  const faceId = faceOf(floor(), 1, 'W3.1');
  return (distance) =>
    session.apply({ type: 'resize_face', floorId, faceId, distance }, { scopeId: 'entry' });
}

test('a drag that asked something ends the row: the next one doesn’t ask it again', () => {
  const p = plan('square', 'widen', true, false);
  const property = 'measured_thickness';
  const faceId = faceOf(p.floor(), 1, 'W5');
  const set = { type: 'set_property', floorId: p.floorId, faceId, property, value: 0.21 };
  applied(p.session.apply(set, { scopeId: 'entry' }), 'the answer');
  const drag = asking(p.session, p.floorId, p.floor);
  const asked = drag(-0.9);
  assert.equal(asked.status, 'pending');
  const { requestId } = asked.uiOperations[0].params;
  const done = p.session.resolveUIRequest(requestId, { value: 'apply' });
  applied(done, 'answered');
  assert.equal(done.asked, true);
  const back = drag(0.2);
  applied(back, 'back 0.2');
  assert.equal(back.asked, undefined);
});

test('pinning a wall, or another way of dragging, in between ends the row', () => {
  for (const way of ['pinned', 'whole']) {
    const p = opened('c0', W5);
    const faceId = faceOf(p.floor(), 1, 'W3.1');
    const extra =
      way === 'whole'
        ? { sharedWallDrag: 'move_wall' }
        : { pinnedFaceIds: [faceOf(p.floor(), 1, 'W7')] };
    p.applied(faceId, -0.7);
    const back = { type: 'resize_face', floorId: p.floorId, faceId, distance: 0.7, ...extra };
    applied(p.session.apply(back, { scopeId: 'entry' }), way);
    assert.ok(fromThere(p), way);
  }
  const p = opened('c0', W5);
  const faceId = faceOf(p.floor(), 1, 'W3.1');
  p.applied(faceId, -0.7);
  p.session.setEditingPolicy({ inheritedChangePolicy: 'apply', sharedWallDrag: 'move_wall' });
  p.applied(faceId, 0.7);
  assert.ok(fromThere(p), 'the preference changed');
});

test('the canvas previews what the entry commits', async () => {
  const { f, open, plan: read, controller } = managedCanvas();
  open();
  const canvas = controller();
  const room2 = read().floors[0].rooms[1];
  const corner = room2.vertices.find((v) => v.x === 8 && v.y === 3.2);
  const start = shown(read().floors[0]);
  const at = (y) => ({ x: 8 * canvas.gridSize, y: y * canvas.gridSize });
  canvas.setActiveFloor(0);
  await canvas.updateCorner(room2.id, corner.id, at(3.3));
  assert.notDeepEqual(shown(read().floors[0]), start);
  const operation = {
    type: 'move_corner',
    floorId: f.floorId,
    roomId: room2.id,
    vertexId: corner.id,
    point: { x: 8, y: 3.2 },
  };
  const preview = canvas.session.preview(operation, { scopeId: canvas.previewScopeId() });
  assert.equal(preview.status, 'ready', JSON.stringify(preview.issues));
  assert.deepEqual(shown(preview.snapshot.floors[0]), start);
  await canvas.updateCorner(room2.id, corner.id, at(3.2));
  assert.deepEqual(shown(read().floors[0]), start);
});

test('the canvas ends the row where the entry did, when a drag asked something', async () => {
  const { f, editor, open, plan: read, controller } = managedCanvas();
  open();
  const scopeId = 'room-entry';
  const walls = () => read().floors[0];
  const property = 'measured_thickness';
  const set = { type: 'set_property', floorId: f.floorId, faceId: faceOf(walls(), 1, 'W5') };
  applied(editor.apply({ ...set, property, value: 0.21 }, { scopeId }), 'the answer');
  const canvas = controller({
    writeRecord: (_record, { operation }) =>
      settleBuildingPlanQuestions(editor, editor.apply(operation, { scopeId }), () => ({
        value: 'apply',
      })),
  });
  canvas.setActiveFloor(0);
  const faceId = faceOf(walls(), 1, 'W3.1');
  const drag = (distance) => ({ type: 'resize_face', floorId: f.floorId, faceId, distance });
  await canvas.apply(drag(-0.9));
  const preview = canvas.session.preview(drag(0.2), { scopeId: canvas.previewScopeId() });
  assert.equal(preview.status, 'ready', JSON.stringify(preview.issues));
  await canvas.apply(drag(0.2));
  assert.deepEqual(shown(walls()), shown(preview.snapshot.floors[0]));
});

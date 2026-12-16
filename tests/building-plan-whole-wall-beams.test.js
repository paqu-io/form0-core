import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { derivedSession } from './helpers/derived-session.js';

// G36 (aligned 2026-12-16): a beam over the whole wall stays over the whole wall as the wall gets
// shorter (WB8), however much shorter, and stays on its own wall. It was held as a point at its
// middle during an edit: a wall shortened past half from one end cut the point and the edit was
// refused, "Lintel band would be too short."; a row the edit lengthened and stopped carried it to
// the new stretch. Now it is carried at its full length, trimmed to what is left of its row, and
// rebuilt over the row holding it. The example: the Bedroom 0..5 by 0..3 (W1 above it, W2 at its
// right), the bottom-right Bedroom 3..8 by 3.2..6.2 (W5 above it, x 5 to 8; W6 at its right;
// W3.1 shared, x 3 to 5).

const yes = { choice: [{ value: 'yes', label: 'Yes' }], other: [] };

function example({ band = false } = {}) {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `c-${++serial}`,
  });
  const floor = () => session.getSnapshot().floors[0];
  const apply = (operation) => session.apply({ floorId: f.floorId, ...operation });
  const wall = (label) => floor().walls.find((entry) => entry.autoLabel === label);
  const byId = (id) => floor().walls.find((entry) => entry.id === id);
  const face = (roomIndex, label) =>
    floor().rooms[roomIndex].faces.find((entry) => entry.wallId === wall(label).id);
  const beam = (label, offset, length) =>
    apply({
      type: 'create_opening',
      kind: 'beam',
      wallId: wall(label).id,
      offset,
      length,
      width: 0.2,
      depth: 0.3,
      underside: 2.7,
      values: {},
    });
  if (band)
    applied(
      apply({
        type: 'set_provider',
        nodeKey: 'floors',
        fieldName: 'floor_lintel_band',
        property: 'wall_lintel_band',
        value: yes,
      })
    );
  return { f, session, floor, apply, wall, byId, face, beam };
}
const round = (value) => Math.round(value * 1000) / 1000 + 0;
const applied = (result) => assert.equal(result.status, 'applied', JSON.stringify(result.issues));
const lengthOf = (wall) => {
  const { start, end } = wall.segments[0];
  return round(Math.hypot(end.x - start.x, end.y - start.y));
};
/** Each beam of the wall as [id, offset, end]. */
const beams = (wall) =>
  wall.beams.map((entry) => [entry.id, round(entry.offset), round(entry.offset + entry.length)]);
const lintel = (wall) =>
  wall.beams.find((entry) => entry.values.wall_beam_band?.choice?.[0]?.value === 'lintel');

test('a beam over the whole wall, its wall shortened past half: whole, the same beam', () => {
  const t = example();
  applied(t.beam('W1', 0, 5));
  const [id] = t.wall('W1').beams.map((entry) => entry.id);
  // W4 dragged 3 m in (W2 would take the Bedroom off W3.1 and its Shared door): W1 runs 2 m.
  applied(t.apply({ type: 'resize_face', faceId: t.face(0, 'W4').id, distance: -3 }));
  assert.equal(lengthOf(t.wall('W1')), 2);
  assert.deepEqual(beams(t.wall('W1')), [[id, 0, 2]]);
});

test('a beam at one end, its wall now shorter than it: still refused, named (WB8)', () => {
  const t = example();
  applied(t.beam('W1', 0, 2));
  const result = t.apply({ type: 'resize_face', faceId: t.face(0, 'W2').id, distance: -3.5 });
  assert.equal(result.status, 'conflict');
  assert.equal(result.issues[0].message, 'Beam B#1 would be too short.');
});

test('the same through a corner drag: the corner at x 5 dragged to x 1.5', () => {
  const t = example();
  applied(t.beam('W1', 0, 5));
  const [id] = t.wall('W1').beams.map((entry) => entry.id);
  const room = t.floor().rooms[0];
  const corner = room.vertices.find((vertex) => vertex.x === 5 && vertex.y === 0);
  applied(
    t.apply({ type: 'move_corner', roomId: room.id, vertexId: corner.id, point: { x: 1.5, y: 0 } })
  );
  assert.equal(lengthOf(t.wall('W1')), 1.5);
  assert.deepEqual(beams(t.wall('W1')), [[id, 0, 1.5]]);
});

test('the same through a room resize: the wall shortened to 1.2 m of 3', () => {
  const t = example();
  applied(t.beam('W6', 0, 3));
  const [id] = t.wall('W6').beams.map((entry) => entry.id);
  applied(
    t.apply({
      type: 'resize_room',
      roomId: t.floor().rooms[1].id,
      rectangle: { x: 3, y: 3.2, width: 5, height: 1.2 },
    })
  );
  assert.equal(lengthOf(t.wall('W6')), 1.2);
  assert.deepEqual(beams(t.wall('W6')), [[id, 0, 1.2]]);
});

test('the same through a lone room scaled: its 5 m walls to 2 m', () => {
  const f = derivedSession();
  const top = () =>
    f.floor().walls.find((wall) => {
      const { start, end } = wall.segments[0];
      return Math.abs(start.y - end.y) < 1e-9 && start.y < 0;
    });
  f.apply({
    type: 'create_opening',
    kind: 'beam',
    wallId: top().id,
    offset: 0,
    length: 5,
    width: 0.2,
    depth: 0.3,
    underside: 2.7,
    values: {},
  });
  const [id] = top().beams.map((entry) => entry.id);
  f.apply({ type: 'resize_room', roomId: f.roomA, rectangle: { x: 0, y: 0, width: 2, height: 3 } });
  assert.equal(lengthOf(top()), 2);
  assert.deepEqual(beams(top()), [[id, 0, 2]]);
});

test("the floor's lintel band, its wall shortened past half: the hand test's drag", () => {
  const t = example({ band: true });
  const w5 = t.wall('W5');
  const { id } = lintel(w5);
  // W6 dragged 1.6 and then 2 m left in all: W5, 3 m, runs 1.4 and 1 m.
  applied(t.apply({ type: 'resize_face', faceId: t.face(1, 'W6').id, distance: -1.6 }));
  assert.equal(lengthOf(t.byId(w5.id)), 1.4);
  assert.deepEqual(beams(t.byId(w5.id)), [[id, 0, 1.4]]);
  applied(t.apply({ type: 'resize_face', faceId: t.face(1, 'W6').id, distance: -0.4 }));
  assert.deepEqual(beams(t.byId(w5.id)), [[id, 0, 1]]);
});

test('a row the edit lengthened and stopped: the band stays on its own wall', () => {
  const t = example({ band: true });
  // W5 answers apart from W3.1, so the Bedroom's top row, lengthened, stops where W5 was
  // (option b): W3.1 stays x 3 to 5 and the Bedroom's new stretch past x 8 is a new wall.
  applied(
    t.apply({
      type: 'set_property',
      faceId: t.face(1, 'W5').id,
      property: 'finish',
      value: 'Wallpaper',
    })
  );
  const w31 = t.wall('W3.1');
  const { id } = lintel(w31);
  let result = t.apply({ type: 'resize_face', faceId: t.face(0, 'W2').id, distance: 5 });
  if (result.status === 'pending')
    result = t.session.resolveUIRequest(result.uiOperations[0].params.requestId, {
      value: result.uiOperations[0].params.buttons[0].id,
    });
  applied(result);
  assert.equal(lengthOf(t.byId(w31.id)), 2);
  assert.deepEqual(beams(t.byId(w31.id)), [[id, 0, 2]]);
  // Every wall's band row over its whole segment.
  for (const wall of t.floor().walls)
    assert.deepEqual(
      beams(wall).map(([, from, to]) => [from, to]),
      [[0, lengthOf(wall)]],
      wall.autoLabel
    );
});

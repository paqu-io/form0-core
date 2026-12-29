import assert from 'node:assert/strict';
import test from 'node:test';

import { createBuildingPlanSession } from '../src/index.js';
import { extractBuildingPlanPrimary } from '../src/building-plan/derive/extract.js';
import { resizeFace } from '../src/building-plan/derive/face-commands.js';
import { startPieces } from '../src/building-plan/derive/kept-start.js';
import { stopLengthenedRows } from '../src/building-plan/derive/lengthened-rows.js';
import { deriveBuildingPlanPieces } from '../src/building-plan/derive/pieces.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { derivedSession, plastered, room } from './helpers/derived-session.js';

// Faster drags (2026-12-28): the walls worked out from a drag's start are kept for its next steps,
// and those worked out after an edit are written as they are. Both must be what deriving again gives.

/** A plan as text, each new row's ID as its place in the order they come. */
function said(plan, known) {
  const made = new Map();
  return JSON.stringify(plan, (_key, value) => {
    if (typeof value !== 'string' || !value.startsWith('made-') || known.includes(value))
      return value;
    if (!made.has(value)) made.set(value, `new ${made.size}`);
    return made.get(value);
  });
}

/** The example with wall beams on W1: over the whole of it, or touching its left end alone. */
function beamed(offset, length) {
  const { snapshot, meta, floorId } = createBuildingPlanExample();
  let serial = 0;
  const open = (plan) =>
    createBuildingPlanSession({
      snapshot: plan,
      properties: meta.properties,
      createId: () => `made-${++serial}`,
    });
  const session = open(snapshot);
  const wall = session.getSnapshot().floors[0].walls.find((entry) => entry.autoLabel === 'W1');
  const beam = { offset, length, width: 0.2, depth: 0.3, underside: 2.7, values: {} };
  const made = { type: 'create_opening', kind: 'beam', wallId: wall.id, floorId, ...beam };
  assert.equal(session.apply(made).status, 'applied');
  return { open, plan: session.getSnapshot(), floorId };
}

for (const [what, offset, length] of [
  ['over its whole wall', 0, 5],
  ['touching one end of its wall', 0, 1],
])
  test(`every step of a drag is what it is alone, with a beam ${what}`, () => {
    const { open, plan, floorId } = beamed(offset, length);
    const known = JSON.stringify(plan).match(/made-\d+/g);
    const [floor] = plan.floors;
    const [bedroom] = floor.rooms;
    const { id: wallId } = floor.walls.find((wall) => wall.autoLabel === 'W4');
    const faceId = bedroom.faces.find((face) => face.wallId === wallId).id;
    const corner = bedroom.vertices.find(({ x, y }) => x === 0 && y === 0);
    const wall = (distance) => ({ type: 'resize_face', floorId, faceId, distance });
    const turn = (x, y) => ({
      type: 'move_corner',
      floorId,
      roomId: bedroom.id,
      vertexId: corner.id,
      point: { x, y },
    });
    const steps = [wall(0.3), turn(-0.2, 0.3), wall(-0.4), wall(0.7), turn(0.4, -0.2), wall(0.3)];
    const dragged = open(plan);
    for (const step of steps) {
      const [one, alone] = [dragged, open(plan)].map((session) => session.preview(step));
      assert.equal(one.status, 'ready', JSON.stringify(one.issues));
      assert.equal(said(one.snapshot, known), said(alone.snapshot, known), JSON.stringify(step));
    }
  });

test("a start's walls are worked out once, and are the floor's", () => {
  const { floor, meta } = derivedSession();
  const start = extractBuildingPlanPrimary(floor());
  const kept = startPieces(start, meta.properties);
  assert.equal(startPieces(start, meta.properties), kept);
  const anew = extractBuildingPlanPrimary(floor());
  assert.deepEqual(kept, deriveBuildingPlanPieces(anew, meta.properties));
  assert.notEqual(startPieces(anew, meta.properties), kept);
});

/** Room A widened 1 m under room B, whose wall there answers as A's or not. */
function widened(unlike) {
  const f = derivedSession();
  const rectangle = { x: 3, y: 3.2, width: 5, height: 3 };
  const b = f.apply({ type: 'create_room', rectangle }).created.id;
  const wallAt = (test) =>
    f.floor().walls.find(({ segments: [{ start, end }] }) => test(start) && test(end));
  const rowOf = (roomId, wall) => room(f.floor(), roomId).faces.find((e) => e.wallId === wall.id);
  const under = f.floor().walls.find(({ sides }) => sides.every(({ roomId }) => roomId));
  if (unlike)
    f.apply({
      type: 'set_property',
      faceId: rowOf(b, under).id,
      property: 'wall_plaster',
      value: plastered,
    });
  const right = rowOf(
    f.roomA,
    wallAt(({ x, y }) => Math.abs(x - 5.1) < 1e-6 && y < 3.3)
  );
  const [before, primary] = [1, 2].map(() => extractBuildingPlanPrimary(f.floor()));
  let serial = 0;
  const createId = () => `made-${++serial}`;
  const { properties: specifications } = f.meta;
  const options = { createId, specifications, editingPolicy: {}, entryFloors: [] };
  resizeFace(primary, { type: 'resize_face', faceId: right.id, distance: 1 }, options);
  const now = stopLengthenedRows(before, primary, specifications, createId);
  return { now, anew: () => deriveBuildingPlanPieces(primary, specifications) };
}

test('a row that follows its longer edge leaves the walls it was judged by, ready to be written', () => {
  const { now, anew } = widened(false);
  assert.ok(now);
  assert.deepEqual(now, anew());
});

test('a row that stops leaves none: the walls are others by then', () => {
  assert.equal(widened(true).now, null);
});

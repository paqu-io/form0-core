import assert from 'node:assert/strict';
import test from 'node:test';

import { createBuildingPlanSession } from '../src/index.js';
import { nextStepLeftovers } from '../src/building-plan/derive/kept-leftovers.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Faster drags on an edited floor (2026-12-29): what a drag's step worked out about the floor's
// leftovers is used by the next one, as long as all it is made of is the same.

const square = (x, y, size) => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
];

/** A drag's kept answers, and how many of them had to be worked out. */
function asked() {
  const start = {};
  let times = 0;
  const workOut = () => [`answer ${++times}`];
  return {
    step: () => nextStepLeftovers(start),
    material: (leftovers, polygon, ...rooms) =>
      leftovers.material(
        polygon,
        rooms.map((room) => leftovers.shapeOf(room)),
        workOut
      ),
    workOut,
    times: () => times,
  };
}

test("a wall's material is worked out again only when it or a room beside it changed", () => {
  const { step, material, times } = asked();
  const room = (size) => ({ id: 'a', vertices: square(0, 0, size) });
  const first = material(step(), square(0, 0, 1), room(3));
  assert.equal(material(step(), square(0, 0, 1), room(3)), first);
  assert.equal(times(), 1);
  const next = step();
  assert.notEqual(material(next, square(0, 0, 1), room(3 + 1e-9)), first);
  assert.notEqual(material(next, square(0, 0, 1 + 1e-9), room(3)), first);
  assert.notEqual(material(next, square(0, 0, 1), room(3), { ...room(3), id: 'b' }), first);
  assert.equal(times(), 4);
});

test('a room moved in place is another shape', () => {
  const { step, material, times } = asked();
  const room = { id: 'a', vertices: square(0, 0, 3) };
  const leftovers = step();
  material(leftovers, square(0, 0, 1), room);
  room.vertices[2].x += 0.1;
  material(leftovers, square(0, 0, 1), room);
  assert.equal(times(), 2);
});

test('whether a leftover is covered is worked out again when the material beside it changed', () => {
  const { step, workOut, times } = asked();
  const [band, beside, other] = [square(0, 0, 1), square(0, 0, 2), square(1, 0, 2)];
  const first = step().isCovered(band, [beside, other], workOut);
  const next = step();
  assert.equal(next.isCovered(square(0, 0, 1), [beside, other], workOut), first);
  assert.equal(times(), 1);
  for (const material of [[beside], [other, beside], [beside, square(1, 0, 2)]])
    assert.notEqual(next.isCovered(band, material, workOut), first);
  assert.equal(times(), 4);
});

test('what a step did not use is forgotten, and a start has its own', () => {
  const { step, material, times } = asked();
  const room = { id: 'a', vertices: square(0, 0, 3) };
  material(step(), square(0, 0, 1), room);
  step();
  material(step(), square(0, 0, 1), room);
  assert.equal(times(), 2);
  material(nextStepLeftovers({}), square(0, 0, 1), room);
  assert.equal(times(), 3);
});

/** The example after corners and walls let go, which leave stretches at its corners. */
function edited() {
  const { snapshot, meta, floorId } = createBuildingPlanExample();
  let serial = 0;
  const open = (plan) =>
    createBuildingPlanSession({
      snapshot: plan,
      properties: meta.properties,
      createId: () => `made-${++serial}`,
    });
  const session = open(snapshot);
  const rooms = () => session.getSnapshot().floors[0].rooms;
  const faces = rooms().flatMap((room, roomAt) => room.faces.map((_, faceAt) => [roomAt, faceAt]));
  const wall = ([roomAt, faceAt], distance) => ({
    type: 'resize_face',
    floorId,
    faceId: rooms()[roomAt].faces[faceAt]?.id,
    distance,
  });
  const corner = (roomAt, cornerAt, by) => {
    const { id: roomId, vertices } = rooms()[roomAt];
    const { id: vertexId, x, y } = vertices[cornerAt];
    return { type: 'move_corner', floorId, roomId, vertexId, point: { x: x + by.x, y: y + by.y } };
  };
  let done = 0;
  const letGo = (operation) => {
    if (session.preview(operation).status === 'ready')
      done += session.apply(operation).status === 'applied';
  };
  for (const cornerAt of [0, 1, 2]) letGo(corner(0, cornerAt, { x: 0.15, y: -0.1 }));
  for (const face of faces) letGo(wall(face, 0.25));
  assert.ok(done >= 5, `${done} edits went`);
  return { open, plan: session.getSnapshot(), faces, wall, corner };
}

/** A plan as text, each new row's ID as its place in the order they come. */
function said(plan, known) {
  const made = new Map();
  return JSON.stringify(plan, (_key, value) => {
    if (typeof value !== 'string' || !value.startsWith('made-') || known.has(value)) return value;
    if (!made.has(value)) made.set(value, `new ${made.size}`);
    return made.get(value);
  });
}

test('on an edited floor, every step of a drag is what it is alone', () => {
  const { open, plan, faces, wall, corner } = edited();
  const known = new Set(JSON.stringify(plan).match(/made-\d+/g));
  const drags = [
    ...faces.map((face) => [0.1, 0.2, 0.21, 0.2, -0.3].map((distance) => wall(face, distance))),
    ...[0, 1, 2, 3].map((cornerAt) =>
      [0.1, 0.2, 0.2, -0.2].map((by) => corner(0, cornerAt, { x: by, y: by / 2 }))
    ),
  ];
  let ready = 0;
  for (const steps of drags) {
    const dragged = open(plan);
    for (const step of steps) {
      const [one, alone] = [dragged, open(plan)].map((session) => session.preview(step));
      assert.equal(one.status, alone.status, JSON.stringify(step));
      assert.deepEqual(one.issues, alone.issues);
      if (one.status !== 'ready') continue;
      ready++;
      assert.equal(said(one.snapshot, known), said(alone.snapshot, known), JSON.stringify(step));
    }
  }
  assert.ok(ready > drags.length, `${ready} steps went`);
});

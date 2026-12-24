import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../../src/index.js';
import { createBuildingPlanExample } from '../../examples/building-plan/create-example.js';

// Walls of the example dragged out and back: the plans, and what a round must bring back.

const f = createBuildingPlanExample();
const ANSWERS = { W3: 'W3 brick', 'W3.1': 'W3.1 concrete' };
const SLANTS = { c0: [3, 2.6], c1: [8, 2.6], c2: [8, 3.8] };

/**
 * The example, optionally slanted: Room 2's north-west (c0) or north-east (c1) corner to y 2.6, or
 * its north-east corner to y 3.8 (c2, c1's mirror: the shared wall slants the other way).
 * With `answers`, W3 and W3.1 hold different answers (so neither can become the other's cap); an
 * object gives other walls' (by label).
 */
export function plan(name = 'c1', sharedWallDrag = 'move_wall', scoped = false, answers = true) {
  const snapshot = structuredClone(f.snapshot);
  const given = answers === true ? ANSWERS : answers || {};
  for (const wall of snapshot.floors[0].walls)
    if (given[wall.autoLabel]) wall.values = { ...wall.values, material: given[wall.autoLabel] };
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot,
    properties: f.meta.properties,
    createId: () => `oblique-round-${++serial}`,
    editingPolicy: { inheritedChangePolicy: 'apply', sharedWallDrag },
  });
  if (name !== 'square') {
    const room2 = snapshot.floors[0].rooms[1];
    const [x, y] = SLANTS[name];
    const vertex = room2.vertices.find((v) => v.x === x && v.y === 3.2);
    const moved = session.apply({
      floorId: f.floorId,
      type: 'move_corner',
      roomId: room2.id,
      vertexId: vertex.id,
      point: { x, y },
    });
    assert.equal(moved.status, 'applied', JSON.stringify(moved.issues));
  }
  const options = scoped ? { scopeId: 'entry' } : undefined;
  if (scoped) session.beginScope({ id: 'entry' });
  const floor = () => session.getSnapshot().floors[0];
  const drag = (faceId, distance) =>
    session.apply({ floorId: f.floorId, type: 'resize_face', faceId, distance }, options);
  const applied = (faceId, distance) => {
    const result = drag(faceId, distance);
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(session.validate(), []);
  };
  return { session, floorId: f.floorId, floor, drag, applied };
}

/** Moves a room's corner (or joint) standing at `at` by `dx`, `dy`; the result. */
export function moveCorner(p, roomIndex, at, [dx, dy], options) {
  const room = p.floor().rooms[roomIndex];
  const vertex = room.vertices.find((v) => Math.hypot(v.x - at.x, v.y - at.y) < 1e-3);
  assert.ok(vertex, `a corner at ${JSON.stringify(at)} in room ${roomIndex}`);
  return p.session.apply(
    {
      floorId: p.floorId,
      type: 'move_corner',
      roomId: room.id,
      vertexId: vertex.id,
      point: { x: vertex.x + dx, y: vertex.y + dy },
    },
    options
  );
}

export const near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 5e-6;
const corners = (room) => room.vertices.filter((v) => !v.physicalBoundaryId).map((v) => v.id);
/** What a room shows and holds: its outline, corners, walls (face, label, material). */
export function state(floor) {
  return floor.rooms.map((room) => ({
    outline: room.vertices.map(({ x, y }) => ({ x, y })),
    corners: corners(room),
    walls: room.faces
      .map((face) => {
        const wall = floor.walls.find((entry) => entry.id === face.wallId);
        return `${face.id} ${wall.autoLabel} ${wall.values?.material ?? ''}`;
      })
      .sort(),
  }));
}
/** Why `after` differs from `before` (empty when the round returns). */
export function differences(before, after) {
  const found = [];
  before.forEach((room, index) => {
    const other = after[index];
    const name = ['Bedroom', 'Room 2'][index];
    if (
      room.outline.length !== other.outline.length ||
      !room.outline.every((point, i) => near(point, other.outline[i]))
    )
      found.push(`${name} outline ${JSON.stringify(other.outline.map(({ x, y }) => [x, y]))}`);
    if (room.corners.join() !== other.corners.join()) found.push(`${name} corners`);
    if (room.walls.join('|') !== other.walls.join('|'))
      found.push(`${name} walls ${other.walls.join(', ')}`);
  });
  return found;
}
export const faceOf = (floor, roomIndex, label) => {
  const room = floor.rooms[roomIndex];
  const face = room.faces.find(
    (entry) => floor.walls.find((wall) => wall.id === entry.wallId).autoLabel === label
  );
  assert.ok(face, `${label} in room ${roomIndex}`);
  return face.id;
};
export const lengthOf = (floor, roomIndex, label) => {
  const room = floor.rooms[roomIndex];
  const face = room.faces.find((entry) => entry.id === faceOf(floor, roomIndex, label));
  return face.edgeIds.reduce((sum, id) => {
    const edge = room.edges.find((entry) => entry.id === id);
    const [a, b] = [edge.startId, edge.endId].map((v) => room.vertices.find((x) => x.id === v));
    return sum + Math.hypot(b.x - a.x, b.y - a.y);
  }, 0);
};

/** The Split points of every room. */
export const cutsOf = (floor) =>
  floor.rooms.flatMap((room) => room.vertices.filter((vertex) => vertex.editingCutId));

/** `plan`, with a room's wall split `offset` metres along its face. */
export function splitPlan(name, answers, [room, label, offset], scoped = false) {
  const p = plan(name, scoped ? 'widen' : 'move_wall', scoped, answers);
  const faceId = faceOf(p.floor(), room, label);
  const result = p.session.apply({ type: 'split_face', floorId: p.floorId, faceId, offset });
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  return p;
}

/** Out and back: every wall, name, answer, corner and Split point as before. */
export function returns(p, room, label, distance, told) {
  const before = p.floor();
  const face = faceOf(before, room, label);
  p.applied(face, distance);
  p.applied(face, -distance);
  assert.deepEqual(differences(state(before), state(p.floor())), [], told);
  assert.equal(p.floor().walls.length, before.walls.length, `${told}: walls`);
  assert.deepEqual(
    cutsOf(p.floor()).map((vertex) => vertex.editingCutId),
    cutsOf(before).map((vertex) => vertex.editingCutId),
    `${told}: Split points`
  );
}

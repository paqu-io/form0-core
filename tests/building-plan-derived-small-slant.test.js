import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingPlanBoundaryClearanceIssues } from '../src/building-plan/footprints.js';
import { roomLines } from '../src/building-plan/derive/room-lines.js';
import {
  differences,
  faceOf,
  lengthOf,
  moveCorner,
  near,
  plan,
  state,
} from './helpers/example-rounds.js';

// A shared wall that ends part-way along a room's side, slanted a little by a corner drag (note 2,
// decided 2026-12-24). The Bedroom's bottom side bends where the wall ends, with a strip a few
// millimetres long beside the bend. The small slant was read as straight: the shared wall went, and
// every later edit of the floor was refused. On the example Room 2's top-right corner is (8, 3.2),
// the Bedroom's bottom-left one (0, 3).

const SLANTS = [
  ['Room 2’s top-right corner down', 1, { x: 8, y: 3.2 }, 1],
  ['the Bedroom’s bottom-left corner up', 0, { x: 0, y: 3 }, -1],
];
const slanted = (room, at, dy, ...options) => {
  const p = plan('square', ...options);
  const result = moveCorner(p, room, at, [0, dy]);
  assert.equal(result.status, 'applied', `${dy}: ${JSON.stringify(result.issues)}`);
  return p;
};
const shared = (p) =>
  p
    .floor()
    .walls.filter((wall) => wall.sides.filter((side) => side.roomId).length > 1)
    .map((wall) => wall.autoLabel);
/** A room's corners: a wall that comes to face it adds a joint, not a corner. */
const cornersOf = (p, room) =>
  p.floor().rooms[room].vertices.flatMap((v) => (v.physicalBoundaryId ? [] : [[v.x, v.y]]));
const outline = (p, room) => p.floor().rooms[room].vertices.map(({ x, y }) => [x, y]);

test('after a small slant the floor takes other edits, and the wall stays shared', () => {
  const edits = {
    'W1’s material': (p) => ({
      type: 'set_property',
      subject: { type: 'wall', id: p.floor().walls.find((w) => w.autoLabel === 'W1').id },
      property: 'material',
      value: 'brick',
    }),
    'W7 out': (p) => ({ type: 'resize_face', faceId: faceOf(p.floor(), 1, 'W7'), distance: 0.1 }),
    'W4 out': (p) => ({ type: 'resize_face', faceId: faceOf(p.floor(), 0, 'W4'), distance: 0.1 }),
  };
  for (const [name, room, at, sign] of SLANTS)
    for (const distance of [0.02, 0.05, 0.1, 0.15, 0.19, 0.3])
      for (const [edit, operation] of Object.entries(edits)) {
        const p = slanted(room, at, sign * distance);
        const result = p.session.apply({ floorId: p.floorId, ...operation(p) });
        const told = `${name} ${distance}, ${edit}`;
        assert.equal(result.status, 'applied', `${told}: ${JSON.stringify(result.issues)}`);
        assert.deepEqual(shared(p), ['W3.1'], told);
        assert.deepEqual(p.session.validate(), [], told);
      }
});

test('a corner dragged after a small slant keeps the wall shared', () => {
  // Went through, and the Bedroom's bottom side was one wall from (5, 3.04) to (0, 2.9).
  const p = slanted(1, { x: 8, y: 3.2 }, 0.1);
  assert.equal(moveCorner(p, 0, { x: 0, y: 3 }, [0, -0.1]).status, 'applied');
  assert.deepEqual(shared(p), ['W3.1'], JSON.stringify(outline(p, 0)));
});

test('a side with two vertices close together at its bend is two lines', () => {
  const at = [
    [0, 0],
    [5, 0],
    [5, 3.04],
    [3.004, 3.00004],
    [3.002, 3],
    [0, 3],
  ];
  const room = {
    id: 'room',
    vertices: at.map(([x, y], i) => ({ id: `v${i}`, x, y })),
    edges: at.map((_, i) => ({ id: `e${i}`, startId: `v${i}`, endId: `v${(i + 1) % at.length}` })),
  };
  const ends = roomLines(room).map((line) => [line.frame.start.id, line.frame.end.id].join('-'));
  assert.deepEqual(ends, ['v0-v1', 'v1-v2', 'v2-v4', 'v4-v5', 'v5-v0']);
  // Straight all along, stations a hair off the line are not bends.
  room.vertices[2].y = 3.0001;
  room.vertices[3].y = 3.00005;
  assert.equal(roomLines(room).length, 4);
});

test('a corner moved by millimetres is never refused', () => {
  // 8 to 15 mm left a strip of 0.15 to 0.3 mm that no wall held ("uncovered_edge").
  for (const [name, room, at] of SLANTS)
    for (let mm = -20; mm <= 20; mm += 1) {
      if (!mm) continue;
      const result = moveCorner(plan('square'), room, at, [0, mm / 1000]);
      assert.equal(result.status, 'applied', `${name} ${mm} mm: ${JSON.stringify(result.issues)}`);
    }
});

test('a drag that overlaps a room by less than the grid can tell apart goes through', () => {
  // The Bedroom's bottom-right corner down 0.1, then Room 2's W5 0.1 into it: 0.04 mm over.
  const p = slanted(0, { x: 5, y: 3 }, 0.1);
  const result = p.drag(faceOf(p.floor(), 1, 'W5'), -0.1);
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  // A room 0.1 mm into the wall's band is clear of it, one 0.3 mm into it is not.
  const over = (depth) => {
    const floor = plan('square').floor();
    const [, room2] = floor.rooms;
    floor.walls = floor.walls.filter((wall) => wall.autoLabel === 'W3');
    floor.rooms = [floor.rooms[0], { ...room2, faces: [], edges: [] }];
    floor.rooms[0].faces = floor.rooms[0].faces.filter((f) => f.wallId === floor.walls[0].id);
    room2.vertices = undefined;
    floor.rooms[1].vertices = [
      [1, 3.2 - depth],
      [2, 3.2 - depth],
      [2, 5],
      [1, 5],
    ].map(([x, y], i) => ({ id: `r${i}`, x, y }));
    return buildingPlanBoundaryClearanceIssues(floor).length;
  };
  assert.equal(over(0.0001), 0);
  assert.equal(over(0.0003), 1);
});

test('W3 beside a downward slant is dragged both ways: a step at the bend, the shared wall as it was', () => {
  for (const slant of [0.1, 0.3, 0.6])
    for (const distance of [-0.5, -0.1, -0.02, 0.02, 0.1, 0.5]) {
      const p = slanted(1, { x: 8, y: 3.2 }, slant);
      const before = lengthOf(p.floor(), 0, 'W3.1');
      const room2 = cornersOf(p, 1);
      const told = `${slant} ${distance}`;
      const result = p.drag(faceOf(p.floor(), 0, 'W3'), distance);
      assert.equal(result.status, 'applied', `${told}: ${JSON.stringify(result.issues)}`);
      const [bedroom] = p.floor().rooms;
      const shape = `${told}: ${JSON.stringify(outline(p, 0))}`;
      // W3 is level: both its ends stand at its new height.
      assert.equal(bedroom.vertices.filter((v) => Math.abs(v.y - 3 - distance) < 5e-6).length, 2);
      assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3.1') - before) < 5e-6, shape);
      assert.deepEqual(cornersOf(p, 1), room2, shape);
      // Down, it stops at the outside of Room 2's left wall (x 2.8); up, at the bend.
      const x = Math.max(
        ...bedroom.vertices.filter((v) => near(v, { x: v.x, y: 3 + distance })).map((v) => v.x)
      );
      assert.ok(distance > 0 ? Math.abs(x - 2.8) < 1e-4 : x > 3 && x < 3.02, shape);
    }
});

test('a shared wall that slants down, pushed up, returns along Room 2’s wall and W3 stays', () => {
  // It slid the bend along W3 instead: 0.5 m for a push of 2 cm at this slant's third.
  for (const slant of [0.1, 0.2, 0.6])
    for (const distance of [0.02, 0.1]) {
      const p = slanted(1, { x: 8, y: 3.2 }, slant);
      p.applied(faceOf(p.floor(), 0, 'W3.1'), -distance);
      const told = `${slant} ${distance}: ${JSON.stringify(outline(p, 0))}`;
      assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3') - 2.8) < 5e-6, told);
      assert.ok(
        p.floor().rooms[0].vertices.some((v) => near(v, { x: 2.8, y: 3 })),
        told
      );
    }
});

test('a shared wall that slants down, pushed down past its own thickness, goes on', () => {
  // From 0.2 m its end passed the other room's side: "would make the room's walls cross".
  for (const slant of [0.2, 0.3, 0.6])
    for (const distance of [0.18, 0.2, 0.25, 0.5]) {
      const p = slanted(1, { x: 8, y: 3.2 }, slant);
      p.applied(faceOf(p.floor(), 0, 'W3.1'), distance);
      const told = `${slant} ${distance}: ${JSON.stringify(outline(p, 0))}`;
      assert.ok(
        p.floor().rooms[0].vertices.some((v) => near(v, { x: 3, y: 3 })),
        told
      );
      assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3') - 3) < 5e-6, told);
    }
});

test('a wall widened by a drag that lands on a corner a hair off is as thick as it stands', () => {
  // The drag back stops 0.04 mm short, on the Bedroom's corner; the thickness was the asked one's.
  for (const hair of [-0.0001, -0.00005, 0, 0.00005, 0.0001]) {
    const p = slanted(1, { x: 8, y: 3.2 }, 0.1, 'widen');
    const face = faceOf(p.floor(), 0, 'W3.1');
    p.applied(face, 0.1);
    p.applied(face, -0.1 + hair);
    assert.deepEqual(shared(p), ['W3.1']);
  }
});

test('on the plan that slants down, a wall dragged out and back in one entry returns', () => {
  for (const [room, label, distances] of [
    [0, 'W3', [-0.3, 0.3]],
    [0, 'W3.1', [-0.3, -0.1, 0.1, 0.3]],
    [1, 'W3.1', [-0.3, -0.1, 0.1, 0.3]],
    [1, 'W5', [-0.2, 0.2]],
  ])
    for (const distance of distances) {
      const p = plan('c2', 'widen', true);
      const before = state(p.floor());
      const face = faceOf(p.floor(), room, label);
      p.applied(face, distance);
      p.applied(face, -distance);
      assert.deepEqual(differences(before, state(p.floor())), [], `${room} ${label} ${distance}`);
    }
});

test('a scrap beside the shared wall’s end is not a step: the wall beside it is pushed in', () => {
  // Room 2's joint on c1 dragged leaves 12 mm of its top side, almost in line with the shared wall.
  for (const joint of [-0.3, -0.05, 0.1])
    for (const distance of [-0.3, -0.1, -0.02]) {
      const p = plan('c1', 'widen');
      assert.equal(moveCorner(p, 1, { x: 5.0238, y: 2.9571 }, [0, joint]).status, 'applied');
      p.applied(faceOf(p.floor(), 1, 'W8'), distance);
      const [, room2] = p.floor().rooms;
      const told = `${joint} ${distance}: ${JSON.stringify(outline(p, 1))}`;
      assert.ok(Math.abs(Math.min(...room2.vertices.map((v) => v.x)) - 3 + distance) < 5e-6, told);
      assert.deepEqual(shared(p), ['W3.1'], told);
    }
});

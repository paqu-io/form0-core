import test from 'node:test';
import assert from 'node:assert/strict';
import { faceOf, lengthOf, plan } from './helpers/example-rounds.js';
import { buildingPlanFootprints, halfPlane } from '../src/building-plan/footprints.js';
import { pointInPolygon } from '../src/building-plan/geometry.js';

// What one drag leaves behind (chunk 6; agreed 2026-12-23). A slanted shared wall that gets thicker or
// comes apart has the walls the square plan has: no short wall of its own at an end, and none of the
// next wall's. And a corner moved a little leaves no wall of a millimetre or two.
// The example: the Bedroom (0..5 × 0..3) over Room 2 (3..8 × 3.2..6.2), W3.1 their shared wall (x
// 3..5), W5 Room 2's top wall right of it. c0, c1: Room 2's top-left, top-right corner at y 2.6.

const W5 = { W5: 'stone' };
const SHARED = { 'W3.1': 'concrete' };
const EVERY = [false, W5, SHARED];
const told = (...parts) =>
  parts.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(', ');

/** A room's walls by name, each with its length and answer. */
const walls = (floor, room) =>
  floor.rooms[room].faces
    .map((face) => floor.walls.find((wall) => wall.id === face.wallId))
    .map(({ autoLabel, values }) => ({
      name: autoLabel,
      length: +lengthOf(floor, room, autoLabel).toFixed(3),
      material: values?.material ?? null,
    }));
const names = (floor, room) =>
  walls(floor, room)
    .map((wall) => wall.name)
    .sort();
/** W3.1 dragged by one of its rooms, in an open entry. */
const dragged = (name, room, by, answers) => {
  const p = plan(name, 'widen', true, answers);
  p.applied(faceOf(p.floor(), room, 'W3.1'), by);
  return p.floor();
};

/** How much of the corner left of Room 2, up to the Bedroom's W3, no wall fills (of 1). */
function bare(floor) {
  const [bedroom, room2] = floor.rooms;
  const [bottom, top] = [bedroom, room2].map(
    (room) =>
      room.vertices.find((v) => Math.abs(v.x - (room === bedroom ? 0 : 3)) < 1e-6 && v.y > 1).y
  );
  const { wallFootprints } = buildingPlanFootprints(floor, 1);
  const material = wallFootprints.flatMap((wall) => wall.polygons);
  let [all, left] = [0, 0];
  for (let x = 2.81; x < 3; x += 0.01)
    for (let y = bottom + 0.005; y < top; y += 0.01) {
      all += 1;
      if (!material.some((polygon) => pointInPolygon({ x, y }, polygon))) left += 1;
    }
  assert.ok(all > 50);
  return left / all;
}

test('the shared wall pulled thicker by Room 2 reaches Room 2’s corner: no wall of its own there', () => {
  for (const name of ['c0', 'c1'])
    for (const answers of EVERY)
      for (const by of [-0.02, -0.1, -0.3, -0.476]) {
        // Room 2's walls, and the step at the Bedroom's side wall, as on the square plan. (c0's W8.1,
        // their shared side wall, goes once Room 2's corner is past the Bedroom's.)
        const before = names(plan(name, 'widen', true, answers).floor(), 1).filter(
          (label) => label !== 'W8.1' || by > -0.4
        );
        const floor = dragged(name, 1, by, answers);
        assert.deepEqual(names(floor, 1), [...before, 'W5.1'].sort(), told(name, by, answers));
      }
});

test('and the corner is filled as deep as the wall is thick', () => {
  for (const by of [-0.1, -0.3, -0.476]) {
    assert.equal(bare(dragged('square', 1, by, false)), 0);
    assert.equal(bare(dragged('c1', 1, by, false)), 0, told('c1', by));
  }
});

test('what Room 2 no longer stands behind is a wall: at a bend, the shared wall ends where it ends', () => {
  // c1, Room 2's left side W8 moved in: the Bedroom's slanted wall from its bend with W3 to there.
  for (const [by, length] of [
    [-0.2, 0.189],
    [-0.3, 0.29],
  ]) {
    const p = plan('c1', 'widen', true, false);
    p.applied(faceOf(p.floor(), 1, 'W8'), by);
    const wall = walls(p.floor(), 0).find((entry) => entry.name === 'W3.2');
    assert.equal(wall?.length, length, told(by, walls(p.floor(), 0)));
  }
});

test('the rooms parted, the whole moved side is the wall that was shared', () => {
  for (const name of ['c0', 'c1'])
    for (const by of [-0.6, -0.7, -0.9]) {
      const plain = walls(dragged(name, 1, by, false), 1);
      for (const answers of [W5, SHARED]) {
        const after = walls(dragged(name, 1, by, answers), 1);
        const text = told(name, by, answers, after);
        assert.deepEqual(
          after.map((wall) => wall.length),
          plain.map((wall) => wall.length),
          text
        );
        const moved = after.find((wall) => wall.name === 'W3.2');
        assert.equal(moved?.material ?? null, answers['W3.1'] ?? null, text);
      }
    }
});

test('the shared wall pulled thicker by the Bedroom ends where its face does: no strip of W5’s', () => {
  for (const name of ['c0', 'c1'])
    for (const by of [-0.02, -0.1, -0.3, -0.45]) {
      const plain = dragged(name, 0, by, false);
      for (const answers of [W5, SHARED]) {
        const floor = dragged(name, 0, by, answers);
        for (const room of [0, 1]) {
          const text = told(name, by, answers, walls(floor, room));
          assert.deepEqual(names(floor, room), names(plain, room), text);
          for (const wall of walls(floor, room)) {
            const alone = walls(plain, room).find((entry) => entry.name === wall.name);
            assert.equal(wall.length, alone.length, text);
            assert.equal(wall.material, answers[wall.name] ?? null, text);
          }
        }
      }
    }
});

test('a door on W5 stays where it is; one right at the shared wall’s end is asked about, as before', () => {
  for (const offset of [0, 0.5]) {
    const p = plan('c1', 'widen', true, W5);
    const w5 = () => p.floor().walls.find((entry) => entry.autoLabel === 'W5');
    const door = {
      type: 'create_opening',
      floorId: p.floorId,
      wallId: w5().id,
      segmentId: w5().segments[0].id,
      kind: 'door',
      offset,
      width: 0.8,
      height: 2,
      sillHeight: null,
    };
    assert.equal(p.session.apply(door, { scopeId: 'entry' }).status, 'applied');
    /** The door's two ends, across the plan. */
    const stands = () => {
      const [{ offset: from, width }] = w5().doors;
      const [{ start, end }] = w5().segments;
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      return [from, from + width].map((at) => start.x + ((end.x - start.x) * at) / length);
    };
    const before = stands();
    const result = p.drag(faceOf(p.floor(), 0, 'W3.1'), -0.3);
    if (offset) assert.equal(result.status, 'applied', told(result.issues ?? []));
    else assert.equal(result.issues[0].code, 'opening_cut_requires_confirmation');
    stands().forEach((x, i) =>
      assert.ok(Math.abs(x - before[i]) < 1e-4, told(offset, before, stands()))
    );
    assert.ok(!names(p.floor(), 1).includes('W5.1'), told(offset, walls(p.floor(), 1)));
  }
});

test('its thickness typed instead: the same, W5’s answer isn’t given to it, and nothing is asked', () => {
  const typed = (name, value, answers) => {
    const p = plan(name, 'widen', true, answers);
    const result = p.session.apply(
      {
        type: 'set_property',
        floorId: p.floorId,
        faceId: faceOf(p.floor(), 1, 'W3.1'),
        property: 'wall_thickness',
        value,
        activeRoomId: p.floor().rooms[1].id,
      },
      { scopeId: 'entry' }
    );
    assert.equal(result.status, 'applied', told(name, value, answers, result.issues ?? []));
    return p.floor();
  };
  for (const name of ['c0', 'c1'])
    for (const value of [0.3, 0.5]) {
      const plain = typed(name, value, false);
      for (const answers of [W5, SHARED, { ...W5, ...SHARED }]) {
        const floor = typed(name, value, answers);
        for (const room of [0, 1]) {
          const text = told(name, value, answers, walls(floor, room));
          assert.deepEqual(names(floor, room), names(plain, room), text);
          for (const wall of walls(floor, room))
            assert.equal(wall.material, answers[wall.name] ?? null, text);
        }
      }
    }
});

test('a corner moved a little leaves no wall of a few millimetres', () => {
  const short = (floor) =>
    [0, 1].flatMap((room) => walls(floor, room)).filter((wall) => wall.length < 0.015);
  const moved = (name, room, [x, y], [dx, dy]) => {
    const p = plan(name, 'widen', true, false);
    const { id, vertices } = p.floor().rooms[room];
    const vertex = vertices.find((v) => Math.hypot(v.x - x, v.y - y) < 2e-3);
    const point = { x: vertex.x + dx, y: vertex.y + dy };
    const result = p.session.apply(
      { type: 'move_corner', floorId: p.floorId, roomId: id, vertexId: vertex.id, point },
      { scopeId: 'entry' }
    );
    return result.status === 'applied' ? p.floor() : null;
  };
  for (const by of [0.02, 0.05, 0.1, 0.15, 0.2]) {
    const down = moved('square', 1, [8, 3.2], [0, by]);
    assert.deepEqual(short(down), [], told('Room 2’s top-right corner', by));
    const up = moved('square', 0, [0, 3], [0, -by]);
    assert.deepEqual(short(up), [], told('the Bedroom’s bottom-left corner', by));
    // Refused before, 5 and 10 cm down.
    const lower = moved('square', 0, [0, 3], [0, by]);
    assert.deepEqual(short(lower), [], told('the Bedroom’s bottom-left corner, down', by));
  }
});

test('a cut along a short edge is as close as along a long one', () => {
  const square = [
    { x: 0, y: -0.0002 },
    { x: 1, y: -0.0002 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  for (const length of [0.002, 0.1, 5]) {
    const cut = halfPlane(square, { x: 0, y: 0 }, { x: length, y: 0 }, 1);
    assert.ok(Math.abs(Math.min(...cut.map((p) => p.y))) < 1e-9, told(length, cut));
  }
});

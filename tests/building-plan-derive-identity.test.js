import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { createBuildingPlanSnapshot } from '../src/building-plan/model.js';
import { derivedSpecifications, translateRoom, writeBack } from './helpers/building-plan-derive.js';

const example = createBuildingPlanExample();
const specifications = derivedSpecifications(example.meta);
const floor = example.snapshot.floors[0];
const [roomA, roomB] = floor.rooms;
const byLabel = (plan, label) => plan.walls.find((wall) => wall.autoLabel === label);
const refusal = (run) => {
  try {
    run();
  } catch (error) {
    return error.issues?.[0]?.code;
  }
  return null;
};

/**
 * Two rooms exactly one interior thickness apart whose walls are not joined yet: a stored floor
 * the derived write-back has not seen. Commands would join them (D2), so the second room is
 * created away and moved into place as data.
 */
function unboundFloor(second = { x: 3, y: 3.2, width: 5, height: 3 }) {
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: createBuildingPlanSnapshot(),
    properties: example.meta.properties,
    createId: () => `unbound-${++serial}`,
  });
  const floorId = session.apply({
    type: 'create_floor',
    values: { floor_interior_wall_thickness: 0.2, floor_exterior_wall_thickness: 0.2 },
  }).created.id;
  const away = 100;
  for (const rectangle of [
    { x: 0, y: 0, width: 5, height: 3 },
    { ...second, x: second.x + away },
  ])
    session.apply({ type: 'create_room', floorId, rectangle });
  const plan = session.getSnapshot().floors[0];
  const moved = plan.rooms[1];
  const wallIds = new Set(moved.faces.map((face) => face.wallId));
  const back = (point) => (point.x -= away);
  moved.vertices.forEach(back);
  for (const wall of plan.walls.filter((entry) => wallIds.has(entry.id)))
    for (const segment of wall.segments) [segment.start, segment.end].forEach(back);
  return plan;
}

const interior = (plan) => plan.walls.filter((wall) => wall.exposure === 'interior');

test('a partial contact keeps both walls on their remainders; the shared stretch is new', () => {
  const stored = unboundFloor();
  const [w3, w5] = ['W3', 'W5'].map((label) => byLabel(stored, label));
  const result = writeBack(stored, specifications);
  assert.deepEqual(result.issues, []);
  // W3 and W5 stay on the stretches that did not change (room A's and room B's remainders).
  for (const [wall, room] of [
    [w3, stored.rooms[0]],
    [w5, stored.rooms[1]],
  ]) {
    const written = result.floor.walls.find((entry) => entry.id === wall.id);
    assert.equal(written.autoLabel, wall.autoLabel);
    assert.equal(written.exposure, 'exterior');
    assert.equal(written.sides.find((side) => side.roomId).roomId, room.id);
  }
  // The shared stretch copies both walls' answers; the lower label's copy survives.
  const [shared] = interior(result.floor);
  assert.equal(shared.autoLabel, 'W3.1');
  assert.deepEqual(result.joins, [
    { survivorId: shared.id, absorbedId: result.joins[0].absorbedId },
  ]);
  // Each room gets an automatic station where the contact ends on its edge.
  for (const [room, x] of [
    [result.floor.rooms[0], 3],
    [result.floor.rooms[1], 5],
  ]) {
    const station = room.vertices.find((vertex) => vertex.physicalBoundaryId);
    assert.ok(station && Math.abs(station.x - x) < 1e-9, `station at x = ${x}`);
  }
});

test('a join keeps every answer or asks; the stationary room keeps its wall', () => {
  const stored = unboundFloor();
  const [w3, w5] = ['W3', 'W5'].map((label) => byLabel(stored, label));
  const heights = (a, b) => (primary) => {
    if (a != null) primary.subjects.get(w3.id).overrides.wall_height = a;
    if (b != null) primary.subjects.get(w5.id).overrides.wall_height = b;
  };
  // Two different own heights are a choice the session asks (2026-11-16, option a), not a
  // refusal: the survivor holds its own value until the person answers.
  const both = writeBack(stored, specifications, { edit: heights(2.5, 2.7) });
  const choice = both.issues.find((issue) => issue.options);
  assert.equal(choice.code, 'conflicting_room_defaults');
  assert.equal(choice.origin, 'join');
  assert.deepEqual(choice.entries, [{ kind: 'property', key: 'wall_height' }]);
  assert.deepEqual(choice.options.map((option) => option.values[0]).sort(), [2.5, 2.7]);
  assert.equal(interior(both.floor)[0].overrides.wall_height, choice.options[0].values[0]);
  // One own height against no value at all (nothing inherited) is kept without a question.
  const merged = writeBack(stored, specifications, { edit: heights(null, 2.7) }).floor;
  assert.equal(interior(merged)[0].overrides.wall_height, 2.7);
  assert.equal(byLabel(merged, 'W3').overrides.wall_height, undefined);
  const preferred = writeBack(stored, specifications, { preferredRoomIds: [stored.rooms[1].id] });
  assert.equal(interior(preferred.floor)[0].autoLabel, 'W5.1');

  // Rooms facing each other over the same extent: whole walls join, and the stationary room's
  // wall survives (else the lower label).
  const facing = unboundFloor({ x: 0, y: 3.2, width: 5, height: 3 });
  const [f3, f5] = ['W3', 'W5'].map((label) => byLabel(facing, label));
  assert.deepEqual(writeBack(facing, specifications).joins, [
    { survivorId: f3.id, absorbedId: f5.id },
  ]);
  const moved = writeBack(facing, specifications, { preferredRoomIds: [facing.rooms[1].id] });
  assert.deepEqual(moved.joins, [{ survivorId: f5.id, absorbedId: f3.id }]);
});

test('a wall wholly in contact becomes the shared wall; the longer wall keeps a remainder', () => {
  const stored = unboundFloor({ x: 1, y: 3.2, width: 3, height: 3 });
  const [w3, w5] = ['W3', 'W5'].map((label) => byLabel(stored, label));
  const result = writeBack(stored, specifications, { preferredRoomIds: [stored.rooms[0].id] });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(
    interior(result.floor).map((wall) => wall.id),
    [w5.id]
  );
  assert.equal(result.floor.walls.find((wall) => wall.id === w3.id).exposure, 'exterior');
});

test('moving a room away and back keeps every wall identity', () => {
  const away = writeBack(floor, specifications, {
    edit: (primary) => translateRoom(primary, roomB.id, 0.4),
  });
  const back = writeBack(away.floor, specifications, {
    edit: (primary) => translateRoom(primary, roomB.id, -0.4),
  });
  const walls = (plan) => plan.walls.map((wall) => `${wall.id}:${wall.autoLabel}`).sort();
  assert.deepEqual(walls(back.floor), walls(floor));
  // Corners keep their identity; an automatic station that left and came back is new.
  const corners = (plan) =>
    plan.rooms.map((room) =>
      room.vertices.filter((vertex) => !vertex.physicalBoundaryId).map((vertex) => vertex.id)
    );
  assert.deepEqual(corners(back.floor), corners(floor));
});

test('a copy whose row is in the other room keeps each surface on its room', () => {
  const shared = byLabel(floor, 'W3.1');
  const finish = { [roomA.id]: 'A plaster', [roomB.id]: 'B paint' };
  const result = writeBack(floor, specifications, {
    edit(primary) {
      const subject = primary.subjects.get(shared.id);
      for (const side of subject.sides)
        side.values.finish =
          side.id === shared.sides.find((s) => s.roomId === roomA.id).id
            ? finish[roomA.id]
            : finish[roomB.id];
      translateRoom(primary, roomB.id, 0.4);
    },
  });
  assert.deepEqual(result.issues, []);
  const division = result.divisions.find((entry) => entry.source.id === shared.id);
  const copies = division.walls.filter((wall) => wall.id !== shared.id);
  assert.ok(copies.some((wall) => wall.sides.some((side) => side.roomId === roomB.id)));
  for (const wall of copies)
    for (const side of wall.sides.filter((entry) => entry.roomId))
      assert.equal(side.values.finish, finish[side.roomId], `${wall.autoLabel} faces its room`);
});

test('a wall divides when its rooms change: copies keep answers and custom rows', () => {
  const shared = byLabel(floor, 'W3.1');
  const result = writeBack(floor, specifications, {
    edit(primary) {
      const subject = primary.subjects.get(shared.id);
      subject.values.material = 'Concrete';
      subject.repeatable = { inspections: [{ id: 'row-1', values: { note: 'checked' } }] };
      translateRoom(primary, roomB.id, 0.4);
    },
  });
  assert.deepEqual(result.issues, []);
  const [division] = result.divisions;
  assert.equal(division.source.id, shared.id);
  assert.ok(
    division.walls.some((wall) => wall.id === shared.id),
    'The piece holding the reference span keeps it.'
  );
  const copies = division.walls.filter((wall) => wall.id !== shared.id);
  assert.ok(copies.length >= 1);
  for (const copy of copies) {
    assert.equal(copy.values.material, 'Concrete');
    assert.equal(copy.repeatable.inspections[0].values.note, 'checked');
    assert.notEqual(copy.repeatable.inspections[0].id, 'row-1', 'Custom rows get new IDs.');
    assert.ok(copy.sides.every((side) => !shared.sides.some((old) => old.id === side.id)));
    assert.equal(copy.lineage.dividedFromWallId, shared.id);
    assert.match(copy.autoLabel, /^W3\.\d+$/);
  }
});

test('an opening keeps its place when its wall divides, and may not cross a boundary', () => {
  const shared = byLabel(floor, 'W3.1');
  const position = (wall) => {
    const [segment] = wall.segments;
    const [door] = wall.doors;
    const length = Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
    const t = (door.offset + door.width / 2) / length;
    return segment.start.x + (segment.end.x - segment.start.x) * t;
  };
  const moved = writeBack(floor, specifications, {
    edit: (primary) => translateRoom(primary, roomB.id, 0.4),
  });
  assert.ok(Math.abs(position(byLabel(moved.floor, 'W3.1')) - position(shared)) < 1e-9);
  const crossing = () =>
    writeBack(floor, specifications, { edit: (primary) => translateRoom(primary, roomB.id, 1) });
  assert.equal(refusal(crossing), 'opening_crosses_split');
});

test('automatic divisions join their neighbours again and stations follow the pieces', () => {
  const remainders = ['W3', 'W5'].map((label) => byLabel(floor, label).id);
  const moved = writeBack(floor, specifications, {
    edit: (primary) => translateRoom(primary, roomB.id, 0.4),
  });
  assert.deepEqual(moved.issues, []);
  // The copies of the shared wall on each side join the remainders, which keep their IDs.
  assert.deepEqual(moved.joins.map((join) => join.survivorId).sort(), [...remainders].sort());
  assert.deepEqual(
    ['W3', 'W5'].map((label) => byLabel(moved.floor, label).id),
    remainders
  );
  const stations = (room) => room.vertices.filter((vertex) => vertex.physicalBoundaryId);
  const southA = stations(moved.floor.rooms[0]);
  assert.deepEqual(
    southA.map((vertex) => vertex.x),
    [3.4],
    'The old station at x = 3 left; a new one marks the contact end.'
  );
  assert.equal(moved.floor.rooms[0].vertices.length, roomA.vertices.length);
});

test('a wall without pieces retires; with answers of its own it is reported to ask first', () => {
  const w1 = byLabel(floor, 'W1');
  const drop = (primary) => {
    primary.anchors = primary.anchors.filter((anchor) => anchor.subjectId !== w1.id);
  };
  const retired = writeBack(floor, specifications, { edit: drop });
  assert.deepEqual(retired.retired, [w1.id]);
  assert.equal(retired.created.length, 1, 'The bare edge gets a new wall.');
  assert.deepEqual(retired.removedWalls, []);
  // Queue item 1 (2026-12-15): it refused; now the session asks with what goes.
  const answered = writeBack(floor, specifications, {
    edit(primary) {
      drop(primary);
      primary.subjects.get(w1.id).values.material = 'Brick';
    },
  });
  assert.deepEqual(answered.retired, [w1.id]);
  assert.deepEqual(
    answered.removedWalls.map(({ wallId, reason, label, lost }) => ({
      wallId,
      reason,
      label,
      lost,
    })),
    [
      {
        wallId: w1.id,
        reason: 'gone',
        label: 'W1',
        lost: [{ scope: 'wall', property: 'material', value: 'Brick' }],
      },
    ]
  );
});

test('a new room without anchors gets new walls, rows and the next labels', () => {
  const result = writeBack(floor, specifications, {
    edit(primary) {
      const ids = ['n1', 'n2', 'n3', 'n4'];
      primary.rooms.push({
        id: 'new-room',
        values: {},
        defaults: {},
        vertices: [
          { id: ids[0], x: 10, y: 0 },
          { id: ids[1], x: 13, y: 0 },
          { id: ids[2], x: 13, y: 3 },
          { id: ids[3], x: 10, y: 3 },
        ],
        edges: ids.map((id, i) => ({ id: `e-${id}`, startId: id, endId: ids[(i + 1) % 4] })),
        columns: [],
        beams: [],
        objects: [],
      });
    },
  });
  assert.deepEqual(result.issues, []);
  assert.equal(result.created.length, 4);
  const room = result.floor.rooms.find((entry) => entry.id === 'new-room');
  assert.equal(room.faces.length, 4);
  const labels = result.created.map((id) => result.floor.walls.find((w) => w.id === id).autoLabel);
  assert.deepEqual(labels, ['W9', 'W10', 'W11', 'W12']);
});

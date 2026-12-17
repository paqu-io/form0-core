import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession, expandBuildingPlanSchema } from '../src/index.js';
import { createBuildingPlanSnapshot } from '../src/building-plan/model.js';
import { rotate } from './helpers/building-plan-derive.js';

// G20 (switch triage): two rooms' exterior walls facing each other closer than their two widths,
// but further apart than the wider one, cross into each other. Every edit that would make them is
// refused, inside an unsaved entry or not. Both walls in one band (the gap equal to the wider wall)
// is seating's family (G13); a smaller gap enters the room (the clearance check).

const meta = expandBuildingPlanSchema({
  form: { elements: [{ type: 'BuildingPlanSection', key: 'plan', data_name: 'plan' }] },
}).buildingPlanMeta[0];

/** Room A (0, 0)-(5, 3), then room B 2 m wide below it with its top at y; `scoped`: in an entry. */
function fixture({ exterior = 0.2, interior = 0.4, scoped = false, snapshot } = {}) {
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: snapshot || createBuildingPlanSnapshot(),
    properties: meta.properties,
    createId: () => `g20-${++serial}`,
    editingPolicy: { inheritedChangePolicy: 'apply', copyCustomAnswersAutomatically: true },
  });
  const floorId =
    snapshot?.floors[0].id ||
    session.apply({
      type: 'create_floor',
      values: { floor_exterior_wall_thickness: exterior, floor_interior_wall_thickness: interior },
    }).created.id;
  if (scoped) session.beginScope({ id: 'entry' });
  const apply = (operation) =>
    session.apply({ floorId, ...operation }, scoped ? { scopeId: 'entry' } : undefined);
  const applied = (operation) => {
    const result = apply(operation);
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(session.validate(), []);
    return result;
  };
  const floor = () => session.getSnapshot().floors[0];
  const refused = (operation, message) => {
    const before = session.getSnapshot();
    const result = apply(operation);
    assert.equal(result.status, 'conflict', JSON.stringify(operation));
    assert.deepEqual(
      result.issues.map((issue) => issue.code),
      ['facing_walls_overlap']
    );
    assert.equal(result.issues[0].message, message);
    assert.deepEqual(session.getSnapshot(), before, 'the plan is unchanged');
  };
  if (!snapshot) applied({ type: 'create_room', rectangle: { x: 0, y: 0, width: 5, height: 3 } });
  return { session, floorId, apply, applied, refused, floor };
}

const below = (y) => ({ x: 2, y, width: 2, height: 3 });
const roomB = (floor) => floor.rooms[1];
const wallBelow = (floor, roomId) =>
  floor.walls.find(
    (wall) =>
      wall.sides.some((side) => side.roomId === roomId) &&
      wall.segments.every((segment) => segment.start.y > 3 && segment.end.y > 3)
  );
/** Room B's face on the line y. */
function faceAt(floor, y) {
  const room = roomB(floor);
  const index = room.vertices.findIndex((point, i) => {
    const next = room.vertices[(i + 1) % room.vertices.length];
    return Math.abs(point.y - y) < 1e-9 && Math.abs(next.y - y) < 1e-9;
  });
  return room.faces[index];
}

// The distance as the canvas writes lengths (refusals unit): two decimals, a third for the mm.
const metres = (depth) => `${depth.toFixed(2)} m`;
const geometry = (wall, other, depth) =>
  `${wall} would overlap ${other} by ${metres(depth)}. Move it at least ${metres(depth)} further away, or close enough to share the wall.`;
const thickness = (wall, other, depth) =>
  `${wall} would overlap ${other} by ${metres(depth)}. Choose a thinner wall or move the rooms apart.`;

test("a room created, moved or dragged where its wall would cross another room's is refused (G20)", () => {
  // Exterior 0.2, interior 0.4: a room 0.3 m away matches neither width; its wall and room A's
  // overlap by 0.1 m.
  for (const scoped of [false, true]) {
    for (const extra of [{}, { attach: false }]) {
      const f = fixture({ scoped });
      f.refused(
        { type: 'create_room', rectangle: below(3.3), ...extra },
        geometry('W5', 'W3', 0.1)
      );
    }
    const moved = fixture({ scoped });
    const b = moved.applied({ type: 'create_room', rectangle: below(6) }).created.id;
    moved.refused(
      { type: 'move_room', roomId: b, delta: { x: 0, y: -2.7 } },
      geometry('W5', 'W3', 0.1)
    );
    const dragged = fixture({ scoped });
    dragged.applied({ type: 'create_room', rectangle: below(4.5) });
    dragged.refused(
      { type: 'resize_face', faceId: faceAt(dragged.floor(), 4.5).id, distance: 1.2 },
      geometry('W5', 'W3', 0.1)
    );
  }
});

test("the canvas's drawn room is refused too where its tolerance can't seat it (G20)", () => {
  // Exterior 0.5: a room drawn 0.8 m away is more than 0.25 m from both contact widths (0.5 and
  // 0.2), so it is not seated, and the two 0.5 walls would overlap by 0.2 m.
  for (const scoped of [false, true]) {
    const f = fixture({ exterior: 0.5, interior: 0.2, scoped });
    f.refused(
      { type: 'create_room', attach: true, attachmentTolerance: 0.25, rectangle: below(3.8) },
      geometry('W5', 'W3', 0.2)
    );
  }
});

test('a wall thickness that would make two rooms’ walls cross is refused (G20)', () => {
  // Exterior 0.2, rooms 0.5 apart: 0.3 on room A's wall makes the walls touch (allowed); 0.35
  // makes them overlap by 0.05 m, and so does a 0.3 floor default on both.
  for (const scoped of [false, true]) {
    const f = fixture({ interior: 0.2, scoped });
    f.applied({ type: 'create_room', rectangle: below(3.5) });
    const wall = wallBelow(f.floor(), f.floor().rooms[0].id);
    f.refused(
      { type: 'set_property', wallId: wall.id, property: 'wall_thickness', value: 0.35 },
      thickness('W3', 'W5', 0.05)
    );
    f.refused(
      {
        type: 'set_provider',
        nodeKey: 'floors',
        fieldName: 'floor_exterior_wall_thickness',
        property: 'wall_thickness',
        value: 0.3,
      },
      thickness('W3', 'W5', 0.1)
    );
    f.applied({ type: 'set_property', wallId: wall.id, property: 'wall_thickness', value: 0.3 });
  }
});

test('on a rotated plan the same thickness is refused (G20)', () => {
  const f = fixture({ interior: 0.2 });
  f.applied({ type: 'create_room', rectangle: below(3.5) });
  const turned = fixture({ snapshot: rotate(f.session.getSnapshot(), 0.37) });
  const wall = turned.floor().walls.find((entry) => entry.autoLabel === 'W3');
  turned.refused(
    { type: 'set_property', wallId: wall.id, property: 'wall_thickness', value: 0.35 },
    thickness('W3', 'W5', 0.05)
  );
});

test('seated rooms, walls in one band and walls that only touch are not refused (G20)', () => {
  // The canvas's tolerance seats a room 0.3 m away at the shared width (0.4): one shared wall.
  const seated = fixture();
  seated.applied({
    type: 'create_room',
    attach: true,
    attachmentTolerance: 0.25,
    rectangle: below(3.3),
  });
  assert.equal(Math.min(...roomB(seated.floor()).vertices.map((v) => v.y)), 3.4);
  // Placed as given at the exterior width: both 0.4 walls in one band (seating's family, G13).
  const band = fixture({ exterior: 0.4, interior: 0.2 });
  band.applied({ type: 'create_room', rectangle: below(3.4), attach: false });
  // Two 0.2 walls 0.4 apart touch.
  const touching = fixture({ interior: 0.2 });
  touching.applied({ type: 'create_room', rectangle: below(3.4), attach: false });
});

test('crossing walls already in a plan block only edits that make them deeper (G20)', () => {
  // Built as data: room B and its walls shifted 0.2 m up from 0.5 m away, so its wall and room
  // A's overlap by 0.1 m (as a plan saved before this check could hold them).
  const f = fixture({ interior: 0.2 });
  const b = f.applied({ type: 'create_room', rectangle: below(3.5) }).created.id;
  const snapshot = f.session.getSnapshot();
  const floor = snapshot.floors[0];
  const up = (point) => ({ ...point, y: point.y - 0.2 });
  const room = floor.rooms.find((entry) => entry.id === b);
  room.vertices = room.vertices.map(up);
  for (const wall of floor.walls)
    if (wall.sides.some((side) => side.roomId === b))
      for (const segment of wall.segments) {
        segment.start = up(segment.start);
        segment.end = up(segment.end);
      }
  const loaded = fixture({ snapshot });
  assert.deepEqual(loaded.session.validate(), []);
  // An edit elsewhere applies; moving B 0.05 m closer is refused; 0.05 m away applies.
  const top = loaded.floor().rooms[0];
  const north = top.faces[top.vertices.findIndex((p) => p.y === 0 && p.x === 0)];
  loaded.applied({ type: 'resize_face', faceId: north.id, distance: 0.5 });
  loaded.refused(
    { type: 'move_room', roomId: b, delta: { x: 0, y: -0.05 } },
    geometry('W5', 'W3', 0.15)
  );
  loaded.applied({ type: 'move_room', roomId: b, delta: { x: 0, y: 0.05 } });
});

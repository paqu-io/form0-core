import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  createBuildingPlanSession,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { buildingPlanCanvasSnapshot } from '../src/building-plan/canvas-controller.js';
import { buildingPlanFrontView } from '../src/building-plan/front-view.js';
import { at, pointInPolygon, segmentFrame } from '../src/building-plan/geometry.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Door swing, web unit A (aligned 2026-12-17): the views get a door's swing from core. The
// canvas's door entry (one per room side, drawn along that room's direction) says where its
// hinge is (`start` or `end` of the drawn door) and which side its leaf goes (`side`: 1 along
// the drawn axis's perpendicular (-u.y, u.x), -1 the other way); Front's door, as seen from
// inside the room: the hinge `left` or `right`, `toward` the viewer or not. The canvas's
// `flipDoor` flips one value, the same from either room. The example's shared door is on W3.1;
// the Bedroom is on its side +1, Room 2 on its side -1.

const choice = (value) => ({ choice: [{ value, label: value }], other: [] });
const picked = (field) => field?.choice?.[0]?.value ?? null;
const COMBOS = [
  ['left', 'inward'],
  ['right', 'inward'],
  ['left', 'outward'],
  ['right', 'outward'],
];

/** The example with its shared door's swing set to `hinge` and `swing` (stored terms). */
function plan(hinge, swing) {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
  });
  const wall = session.getSnapshot().floors[0].walls.find((entry) => entry.autoLabel === 'W3.1');
  const door = wall.doors[0];
  const result = session.apply({
    type: 'update_opening',
    floorId: f.floorId,
    wallId: wall.id,
    openingId: door.id,
    values: { ...door.values, door_hinge_side: choice(hinge), door_swing: choice(swing) },
  });
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  const snapshot = session.getSnapshot();
  return {
    f,
    snapshot,
    floor: snapshot.floors[0],
    wall: snapshot.floors[0].walls.find((entry) => entry.id === wall.id),
    record: writeBuildingPlanRecord({ meta: f.meta, plan: snapshot }),
  };
}

const near = (a, b) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;

test("the canvas: each room's entry of the door draws the same leaf, into the room it opens to", () => {
  for (const [hinge, swing] of COMBOS) {
    const name = `${hinge}/${swing}`;
    const p = plan(hinge, swing);
    const door = p.wall.doors[0];
    const canvas = buildingPlanCanvasSnapshot({
      meta: p.f.meta,
      record: p.record,
      plan: p.snapshot,
      gridSize: 1,
    });
    const entries = canvas.doors.filter((entry) => entry.subjectId === door.id);
    assert.equal(entries.length, 2, name);
    const frame = segmentFrame(p.wall.segments[0].start, p.wall.segments[0].end);
    const hingeAt = at(frame, hinge === 'left' ? door.offset : door.offset + door.width);
    const [bedroom, room2] = p.floor.rooms;
    const into = swing === 'inward' ? bedroom : room2;
    const other = swing === 'inward' ? room2 : bedroom;
    for (const entry of entries) {
      // The door as the web draws it: along its wall's axis, from its ratios.
      const wall = canvas.walls.find((item) => item.id === entry.wallId);
      const [a, b] = wall.axisPoints.slice(entry.segmentIndex, entry.segmentIndex + 2);
      const along = (ratio) => ({ x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio });
      const start = along(entry.startRatio);
      const end = along(entry.endRatio);
      const size = Math.hypot(end.x - start.x, end.y - start.y);
      const perpendicular = { x: -(end.y - start.y) / size, y: (end.x - start.x) / size };
      assert.ok(entry.swing, `${name}: ${entry.id} has a swing`);
      const pivot = entry.swing.hinge === 'start' ? start : end;
      assert.ok(near(pivot, hingeAt), `${name}: ${entry.id} hinge`);
      const reach = wall.thickness / 2 + door.width / 2;
      const leaf = {
        x: pivot.x + perpendicular.x * entry.swing.side * reach,
        y: pivot.y + perpendicular.y * entry.swing.side * reach,
      };
      assert.ok(pointInPolygon(leaf, into.vertices), `${name}: ${entry.id} leaf in its room`);
      assert.ok(!pointInPolygon(leaf, other.vertices), `${name}: ${entry.id} not in the other`);
    }
  }
});

test('Front: the door as seen from inside each room, as its row reads', () => {
  const other = { left: 'right', right: 'left', inward: 'outward', outward: 'inward' };
  for (const [hinge, swing] of COMBOS) {
    const p = plan(hinge, swing);
    const door = p.wall.doors[0];
    const seen = p.floor.rooms.map((room) => {
      const face = room.faces.find((entry) => entry.wallId === p.wall.id);
      const view = buildingPlanFrontView(p.floor, face.id);
      return view.openings.find((entry) => entry.subjectId === door.id)?.swing;
    });
    assert.deepEqual(
      seen,
      [
        { hinge, toward: swing === 'inward' },
        { hinge: other[hinge], toward: swing === 'outward' },
      ],
      `${hinge}/${swing}`
    );
  }
});

test("the canvas's flipDoor flips one value, the same from either room's entry", async () => {
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => {
      record = next;
      return true;
    },
  });
  const stored = () => {
    const door = controller.session
      .getSnapshot()
      .floors[0].walls.find((wall) => wall.autoLabel === 'W3.1').doors[0];
    return [picked(door.values.door_hinge_side), picked(door.values.door_swing)];
  };
  const [bedroom, room2] = controller
    .getSnapshot()
    .doors.filter((entry) => entry.subjectId === controller.getSnapshot().doors[0].subjectId)
    .sort(
      (a, b) =>
        controller.getSnapshot().rooms.findIndex((r) => r.id === a.roomId) -
        controller.getSnapshot().rooms.findIndex((r) => r.id === b.roomId)
    );
  assert.deepEqual(stored(), ['right', 'inward']);
  assert.ok(await controller.flipDoor(room2.id, 'hinge'));
  assert.deepEqual(stored(), ['left', 'inward']);
  assert.ok(await controller.flipDoor(bedroom.id, 'hinge'));
  assert.deepEqual(stored(), ['right', 'inward']);
  assert.ok(await controller.flipDoor(room2.id, 'swing'));
  assert.deepEqual(stored(), ['right', 'outward']);
  assert.equal(await controller.flipDoor(bedroom.id, 'width'), null);
  assert.equal(await controller.flipDoor('no-such-door', 'hinge'), null);
});

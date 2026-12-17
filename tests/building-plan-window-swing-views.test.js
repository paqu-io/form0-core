import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingPlanCanvasController } from '../src/index.js';
import { buildingPlanCanvasSnapshot } from '../src/building-plan/canvas-controller.js';
import { buildingPlanFrontView } from '../src/building-plan/front-view.js';
import { at, pointInPolygon, segmentFrame } from '../src/building-plan/geometry.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { choice, picked, withSharedWindow } from './helpers/building-plan-window-swing-fixture.js';

// Windows, the views (aligned 2026-12-17, as door swing's web unit A): the canvas's window entry
// (one per room side, drawn along that room's direction) gets `swing`: `hinge` at the drawn
// window's `start` or `end` (null on a double casement, hinged at both jambs), `side` 1 along the
// drawn axis's perpendicular (-u.y, u.x), and `sashes`; Front's window, seen from inside the
// room: `hinge` left or right (null on a double), `toward` the viewer or not, `sashes`.
// `flipWindow` flips one value, the same from either room; a double casement's hinge doesn't flip.

const COMBOS = [
  ['single_casement', 'left', 'inward'],
  ['single_casement', 'right', 'inward'],
  ['single_casement', 'left', 'outward'],
  ['single_casement', 'right', 'outward'],
  ['double_casement', 'right', 'inward'],
  ['double_casement', 'right', 'outward'],
];

/** The fixture's window with `type`, `hinge` and `swing` (stored terms), and its record. */
function plan(type, hinge, swing) {
  const f = createBuildingPlanExample();
  const { session, wall, record } = withSharedWindow(f, {
    window_type: choice(type),
    window_hinge_side: choice(hinge),
    window_swing: choice(swing),
  });
  const snapshot = session.getSnapshot();
  const floor = snapshot.floors[0];
  return { f, snapshot, floor, wall: floor.walls.find((entry) => entry.id === wall.id), record };
}

const near = (a, b) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;

test("the canvas: each room's entry of the window draws the same sashes, into the room it opens to", () => {
  for (const [type, hinge, swing] of COMBOS) {
    const name = `${type}/${hinge}/${swing}`;
    const p = plan(type, hinge, swing);
    const window = p.wall.windows[0];
    const canvas = buildingPlanCanvasSnapshot({
      meta: p.f.meta,
      record: p.record,
      plan: p.snapshot,
      gridSize: 1,
    });
    const entries = canvas.windows.filter((entry) => entry.subjectId === window.id);
    assert.equal(entries.length, 2, name);
    const double = type === 'double_casement';
    const frame = segmentFrame(p.wall.segments[0].start, p.wall.segments[0].end);
    const [bedroom, room2] = p.floor.rooms;
    const into = swing === 'inward' ? bedroom : room2;
    const other = swing === 'inward' ? room2 : bedroom;
    for (const entry of entries) {
      const wall = canvas.walls.find((item) => item.id === entry.wallId);
      const [a, b] = wall.axisPoints.slice(entry.segmentIndex, entry.segmentIndex + 2);
      const along = (ratio) => ({ x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio });
      const start = along(entry.startRatio);
      const end = along(entry.endRatio);
      const size = Math.hypot(end.x - start.x, end.y - start.y);
      const perpendicular = { x: -(end.y - start.y) / size, y: (end.x - start.x) / size };
      assert.ok(entry.swing, `${name}: ${entry.id} has a swing`);
      assert.equal(entry.swing.sashes, double ? 2 : 1, name);
      if (double) assert.equal(entry.swing.hinge, null, name);
      else {
        const hingeAt = at(frame, hinge === 'left' ? window.offset : window.offset + window.width);
        assert.ok(near(entry.swing.hinge === 'start' ? start : end, hingeAt), `${name}: hinge`);
      }
      const reach = wall.thickness / 2 + window.width / 4;
      for (const pivot of double ? [start, end] : [entry.swing.hinge === 'start' ? start : end]) {
        const sash = {
          x: pivot.x + perpendicular.x * entry.swing.side * reach,
          y: pivot.y + perpendicular.y * entry.swing.side * reach,
        };
        assert.ok(pointInPolygon(sash, into.vertices), `${name}: ${entry.id} sash in its room`);
        assert.ok(!pointInPolygon(sash, other.vertices), `${name}: ${entry.id} not in the other`);
      }
    }
  }
});

test('Front: the window as seen from inside each room, as its row reads', () => {
  const otherHand = { left: 'right', right: 'left' };
  for (const [type, hinge, swing] of COMBOS) {
    const p = plan(type, hinge, swing);
    const window = p.wall.windows[0];
    const seen = p.floor.rooms.map((room) => {
      const face = room.faces.find((entry) => entry.wallId === p.wall.id);
      const view = buildingPlanFrontView(p.floor, face.id);
      return view.openings.find((entry) => entry.subjectId === window.id)?.swing;
    });
    const double = type === 'double_casement';
    assert.deepEqual(
      seen,
      [
        { hinge: double ? null : hinge, toward: swing === 'inward', sashes: double ? 2 : 1 },
        {
          hinge: double ? null : otherHand[hinge],
          toward: swing === 'outward',
          sashes: double ? 2 : 1,
        },
      ],
      `${type}/${hinge}/${swing}`
    );
  }
});

/** A canvas controller on the fixture's window (`values`: its own), with its stored values. */
function controllerFor(values) {
  const f = createBuildingPlanExample();
  const fixture = withSharedWindow(f, values);
  let record = fixture.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => {
      record = next;
      return true;
    },
  });
  const stored = () => {
    const window = controller.session
      .getSnapshot()
      .floors[0].walls.find((wall) => wall.id === fixture.wall.id).windows[0];
    return ['window_type', 'window_hinge_side', 'window_swing'].map((name) =>
      picked(window.values[name])
    );
  };
  const rooms = controller.getSnapshot().rooms.map((room) => room.id);
  const entries = controller
    .getSnapshot()
    .windows.filter((entry) => entry.subjectId === fixture.window)
    .sort((a, b) => rooms.indexOf(a.roomId) - rooms.indexOf(b.roomId));
  return { controller, stored, entries };
}

test("the canvas's flipWindow flips one value, the same from either room's entry", async () => {
  const { controller, stored, entries } = controllerFor();
  const [bedroom, room2] = entries;
  assert.deepEqual(stored(), ['single_casement', 'right', 'inward']);
  assert.ok(await controller.flipWindow(room2.id, 'hinge'));
  assert.deepEqual(stored(), ['single_casement', 'left', 'inward']);
  assert.ok(await controller.flipWindow(bedroom.id, 'swing'));
  assert.deepEqual(stored(), ['single_casement', 'left', 'outward']);
  assert.equal(await controller.flipWindow(bedroom.id, 'width'), null);
  assert.equal(await controller.flipWindow('no-such-window', 'hinge'), null);
});

test("a double casement's hinge doesn't flip (it hinges at both jambs); its side does", async () => {
  const { controller, stored, entries } = controllerFor({
    window_type: choice('double_casement'),
    window_hinge_side: choice('left'),
    window_swing: choice('outward'),
  });
  const [bedroom] = entries;
  assert.equal(await controller.flipWindow(bedroom.id, 'hinge'), null);
  assert.deepEqual(stored(), ['double_casement', 'left', 'outward']);
  assert.ok(await controller.flipWindow(bedroom.id, 'swing'));
  assert.deepEqual(stored(), ['double_casement', 'left', 'inward']);
});

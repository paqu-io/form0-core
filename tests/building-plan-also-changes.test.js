import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { otherRoomsChanged } from '../src/building-plan/changed-rooms.js';
import { alsoChanges } from '../src/building-plan/canvas/also-changes.js';
import { applyLengthEdit, startLengthEdit } from '../src/building-plan/canvas/length-typing.js';
import { planText } from '../src/building-plan/canvas/plan-text.js';
import { BuildingPlanCanvasController } from '../src/index.js';
import { managedCanvas } from './helpers/managed-canvas.js';
import { NoScreen } from './helpers/no-screen.js';

// The small web items, 2 (agreed 2026-12-29): an edit in one room that changes another says so,
// "Kitchen changes too", in the status line and in a phone's panel: while a length is typed and
// once a drag is let go of, until the next press; never worked out while a drag moves. The example:
// the Bedroom 0..5 × 0..3 m, Room 2 (named Bedroom too) under it, 3..8 × 3.2..6.2.

/** The example open on its first room; `said`: what its status line says of other rooms. */
function open({ onePanel = false } = {}) {
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  const view = new NoScreen({ controller, onePanel });
  const told = {};
  for (const name of ['status', 'panel']) view.on(name, (value) => (told[name] = value));
  view.open({ roomId: view.rooms[0].id });
  const at = (x, y) => {
    const point = view.worldToScreen({ x: x * view.gridSize, y: y * view.gridSize });
    return { pointerId: 1, pointerType: 'mouse', button: 0, ...point };
  };
  const said = () => {
    const { noteKey, noteParams } = told.status;
    return noteParams ? planText(noteKey, noteParams) : null;
  };
  return { view, controller, at, said, told };
}

test('the rooms whose outline changed: not the one edited, nor one that got a split point', () => {
  const room = (id, ...points) => ({ id, vertices: points.map(([x, y]) => ({ x, y })) });
  const plan = (...rooms) => ({ floors: [{ id: 'f', rooms }] });
  const at = { floorId: 'f', roomId: 'a' };
  const a = room('a', [0, 0], [5, 0], [5, 3], [0, 3]);
  const b = room('b', [0, 3], [5, 3], [5, 6], [0, 6]);
  const taller = room('a', [0, 0], [5, 0], [5, 2], [0, 2]);
  const before = plan(a, b);
  assert.deepEqual(otherRoomsChanged(before, plan(taller, b), at), []);
  const moved = room('b', [0, 2], [5, 2], [5, 6], [0, 6]);
  assert.deepEqual(otherRoomsChanged(before, plan(taller, moved), at), ['b']);
  assert.deepEqual(otherRoomsChanged(before, plan(taller, moved), { floorId: 'f' }), []);
  // The same outline, a point more on a side, started from another corner.
  const split = room('b', [5, 3], [5, 6], [0, 6], [0, 3], [2, 3]);
  assert.deepEqual(otherRoomsChanged(before, plan(taller, split), at), []);
  // Room c is new: made, not changed.
  assert.deepEqual(otherRoomsChanged(before, plan(taller, b, room('c', [9, 9])), at), []);
});

test('its words: one room, one named as the open one, two, more', () => {
  const view = (changedRooms, ...names) => ({
    controller: { changedRooms, scope: { roomId: 'r0' } },
    rooms: names.map((displayLabel, index) => ({ id: `r${index}`, displayLabel })),
  });
  const said = (...args) => {
    const { key, params } = alsoChanges(view(...args));
    return planText(key, params);
  };
  assert.equal(alsoChanges(view(null, 'Bath')), null);
  assert.equal(said(['r1'], 'Bath', 'Kitchen'), 'Kitchen changes too');
  assert.equal(said(['r1'], 'Bath', 'Bath'), 'another Bath changes too');
  assert.equal(said(['r1', 'r2'], 'Bath', 'Kitchen', 'Hall'), 'Kitchen and Hall change too');
  assert.equal(said(['r1', 'r2'], 'Bath', 'Hall', 'Hall'), '2 other rooms change too');
  assert.equal(said(['r1', 'r2', 'r3'], 'A', 'B', 'C', 'D'), '3 other rooms change too');
});

test('a drag: said at the release, not while it moves; gone at the next press', async () => {
  const { view, controller, at, said } = open();
  let asked = 0;
  const own = controller.otherRoomsChanged;
  controller.otherRoomsChanged = function (...args) {
    asked += 1;
    return own.apply(this, args);
  };
  // The right part of the bottom side, shared with Room 2, moved down.
  view.pointerDown(at(4.85, 3.1));
  for (const y of [3.2, 3.3, 3.4]) {
    view.pointerMove(at(4.85, y));
    view.frame();
    assert.equal(said(), null);
  }
  assert.equal(asked, 0);
  await view.pointerUp(at(4.85, 3.4));
  assert.equal(asked, 1);
  assert.equal(said(), 'another Bedroom changes too');
  view.pointerDown(at(2.5, 1.5));
  assert.equal(said(), null);
  await view.pointerUp(at(2.5, 1.5));
  assert.equal(said(), null);
});

test('a drag that leaves the other room as it is says nothing', async () => {
  const { view, at, said } = open();
  view.pointerDown(at(-0.1, 1.5));
  view.pointerMove(at(-0.4, 1.5));
  view.frame();
  await view.pointerUp(at(-0.4, 1.5));
  assert.equal(said(), null);
});

test('a typed length: said with its preview and once applied', async () => {
  const { view, said } = open();
  view.render();
  // The right side's: its lower corner moves the shared bottom side.
  const pill = view.lengthPills.find(
    ({ dimension: { from, to, ends } }) => ends && Math.abs(from.x - to.x) < 1e-6 && from.x > 90
  );
  startLengthEdit(view, pill);
  assert.equal(said(), null);
  view.lengthEdit.type('3.5');
  view.render();
  assert.equal(said(), 'another Bedroom changes too');
  view.lengthEdit.type('no length');
  view.render();
  assert.equal(said(), null);
  view.lengthEdit.type('3.5');
  await applyLengthEdit(view);
  view.render();
  assert.equal(said(), 'another Bedroom changes too');
});

test("on a phone, in its panel's line", async () => {
  const { view, controller, told } = open({ onePanel: true });
  const line = () => told.panel.hint;
  const before = line();
  controller.changedRooms = [view.rooms[1].id];
  view.render();
  assert.equal(line(), 'another Bedroom changes too');
  controller.clearPreview({ clearIssues: true });
  view.render();
  assert.equal(line(), before);
});

test('a host that gives its record and scope back keeps it; an undo there ends it', async () => {
  const host = managedCanvas();
  host.open(0);
  const controller = host.controller();
  const [floor] = controller.getSnapshot().floors;
  const scope = () => ({ floorId: floor.id, roomId: controller.getSnapshot().rooms[0].id });
  controller.setScope(scope());
  // The part of the bottom side shared with Room 2, 0.4 m down.
  const { gridSize } = controller;
  const wall = controller
    .getSnapshot()
    .walls.find(
      (entry) =>
        entry.roomId === scope().roomId &&
        entry.points.every(({ x, y }) => x > 2.9 * gridSize && y > 2.9 * gridSize)
    );
  const down = wall.points.map(({ x, y }) => ({ x, y: y + 0.4 * gridSize }));
  assert.ok(await controller.updateWall(wall.id, down));
  assert.equal(controller.changedRooms?.length, 1);
  controller.followRecord();
  controller.syncFromState();
  controller.setScope(scope());
  assert.equal(controller.changedRooms?.length, 1);
  host.editor.undo({ scopeId: 'room-entry' });
  controller.followRecord();
  assert.equal(controller.changedRooms, null);
});

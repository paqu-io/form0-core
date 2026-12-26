import assert from 'node:assert/strict';
import test from 'node:test';

import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { PlanView } from '../src/building-plan/canvas/index.js';
import { litWallId, selectedRoomId } from '../src/building-plan/canvas/selected.js';
import { BuildingPlanCanvasController } from '../src/index.js';

// One element is selected on a plan at a time (`view.selection`): its room, and a door's or a
// window's wall, are worked out from it (`canvas/selected.js`).

const ROOM_ENTRY = {
  canMove: true,
  canMoveStructural: true,
  canResize: true,
  canDrawWall: true,
  canDrawColumn: true,
  canDrawBeam: true,
  canDrawDoor: true,
  canDrawWindow: true,
};

/** The example's first room open for editing, a column in it; what `onSelect` is told is kept. */
async function openRoom({ readOnly = false } = {}) {
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  controller.toolbarState = ROOM_ENTRY;
  const view = new PlanView({ controller, readOnly });
  Object.assign(view, { tell() {}, setCursor() {}, holdPointer() {}, releasePointer() {} });
  view.canvas = { width: 0, height: 0 };
  const own = {
    measureText: (text) => ({
      width: String(text).length * 7,
      actualBoundingBoxAscent: 8,
      actualBoundingBoxDescent: 3,
    }),
  };
  view.ctx = new Proxy(own, { get: (target, key) => target[key] ?? (() => {}) });
  const told = [];
  view.onSelect = (picked) => told.push(picked && `${picked.collection}:${picked.entry.id}`);
  view.setSize(900, 700, 1);
  view.start();
  const door = view.doors[0];
  const roomId = door.roomId;
  controller.scope = { roomId };
  const { id: columnId } = await controller.createColumn(roomId, {
    centerU: 0.5,
    centerV: 0.5,
    width: 0.3,
    height: 0.3,
    vertical: 2.5,
  });
  const middleOf = (id) => {
    const { centerU, centerV } = view.columns.find((entry) => entry.id === id);
    const { x, y, width, height } = view.getRoomRect(roomId);
    return { x: x + centerU * width, y: y + centerV * height };
  };
  const doorway = () => view.getOpeningGeometry(view.getOpeningById('door', door.id)).centerPoint;
  const click = async (point) => {
    const at = { pointerId: 1, pointerType: 'mouse', button: 0, ...view.worldToScreen(point) };
    await view.handleMouseDown(at);
    await view.pointerUp(at);
    view.render();
  };
  return { view, controller, door, roomId, columnId, middleOf, doorway, click, told };
}

const at = (collection, id) => ({ collection, id });

test('a door clicked after a column: only the door is selected, and reported', async () => {
  const plan = await openRoom();
  const { view, door, columnId } = plan;
  await plan.click(plan.middleOf(columnId));
  assert.deepEqual(view.selection, at('columns', columnId));
  await plan.click(plan.doorway());
  assert.deepEqual(view.selection, at('doors', door.id));
  assert.deepEqual(plan.told.slice(-2), [`columns:${columnId}`, `doors:${door.id}`]);
  // …and the other way round.
  await plan.click(plan.middleOf(columnId));
  assert.deepEqual(view.selection, at('columns', columnId));
  assert.equal(plan.told.at(-1), `columns:${columnId}`);
});

test('a door clicked lights its wall and its room; the room, its corner and nothing else after', async () => {
  const plan = await openRoom();
  const { view, door, roomId } = plan;
  await plan.click(plan.doorway());
  assert.equal(litWallId(view), door.wallId);
  assert.equal(selectedRoomId(view), roomId);
  assert.equal(view.wallGrip(), null, 'the wall itself has its grip only when it is selected');
  // A press on one of the room's corners is the room's, whatever was selected.
  const { point } = view.controller
    .getSnapshot()
    .corners.find((corner) => corner.roomId === roomId);
  await plan.click(point);
  assert.deepEqual(view.selection, at('rooms', roomId));
  view.clearSelection();
  assert.equal(view.selection, null);
});

test('chosen from a list, a door lights its wall as a click does; one only marked does not', async () => {
  const { view, door, roomId } = await openRoom();
  assert.equal(view.selectElement(at('doors', door.id)), true);
  assert.equal(litWallId(view), door.wallId);
  view.setHighlight(at('doors', door.id));
  assert.deepEqual(view.selection, at('doors', door.id));
  assert.equal(litWallId(view), null);
  view.setHighlight(null);
  assert.deepEqual(view.selection, at('rooms', roomId), 'the mark gone: its room');
  assert.equal(view.selectElement(at('doors', 'none')), false);
});

test('an element that is gone leaves its wall selected, or its room', async () => {
  const { view, controller, door, roomId, columnId } = await openRoom();
  const without = (collection, ...ids) => {
    const snapshot = controller.getSnapshot();
    snapshot[collection] = snapshot[collection].filter((entry) => !ids.includes(entry.id));
    return snapshot;
  };
  const shows = (snapshot) => {
    const read = controller.getSnapshot;
    controller.getSnapshot = () => snapshot;
    controller.emitUpdate();
    controller.getSnapshot = read;
  };
  view.selectElement(at('doors', door.id));
  shows(without('doors', door.id));
  assert.deepEqual(view.selection, at('walls', door.wallId));
  shows(without('walls', door.wallId));
  assert.deepEqual(view.selection, at('rooms', roomId));
  view.selectElement(at('columns', columnId));
  shows(without('columns', columnId));
  assert.deepEqual(view.selection, at('rooms', roomId));
});

test('a plan question sets the selection aside and gives it back', async () => {
  const { view, controller, door } = await openRoom();
  view.selectElement(at('doors', door.id));
  view.openQuestion();
  controller.emitUpdate();
  assert.equal(view.selection, null);
  view.closeQuestion();
  assert.deepEqual(view.selection, at('doors', door.id));
});

test('Split, Rejoin and Pin leave the element’s room selected', async () => {
  const { view, roomId, columnId } = await openRoom();
  for (const tool of ['split', 'rejoin', 'pin']) {
    view.setMode('select');
    view.selectElement(at('columns', columnId));
    view.setMode(tool);
    assert.deepEqual(view.selection, at('rooms', roomId), tool);
  }
});

test('a door or window added to a shared wall is the one of the room it was added in', async () => {
  const { view, controller } = await openRoom();
  // The wall both rooms see, from each side.
  const [one, other] = view.walls.flatMap((wall) =>
    view.walls
      .filter((next) => next.physicalWallId === wall.physicalWallId && next.roomId !== wall.roomId)
      .map((next) => [wall, next])
  )[0];
  const remove = ({ wallId, openingId }) =>
    controller.apply({ type: 'remove_opening', floorId: controller.floorId, wallId, openingId });
  const there = view.doors.find((door) => door.physicalWallId === one.physicalWallId);
  if (there) await remove({ wallId: one.physicalWallId, openingId: there.subjectId });
  for (const wall of [one, other])
    for (const kind of ['door', 'window']) {
      controller.scope = { roomId: wall.roomId };
      view.selectElement(at('walls', wall.id));
      await view.addElement(kind);
      assert.equal(view.selection.collection, `${kind}s`);
      const added = view[`${kind}s`].find((entry) => entry.id === view.selection.id);
      assert.deepEqual([added.wallId, added.roomId], [wall.id, wall.roomId], kind);
      await remove({ wallId: wall.physicalWallId, openingId: added.subjectId });
      assert.equal(view.selection.id, wall.id, 'removed: its wall');
    }
});

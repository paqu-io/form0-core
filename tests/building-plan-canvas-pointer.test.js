import assert from 'node:assert/strict';
import test from 'node:test';

import { show } from './fixtures/building-plan-canvas-shown.js';

// What a frontend learns from a press on the plan and from a double-click, whatever its screen.

test('a double-click opens a room from the building or a floor, and in a room the element', () => {
  const opened = [];
  const { view, controller } = show({ focusRow: (path, target) => opened.push({ path, target }) });
  const asked = (collection, id) => {
    controller.focus(collection, id);
    return opened.pop();
  };
  const { rooms, walls, doors } = controller.getSnapshot();
  const [room] = rooms;
  const ofRoom = { path: room.path, target: { collection: 'rooms', id: room.id } };
  const wall = walls.find((entry) => entry.roomId === room.id);
  const door = doors.find((entry) => entry.roomId === room.id);
  assert.deepEqual(asked('walls', wall.id), ofRoom, 'at the start, the building');
  for (const scope of [null, { floorId: controller.floorId }]) {
    view.open(scope);
    assert.deepEqual(asked('rooms', room.id), ofRoom);
    assert.deepEqual(asked('walls', wall.id), ofRoom);
    assert.deepEqual(asked('doors', door.id), ofRoom);
  }
  view.open({ roomId: room.id });
  const itself = (collection, { id, path }) => ({ path, target: { collection, id } });
  assert.deepEqual(asked('walls', wall.id), itself('walls', wall));
  assert.deepEqual(asked('doors', door.id), itself('doors', door));
  // A host with rules of its own gets the element, as the CLI's and mobile's canvases.
  controller.scope = null;
  assert.deepEqual(asked('doors', door.id), itself('doors', door));
  assert.equal(asked('doors', 'gone'), undefined);
});

test('a press answers what the plan does with it, and one lost gives up only a gesture', async () => {
  const { view, controller } = show();
  const [room] = view.rooms;
  view.open({ floorId: controller.floorId });
  let frame = null;
  Object.assign(view, { nextFrame: (callback) => ((frame = callback), 1), cancelFrame() {} });
  const { x, y, width, height } = room.rect;
  const middle = view.worldToScreen({ x: x + width / 2, y: y + height / 2 });
  const press = (more) => ({ pointerId: 1, pointerType: 'mouse', button: 0, ...middle, ...more });
  assert.equal(view.pointerDown(press()), 'press');
  assert.equal(view.pointerDown(press({ pointerId: 2 })), null, 'one gesture at a time');
  view.pointerMove(press({ x: middle.x + 80 }));
  frame(0);
  assert.ok(view.dragState.moved);
  view.pointerCancel();
  assert.equal(view.dragState, null);
  assert.deepEqual(view.rooms[0].rect, room.rect, 'as it was');
  for (const pan of [{ button: 1 }, { shiftKey: true }]) {
    assert.equal(view.pointerDown(press(pan)), 'pan');
    await view.pointerUp(press(pan));
  }
  // The pointer's end comes after a release too: a refusal stays to be read.
  view.showIssues([{ code: 'x', message: 'Refused.' }]);
  view.pointerCancel();
  assert.equal(view.messages.length, 1);
  // While a question is asked a press only pans.
  view.openQuestion();
  assert.equal(view.pointerDown(press({ button: 2 })), null);
  assert.equal(view.pointerDown(press()), 'pan');
  view.pointerCancel();
  assert.equal(view.pointerDown(press({ pointerId: 3 })), 'pan', 'the lost one is over');
});

test("a finger's tap may wobble; past that it drags, and a mouse drags at once", async () => {
  const { view, controller } = show();
  view.open({ roomId: view.rooms[0].id });
  Object.assign(view, { nextFrame: () => 1, cancelFrame() {} });
  const wall = view.walls.find((entry) => entry.roomId === view.rooms[0].id);
  const [a, b] = view.getRenderedWallPoints(wall);
  const from = view.worldToScreen({ x: a.x + (b.x - a.x) * 0.1, y: a.y + (b.y - a.y) * 0.1 });
  const edits = [];
  controller.updateWall = async (id) => void edits.push(id);
  const gesture = async (pointerType, ...steps) => {
    const at = (by) => ({
      pointerId: 1,
      pointerType,
      button: 0,
      x: from.x + by * 0.6,
      y: from.y + by * 0.8,
    });
    view.pointerDown(at(0));
    let moved = false;
    for (const by of steps) {
      view.pointerMove(at(by));
      view.flushPointerMove();
      moved ||= view.gestureMoved();
    }
    await view.pointerUp(at(steps.at(-1)));
    return moved;
  };
  assert.equal(await gesture('touch', 3, 7, 5), false);
  assert.deepEqual(edits, [], 'a tap edits nothing');
  assert.equal(view.selection.id, wall.id);
  assert.ok(view.insertionMark, 'and marks where it was, as a click');
  // The wall starts from there: a finger hardly past it has not moved it yet.
  assert.equal(await gesture('touch', 5, 9), false);
  assert.deepEqual(edits, []);
  assert.equal(await gesture('touch', 5, 12), true);
  assert.equal(await gesture('touch', 20, 2), true, 'a drag brought back is still a drag');
  assert.equal(await gesture('mouse', 3), true);
  assert.deepEqual(edits, [wall.id, wall.id, wall.id]);
});

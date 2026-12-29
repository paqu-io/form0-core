import assert from 'node:assert/strict';
import test from 'node:test';

import { show } from './fixtures/building-plan-canvas-shown.js';

// Fingers on the plan, whatever the frontend's screen: a tap selects, a drag moves only what is
// selected, else the view, and two fingers zoom.

const finger = ({ x, y }, pointerId = 1) => ({
  pointerId,
  pointerType: 'touch',
  button: 0,
  x,
  y,
});
const by = (point, dx, dy = 0) => ({ x: point.x + dx, y: point.y + dy });
const near = (a, b, message) =>
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6, `${message}: ${JSON.stringify([a, b])}`);

/** The first room open, with its first wall's line on screen; edits are kept instead of made. */
function opened(options) {
  const { view, controller } = show(options);
  view.open({ roomId: view.rooms[0].id });
  Object.assign(view, { nextFrame: () => 1, cancelFrame() {} });
  const room = view.rooms[0];
  const wall = view.walls.find((entry) => entry.roomId === room.id && entry.isBoundary);
  const [a, b] = view.getRenderedWallPoints(wall).map((point) => view.worldToScreen(point));
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const middle = view.worldToScreen({
    x: room.rect.x + room.rect.width / 2,
    y: room.rect.y + room.rect.height / 2,
  });
  // A point `share` along the wall, `inside` pixels into the room.
  const beside = (share, inside = 0) => {
    const n = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
    const side = Math.sign((middle.x - a.x) * n.x + (middle.y - a.y) * n.y);
    const at = { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
    return by(at, n.x * side * inside, n.y * side * inside);
  };
  const edits = [];
  controller.updateWall = async (id, points) => void edits.push({ id, points });
  // A tap long after the one before, or at once (`soon`).
  const tap = async (at, soon = false) => {
    if (!soon) view.lastTap = null;
    view.pointerDown(finger(at));
    await view.pointerUp(finger(at));
  };
  const drag = async (from, ...to) => {
    view.pointerDown(finger(from));
    for (const at of to) {
      view.pointerMove(finger(at));
      view.flushPointerMove();
    }
    await view.pointerUp(finger(to.at(-1)));
  };
  return { view, controller, room, wall, middle, beside, edits, tap, drag };
}

test('a tap takes the nearest thing a fingertip around, and the room in its middle', async () => {
  const { view, room, wall, middle, beside, tap } = opened();
  for (const inside of [0, 10, 20]) {
    view.clearSelection();
    await tap(beside(0.1, inside));
    assert.deepEqual(view.selection, { collection: 'walls', id: wall.id }, `${inside} px inside`);
  }
  await tap(beside(0.1, 30));
  assert.deepEqual(view.selection, { collection: 'rooms', id: room.id });
  await tap(middle);
  assert.deepEqual(view.selection, { collection: 'rooms', id: room.id });
  // A mouse still means exactly what it is on.
  const mouse = { ...finger(beside(0.1, 20)), pointerType: 'mouse' };
  view.pointerDown(mouse);
  await view.pointerUp(mouse);
  assert.deepEqual(view.selection, { collection: 'rooms', id: room.id });
});

test('in a room a few fingers wide the middle is still the room', async () => {
  const { view, room, tap } = opened();
  view.setZoom(48 / Math.min(room.rect.width, room.rect.height));
  const { x, y, width, height } = room.rect;
  delete view.rooms[0]._labelRect;
  await tap(view.worldToScreen({ x: x + width / 2, y: y + height / 2 }));
  assert.equal(view.selection.collection, 'rooms');
});

test('nothing changes until a finger lifts or has moved', () => {
  const { view, middle, beside } = opened();
  const was = view.selection;
  const pan = { ...view.panOffset };
  assert.equal(view.pointerDown(finger(beside(0.1))), 'press');
  view.pointerMove(finger(by(beside(0.1), 4, 5)));
  assert.equal(view.selection, was);
  assert.deepEqual(view.panOffset, pan);
  view.pointerCancel(finger(middle));
  assert.equal(view.touch, null);
  assert.equal(view.selection, was);
});

test('a drag moves the view, unless it starts on what is selected', async () => {
  const { view, wall, beside, edits, tap, drag } = opened();
  const from = beside(0.1);
  const pan = { ...view.panOffset };
  const selected = view.selection;
  await drag(from, by(from, 0, 9), by(from, 0, 49));
  // From where the finger was known to drag: the view doesn't jump there.
  assert.deepEqual(view.panOffset, { x: pan.x, y: pan.y + 40 });
  assert.deepEqual(edits, []);
  assert.equal(view.selection, selected, 'and selects nothing');
  assert.equal(view.isPanning, false);

  view.panOffset = pan;
  await tap(from);
  await drag(from, by(from, 20, 20), by(from, 40, 40));
  assert.deepEqual(view.panOffset, pan);
  assert.deepEqual(
    edits.map(({ id }) => id),
    [wall.id]
  );
  // Beside it the view moves again.
  await drag(beside(0.1, 30), by(beside(0.1, 30), 20, 20), by(beside(0.1, 30), 50, 20));
  assert.equal(edits.length, 1);
  assert.deepEqual(view.panOffset, { x: pan.x + 30, y: pan.y });
});

test('a wall starts from where the finger is known to drag, without a hold or a jump', async () => {
  const { view, beside, edits, tap } = opened();
  const from = beside(0.1);
  await tap(from);
  const { points } = view.walls.find(({ id }) => id === view.selection.id);
  const along = Math.abs(points[1].x - points[0].x) > Math.abs(points[1].y - points[0].y);
  const to = (pixels) => (along ? by(from, 3, pixels) : by(from, pixels, 3));
  const gone = () => {
    const [now, was] = [view.wallDragState.previewPoints[0], points[0]];
    return (along ? now.y - was.y : now.x - was.x) * view.zoomLevel;
  };
  const path = (pointer, pixels) => {
    view.pointerDown({ ...pointer, ...from });
    return pixels.map((at) => {
      view.pointerMove({ ...pointer, ...to(at) });
      view.flushPointerMove();
      return gone();
    });
  };
  // Behind the finger by the 8 px it took to know, across the wall; on the step, a centimetre.
  const step = (view.gridSize / 100) * view.zoomLevel;
  const follows = (pixels, first) => {
    const behind = (8 * first) / Math.hypot(3, first);
    path(finger(from), pixels).forEach((at, index) => {
      const goes = pixels[index] - behind;
      assert.ok(Math.abs(at - goes) <= step / 2 + 1e-6, `${pixels[index]}: ${at}, not ${goes}`);
    });
  };
  follows([9, 12, 15, 20, 30], 9);
  view.pointerCancel();
  // A quick finger's first move is far already.
  follows([30], 30);
  await view.pointerUp(finger(to(30)));
  assert.equal(edits.length, 1);
  assert.deepEqual(path({ ...finger(from), pointerType: 'mouse' }, [5, 12]), [0, 0]);
  view.pointerCancel();
});

test('a handle taken beside its middle stays that far from the finger', () => {
  const { view } = opened();
  const door = view.doors.find((entry) => entry.roomId === view.rooms[0].id);
  view.setZoom(2);
  view.select({ collection: 'doors', id: door.id });
  const { startPoint, endPoint } = view.getOpeningGeometry(door);
  const end = view.worldToScreen(endPoint);
  const start = view.worldToScreen(startPoint);
  const along = Math.hypot(end.x - start.x, end.y - start.y);
  const beyond = by(end, ((end.x - start.x) / along) * 15, ((end.y - start.y) / along) * 15);
  view.pointerDown(finger(beyond));
  view.pointerMove(finger(by(beyond, 9)));
  assert.equal(view.openingDragState.handle, 'end');
  near(view.worldToScreen(view.openingDragState.pointerStart), end, 'pressed on the handle');
  near(view.pendingMove, by(end, 9), 'and moved as the finger is');
  assert.ok(view.isHot(`opening:${door.id}:end`), 'drawn held');
  view.pointerCancel();
  assert.equal(view.openingDragState, null);
});

test('a handle too near the middle to tell apart leaves the drag to move the door', () => {
  const { view } = opened();
  const door = view.doors.find((entry) => entry.roomId === view.rooms[0].id);
  const { startPoint, endPoint } = view.getOpeningGeometry(door);
  const width = Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y);
  view.setZoom(30 / width);
  view.select({ collection: 'doors', id: door.id });
  const end = view.worldToScreen(endPoint);
  view.pointerDown(finger(end));
  view.pointerMove(finger(by(end, 9)));
  assert.equal(view.openingDragState?.handle, 'move');
  view.pointerCancel();
});

test('a floor wider than the screen at the furthest zoom still fits, and is as far as fingers go', async () => {
  const { view } = show();
  view.open({ floorId: view.controller.scope.floorId });
  Object.assign(view, { nextFrame: () => 1, cancelFrame() {} });
  const closest = (from, to) => {
    view.pointerDown(finger({ x: 100 - from, y: 100 }, 1));
    view.pointerDown(finger({ x: 100 + from, y: 100 }, 2));
    view.pointerMove(finger({ x: 100 - to, y: 100 }, 1));
    view.pointerMove(finger({ x: 100 + to, y: 100 }, 2));
    view.pointerCancel();
  };
  closest(90, 1);
  assert.equal(view.zoomLevel, 0.25, 'with room for all of it, the limit');

  view.setSize(200, 400);
  view.fit();
  const fitted = view.zoomLevel;
  assert.ok(fitted < 0.25, `${fitted}`);
  const xs = view.rooms.flatMap(({ rect }) => [rect.x, rect.x + rect.width]);
  const [left, right] = [Math.min(...xs), Math.max(...xs)].map(
    (x) => view.worldToScreen({ x, y: 0 }).x
  );
  assert.ok(left >= 0 && right <= 200, `${left} to ${right}`);
  view.setZoom(1);
  closest(90, 1);
  assert.equal(view.zoomLevel, fitted);
});

test('two fingers move and zoom the view, what is under them staying there', async () => {
  const { view, middle } = opened();
  const selected = view.selection;
  const [a, b] = [by(middle, -40), by(middle, 40)];
  const under = view.getCanvasPoint(finger(middle));
  const zoom = view.zoomLevel;
  assert.equal(view.pointerDown(finger(a, 1)), 'press');
  assert.equal(view.pointerDown(finger(b, 2)), 'pan');
  view.pointerMove(finger(by(middle, -60, 10), 1));
  view.pointerMove(finger(by(middle, 60, 10), 2));
  assert.ok(Math.abs(view.zoomLevel / zoom - 1.5) < 1e-9);
  near(view.worldToScreen(under), by(middle, 0, 10), 'the middle of the fingers');
  // One lifts: the other moves the view on, from where it is.
  const pan = { ...view.panOffset };
  await view.pointerUp(finger(by(middle, 60, 10), 2));
  assert.deepEqual(view.panOffset, pan);
  view.pointerMove(finger(by(middle, -50, 10), 1));
  assert.deepEqual(view.panOffset, { x: pan.x + 10, y: pan.y });
  await view.pointerUp(finger(by(middle, -50, 10), 1));
  assert.equal(view.touch, null);
  assert.equal(view.isPanning, false);
  assert.equal(view.selection, selected, 'and none of it was a tap');
});

test('another finger on a wall dragged for a while changes nothing', async () => {
  const { view, wall, beside, edits, tap } = opened();
  const from = beside(0.1);
  await tap(from);
  const pan = { ...view.panOffset };
  view.pointerDown(finger(from, 1));
  view.pointerMove(finger(by(from, 20, 20), 1));
  view.touch.since -= 1000;
  view.pointerDown(finger(by(from, 90, 90), 2));
  view.pointerMove(finger(by(from, 190, 90), 2));
  assert.deepEqual(view.panOffset, pan);
  view.pointerMove(finger(by(from, 40, 40), 1));
  await view.pointerUp(finger(by(from, 40, 40), 1));
  assert.deepEqual(
    edits.map(({ id }) => id),
    [wall.id]
  );
  // The one left does nothing until it lifts.
  view.pointerMove(finger(by(from, 10, 10), 2));
  assert.deepEqual(view.panOffset, pan);
  await view.pointerUp(finger(by(from, 10, 10), 2));
  assert.equal(view.touch, null);
});

test('two fingers that land one after the other zoom, even on what is selected', async () => {
  const { view, beside, edits, tap } = opened();
  const from = beside(0.1);
  await tap(from);
  const zoom = view.zoomLevel;
  view.pointerDown(finger(from, 1));
  view.pointerMove(finger(by(from, 12, 0), 1));
  assert.ok(view.wallDragState, 'the first one took the wall');
  assert.equal(view.pointerDown(finger(by(from, 112, 0), 2)), 'pan');
  assert.equal(view.wallDragState, null);
  view.pointerMove(finger(by(from, 212, 0), 2));
  assert.ok(Math.abs(view.zoomLevel / zoom - 2) < 1e-9, 'zoomed from where both are');
  await view.pointerUp(finger(by(from, 212, 0), 2));
  await view.pointerUp(finger(by(from, 12, 0), 1));
  assert.deepEqual(edits, []);
  assert.equal(view.touch, null);
});

test('fingers zoom in as far as a few steps on a wall, or from where a wheel went', () => {
  const { view, middle } = opened();
  const spread = (from, to) => {
    view.pointerDown(finger(by(middle, -from), 1));
    view.pointerDown(finger(by(middle, from), 2));
    view.pointerMove(finger(by(middle, -to), 1));
    view.pointerMove(finger(by(middle, to), 2));
    view.pointerCancel();
  };
  spread(10, 300);
  assert.equal(view.zoomLevel, 6);
  view.setZoom(9);
  spread(100, 200);
  assert.equal(view.zoomLevel, 9);
  spread(200, 100);
  assert.equal(view.zoomLevel, 4.5);
});

test('a finger the system takes gives up its drag; one that has lifted changes nothing', async () => {
  const { view, beside, edits, tap, drag } = opened();
  const from = beside(0.1);
  await tap(from);
  view.pointerDown(finger(from));
  view.pointerMove(finger(by(from, 30, 30)));
  assert.ok(view.wallDragState);
  view.pointerCancel(finger(from, 9));
  assert.ok(view.wallDragState, "another's");
  view.pointerCancel(finger(from));
  assert.equal(view.wallDragState, null);
  assert.deepEqual(edits, []);
  // A browser says so after each release, the other finger still down.
  view.pointerDown(finger(from, 1));
  view.pointerDown(finger(by(from, 50), 2));
  await view.pointerUp(finger(from, 1));
  view.pointerCancel(finger(from, 1));
  const pan = { ...view.panOffset };
  view.pointerMove(finger(by(from, 60), 2));
  assert.deepEqual(view.panOffset, { x: pan.x + 10, y: pan.y });
  view.pointerCancel();
  assert.equal(view.touch, null);
  await drag(from, by(from, 20, 20));
  assert.equal(edits.length, 1, 'and the next drag is as any');
});

test("Esc gives up a finger's drag, the finger still down", async () => {
  const { view, beside, edits, tap } = opened();
  const from = beside(0.1);
  await tap(from);
  view.pointerDown(finger(from));
  view.pointerMove(finger(by(from, 30, 30)));
  assert.equal(view.escapeKey(), true);
  view.pointerMove(finger(by(from, 60, 60)));
  await view.pointerUp(finger(by(from, 60, 60)));
  assert.equal(view.wallDragState, null);
  assert.deepEqual(edits, []);
});

test('a tool takes a tap beside a wall as on it; a drag draws, or moves the view', async () => {
  const { view, room, wall, beside, middle, tap, drag } = opened();
  const placed = [];
  view.placeOpening = async (type, hit) => void placed.push([type, hit.wall.id]);
  const pan = { ...view.panOffset };
  view.setTool('draw-door');
  await tap(beside(0.1, 20));
  assert.deepEqual(placed, [['door', wall.id]]);
  await drag(middle, by(middle, 0, 20), by(middle, 0, 50));
  assert.equal(placed.length, 1);
  near(view.panOffset, by(pan, 0, 30), 'the door tool draws nothing by a drag');
  view.panOffset = pan;
  view.setTool('draw-wall');
  view.pointerDown(finger(middle));
  view.pointerMove(finger(by(middle, 0, 40)));
  view.flushPointerMove();
  assert.equal(view.wallDraft.roomId, room.id, 'the drawing tool draws');
  assert.deepEqual(view.panOffset, pan);
  view.pointerCancel();
  assert.equal(view.wallDraft, null);
});

test('a plan only looked at still moves under a finger, and opens what a tap is near', async () => {
  const { view, wall, beside, drag, tap } = opened();
  view.setOptions({ readOnly: true, lockedSelection: true });
  const from = beside(0.1, 18);
  await tap(from);
  assert.deepEqual(view.pick, { collection: 'walls', id: wall.id });
  const pan = { ...view.panOffset };
  await drag(from, by(from, 0, 20), by(from, 0, 60));
  assert.equal(view.panOffset.y, pan.y + 40);
  // While a question is asked the view moves at once, and a tap picks nothing.
  view.setOptions({ readOnly: false });
  view.openQuestion();
  assert.equal(view.pointerDown(finger(from)), 'pan');
  view.pointerMove(finger(by(from, 3)));
  assert.equal(view.panOffset.x, pan.x + 3);
  await view.pointerUp(finger(by(from, 3)));
  assert.equal(view.selection, null);
});

test('two taps in one place open its row, as a double-click does; two places are two taps', async () => {
  const asked = [];
  const { view, middle, beside, tap } = opened({
    focusRow: (path, { collection }) => asked.push([collection, path.length]),
  });
  await tap(beside(0.1));
  await tap(middle, true);
  assert.deepEqual(asked, [], 'one tap each');
  assert.equal(view.selection.collection, 'rooms');
  await tap(beside(0.1), true);
  await tap(beside(0.1, 6), true);
  assert.deepEqual(asked, [['walls', 3]]);
  assert.equal(view.selection.collection, 'walls');
  await tap(beside(0.1), true);
  assert.equal(asked.length, 1, 'a third tap starts anew');
});

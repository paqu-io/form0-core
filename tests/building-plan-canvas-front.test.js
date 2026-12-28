import assert from 'node:assert/strict';
import test from 'node:test';

import { hear, show } from './fixtures/building-plan-canvas-shown.js';

// Front in the plan's view, for a frontend that has it draw there (a phone): where there is Front,
// the walls it steps through, what fingers do on it, and what waits meanwhile. Around the example's
// first room: W1, W2, W3.1 with the shared door, W3 and W4.

const PHONE = {
  margin: { left: 14, right: 20, top: 116, bottom: 240 },
  lengths: true,
  heights: 'left',
  map: { left: 12, bottom: 66 },
};
const [WIDTH, HEIGHT] = [390, 650];

/** A phone's view, its frames run by hand: `frames(ms)`. */
function phone(viewOptions = {}, { still = true } = {}) {
  const { view, controller } = show({}, { onePanel: true, ...viewOptions });
  const waiting = new Map();
  let [last, now] = [0, 0];
  Object.assign(view, {
    nextFrame: (callback) => (waiting.set(++last, callback), last),
    cancelFrame: (frame) => waiting.delete(frame),
    lessMotion: () => still,
  });
  const frames = (ms) => {
    for (const end = now + ms; now < end; ) {
      now += 10;
      const due = [...waiting.values()];
      waiting.clear();
      due.forEach((callback) => callback(now));
    }
  };
  view.setSize(WIDTH, HEIGHT, 1);
  view.setFrontLayout(PHONE);
  const room = view.rooms[0].id;
  const walls = view.walls.filter((wall) => wall.roomId === room);
  const openRoom = () => view.open({ roomId: room });
  const finger = (x, y, pointerId = 1) => ({ pointerId, pointerType: 'touch', button: 0, x, y });
  const tap = async (x, y) => {
    view.pointerDown(finger(x, y));
    await view.pointerUp(finger(x, y));
  };
  const swipe = async (by, y = 300) => {
    view.pointerDown(finger(200, y));
    for (const share of [0.1, 0.5, 1]) view.pointerMove(finger(200 + by * share, y));
    await view.pointerUp(finger(200 + by, y));
  };
  // The middle of a part of the wall drawn, on the screen.
  const middleOf = (list, name) => {
    const part = view.front.shapes[list].find((one) => !name || one.name === name);
    return [part.x + part.w / 2, part.y + part.h / 2];
  };
  return { view, controller, room, walls, openRoom, finger, frames, tap, swipe, middleOf };
}

const told = (view, name) => {
  const { heard, stop } = hear(view, name);
  stop();
  return heard[0];
};
const front = (view) => told(view, 'front');
const labels = (view, times, by = 1) =>
  Array.from({ length: times }, () => (view.stepFront(by), front(view).wall));

test('a room, a wall and what is on a wall have Front; the building, a floor and a column don’t', () => {
  const { view, controller, room, walls, openRoom } = phone();
  assert.equal(front(view).available, false);
  assert.equal(view.showFront(), false);
  view.open({ floorId: controller.getActiveFloor().id });
  assert.equal(front(view).available, false);
  openRoom();
  assert.deepEqual(front(view), { available: true, shown: false, wall: '', index: 0, total: 0 });
  view.setFocus({ collection: 'columns', id: 'any' });
  assert.equal(front(view).available, false);
  view.setFocus({ collection: 'walls', id: walls[2].id });
  assert.equal(view.showFront(), true);
  assert.deepEqual(front(view), { available: true, shown: true, wall: 'W3', index: 1, total: 1 });
  view.stepFront(1);
  assert.equal(front(view).wall, 'W3', 'a wall’s entry shows its own');
  const door = view.doors.find((one) => one.roomId === room);
  view.setFocus({ collection: 'doors', id: door.id });
  assert.equal(front(view).wall, 'W3.1', 'a door’s, the wall it is on');
  const [own] = view.front.shapes.openings;
  assert.equal(own.subject, true);
});

test('a room’s walls, one after the other and around, each selected on the plan', () => {
  const { view, openRoom } = phone();
  openRoom();
  view.showFront();
  assert.deepEqual(front(view), { available: true, shown: true, wall: 'W1', index: 1, total: 5 });
  assert.deepEqual(labels(view, 5), ['W2', 'W3.1', 'W3', 'W4', 'W1']);
  assert.deepEqual(labels(view, 3, -1), ['W4', 'W3', 'W3.1']);
  assert.equal(view.selection.id, view.walls.find((wall) => wall.index === 3).id);
  view.showPlan();
  assert.equal(front(view).shown, false);
  assert.equal(told(view, 'panel').title, 'W3.1', 'back on the plan it is the one selected');
});

test('it starts at the wall selected, or at the one what is selected is on', () => {
  const { view, room, walls, openRoom } = phone();
  openRoom();
  view.select({ collection: 'walls', id: walls[1].id });
  view.showFront();
  assert.equal(front(view).wall, 'W2');
  view.showPlan();
  const door = view.doors.find((one) => one.roomId === room);
  view.select({ collection: 'doors', id: door.id });
  view.showFront();
  assert.equal(front(view).wall, 'W3.1');
  assert.equal(view.selection.id, door.id, 'still the door');
});

test('nothing is edited on it: the tools wait, Details stays, what was typed is given up', () => {
  const { view, openRoom, walls } = phone();
  openRoom();
  view.setTool('split');
  view.showFront();
  assert.equal(told(view, 'tool'), 'select');
  view.setTool('draw-wall');
  assert.equal(told(view, 'tool'), 'select');
  const enabled = () =>
    told(view, 'panel')
      .actions.filter(({ disabled }) => !disabled)
      .map(({ id }) => id);
  assert.deepEqual(enabled(), ['details']);
  view.select({ collection: 'walls', id: walls[0].id });
  assert.deepEqual(enabled(), ['details']);
  view.showPlan();
  assert.ok(enabled().includes('split'));
});

test('a tap picks what it means, off the wall nothing; two taps open it', async () => {
  const opened = [];
  const { view, controller, openRoom, tap, middleOf, room } = phone();
  controller.focusRow = (path, element) => opened.push(element);
  openRoom();
  view.showFront();
  labels(view, 2);
  const [x, y] = middleOf('openings');
  await tap(x, y);
  const door = view.doors.find((one) => one.roomId === room);
  assert.equal(view.selection.id, door.id);
  assert.equal(told(view, 'panel').title, 'Shared door');
  assert.deepEqual(opened, []);
  await tap(x, y);
  assert.deepEqual(opened, [{ collection: 'doors', id: door.id }]);
  await tap(200, 20);
  assert.equal(told(view, 'panel').title, 'Bedroom', 'nothing selected: the room');
  // The wall's bare part, then a wall of the small map: the one along its bottom.
  const [piece] = view.front.shapes.pieces;
  await tap(piece.x + 4, piece.y + 4);
  assert.equal(told(view, 'panel').title, 'W3.1');
  await tap(12 + 68, HEIGHT - 66 - 8);
  assert.notEqual(front(view).wall, 'W3.1');
  assert.equal(told(view, 'panel').title, front(view).wall);
});

test('a finger drawn sideways brings the next wall, a little one doesn’t', async () => {
  const { view, openRoom, swipe } = phone();
  openRoom();
  view.showFront();
  await swipe(-200);
  assert.equal(front(view).wall, 'W2');
  await swipe(200);
  assert.equal(front(view).wall, 'W1');
  // Slowly, a short way.
  const { now } = Date;
  let time = 0;
  Date.now = () => (time += 400);
  await swipe(-60);
  Date.now = now;
  assert.equal(front(view).wall, 'W1');
  assert.equal(view.front.slide, 0);
});

test('before the view has a size, the next wall is there at once', () => {
  const { view, openRoom } = phone({}, { still: false });
  openRoom();
  view.showFront();
  view.setSize(0, 0, 1);
  view.stepFront(1);
  assert.equal(front(view).wall, 'W2');
});

test('the next wall slides in beside this one, and is there at once if another is asked', () => {
  const { view, openRoom, frames } = phone({}, { still: false });
  openRoom();
  view.showFront();
  const drawn = [];
  const { drawFrontWall } = view;
  view.drawFrontWall = (data, aside) => {
    drawn.push([data.pieces.find((piece) => piece.shown).label, Math.round(aside)]);
    return drawFrontWall.call(view, data, aside);
  };
  view.stepFront(1);
  frames(50);
  const [next, own] = drawn.slice(-2);
  assert.deepEqual([next[0], own[0]], ['W2', 'W1']);
  assert.ok(own[1] < 0 && own[1] > -WIDTH);
  assert.equal(next[1], own[1] + WIDTH);
  view.stepFront(1);
  assert.equal(front(view).wall, 'W2');
  frames(400);
  assert.equal(front(view).wall, 'W3.1');
  assert.deepEqual(drawn.at(-1), ['W3.1', 0]);
});

test('two fingers zoom it, one moves it then, and near the fit it goes back to it', async () => {
  const { view, openRoom, finger, swipe } = phone();
  openRoom();
  const plan = { zoom: view.zoomLevel, pan: { ...view.panOffset } };
  view.showFront();
  assert.equal(told(view, 'zoom'), 1);
  const pinch = async (from, to) => {
    view.pointerDown(finger(200 - from, 300, 1));
    view.pointerDown(finger(200 + from, 300, 2));
    view.pointerMove(finger(200 - to, 300, 1));
    view.pointerMove(finger(200 + to, 300, 2));
    await view.pointerUp(finger(200 - to, 300, 1));
    await view.pointerUp(finger(200 + to, 300, 2));
  };
  const under = () => (200 - view.front.place.left) / view.front.place.scale;
  const before = under();
  await pinch(40, 80);
  assert.ok(Math.abs(view.front.camera.zoom - 2) < 1e-9);
  assert.ok(Math.abs(under() - before) < 1e-9, 'what was between the fingers still is');
  await swipe(-100);
  assert.equal(front(view).wall, 'W1', 'zoomed in, a drag moves it');
  view.stepFront(1);
  assert.deepEqual([front(view).wall, view.front.camera.zoom], ['W2', 2], 'the zoom is kept');
  assert.equal(view.front.camera.pan.x, 0);
  await pinch(80, 36);
  assert.deepEqual(view.front.camera, { zoom: 1, pan: { x: 0, y: 0 } });
  view.zoomIn();
  assert.equal(told(view, 'zoom'), 1.25);
  view.fit();
  assert.equal(told(view, 'zoom'), 1);
  view.showPlan();
  assert.deepEqual({ zoom: view.zoomLevel, pan: { ...view.panOffset } }, plan, 'the plan’s own');
});

test('a plan question takes the plan, and Front is back after it', () => {
  const { view, openRoom } = phone();
  openRoom();
  view.showFront();
  view.openQuestion();
  assert.equal(front(view).shown, false);
  view.closeQuestion();
  assert.equal(front(view).shown, true);
});

test('an issue’s element is selected on Front when it shows it, else on the plan', () => {
  const { view, room, walls, openRoom } = phone();
  openRoom();
  view.showFront();
  assert.equal(view.selectRow(walls[0].path, { look: true }), true);
  assert.equal(front(view).shown, true);
  const door = view.doors.find((one) => one.roomId === room);
  assert.equal(view.selectRow(door.path, { look: true }), true);
  assert.equal(front(view).shown, false);
  assert.equal(view.selection.id, door.id);
});

test('covered or laid out otherwise, the wall glides to its new place', () => {
  const { view, openRoom, frames } = phone({}, { still: false });
  openRoom();
  view.showFront();
  const { scale, floor } = view.front.place;
  view.cover(430);
  view.setFrontLayout({
    margin: { left: 20, right: 20, top: 20, bottom: 14 },
    lengths: false,
    map: null,
  });
  view.render();
  assert.deepEqual([view.front.place.scale, view.front.place.floor], [scale, floor]);
  frames(400);
  assert.ok(view.front.place.floor <= HEIGHT - 430 - 14 + 0.01);
  assert.equal(view.front.glide, null);
  view.cover(0);
  view.setFrontLayout(PHONE);
  frames(400);
  assert.ok(Math.abs(view.front.place.scale - scale) < 1e-9);
});

test('another room open, or its entry closed: Front is off, and its layout stays', () => {
  const { view, openRoom } = phone();
  openRoom();
  view.showFront();
  view.stepFront(1);
  view.open({ roomId: view.rooms[1].id });
  assert.deepEqual(front(view), { available: true, shown: false, wall: '', index: 0, total: 0 });
  view.showFront();
  assert.equal(front(view).wall, 'W3.1');
  assert.equal(view.front.layout.heights, 'left');
  view.destroy();
});

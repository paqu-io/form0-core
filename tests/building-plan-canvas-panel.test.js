import assert from 'node:assert/strict';
import test from 'node:test';

import { buildingPlanEntryElement, ownsBuildingPlanHistory } from '../src/building-plan/browser.js';
import { hear, show } from './fixtures/building-plan-canvas-shown.js';

// One panel for the tools and what is selected, as on a phone: what it says, what it offers, and
// what of the plan stays in sight over it.

const finger = ({ x, y }, pointerId = 1) => ({
  pointerId,
  pointerType: 'touch',
  button: 0,
  x,
  y,
});

function phone(viewOptions = {}) {
  const { view, controller } = show({}, { onePanel: true, ...viewOptions });
  Object.assign(view, { nextFrame: () => 1, cancelFrame() {}, lessMotion: () => true });
  const { id: roomId } = view.rooms[0];
  const openFloor = () => view.open({ floorId: controller.getActiveFloor().id });
  const openRoom = () => view.open({ roomId });
  const tap = async (at) => {
    view.pointerDown(finger(at));
    await view.pointerUp(finger(at));
  };
  const drag = async (from, to) => {
    view.pointerDown(finger(from));
    for (const share of [0.5, 1])
      view.pointerMove(
        finger({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share })
      );
    view.flushPointerMove();
    await view.pointerUp(finger(to));
  };
  // Where a share of the open room's box is on screen.
  const inRoom = (u, v) => {
    const { rect } = view.rooms[0];
    return view.worldToScreen({ x: rect.x + rect.width * u, y: rect.y + rect.height * v });
  };
  return { view, controller, roomId, openFloor, openRoom, tap, drag, inRoom };
}

// What the panel says and offers now.
const panel = (view) => {
  let now;
  view.on('panel', (value) => (now = value))();
  return now;
};
const ids = (view) => panel(view).actions.map(({ id }) => id);
const allowed = (view) =>
  panel(view)
    .actions.filter(({ disabled }) => !disabled)
    .map(({ id }) => id);

test('a floor offers its tools until a room is tapped, and an update selects none', async () => {
  const { view, controller, openFloor, tap, inRoom, roomId } = phone();
  openFloor();
  assert.equal(view.selection, null);
  assert.deepEqual(ids(view), ['select', 'room', 'wall', 'column', 'beam', 'details']);
  assert.deepEqual(allowed(view), ['select', 'room', 'details']);
  assert.equal(panel(view).actions[0].on, true);
  controller.emitUpdate();
  assert.equal(view.selection, null, 'still the tools after an update');
  const { title, facts, hint } = panel(view);
  assert.equal(title, controller.getActiveFloor().label);
  assert.match(facts.join(' · '), /^2 rooms · \d+\.\d m²$/);
  assert.equal(hint, 'tap a room');

  await tap(inRoom(0.4, 0.4));
  assert.deepEqual(view.selection, { collection: 'rooms', id: roomId });
  assert.deepEqual(allowed(view), ['open', 'remove', 'details']);
  assert.match(panel(view).facts.join(' · '), /^\d+\.\d m² · \d+\.\d\d m around$/);
  assert.equal(panel(view).hint, null);
  assert.equal(view.runAction('open'), false, "the frontend's own");
  view.clearSelection();
  assert.equal(ids(view)[0], 'select');
});

test('with a toolbar and lists around the plan, a room is still selected', () => {
  const { view, controller, roomId } = phone({ onePanel: false });
  view.open({ floorId: controller.getActiveFloor().id });
  controller.emitUpdate();
  assert.deepEqual(view.selection, { collection: 'rooms', id: roomId });
});

test('a room open says what it holds, and an element what can be done to it', async () => {
  const { view, openRoom, roomId } = phone();
  openRoom();
  assert.deepEqual(allowed(view), ['select', 'wall', 'column', 'beam', 'details']);
  assert.equal(panel(view).hint, 'tap a wall, a door or a length');
  const wall = view.walls.find((entry) => entry.roomId === roomId && entry.isBoundary);
  view.select({ collection: 'walls', id: wall.id });
  assert.deepEqual(ids(view), ['door', 'window', 'split', 'pin', 'details']);
  assert.equal(panel(view).title, wall.displayLabel);
  assert.match(panel(view).facts.join(' · '), /^\d+\.\d\d m · 0\.\d\d m thick · \d\.\d\d m high$/);

  view.runAction('pin');
  assert.deepEqual(
    panel(view).actions.find(({ id }) => id === 'unpin'),
    { id: 'unpin', label: 'Unpin', on: true, disabled: false }
  );
  view.runAction('unpin');
  assert.ok(ids(view).includes('pin'));
});

test('what is added or drawn is selected, its tool put away', async () => {
  const { view, openRoom, drag, inRoom } = phone();
  openRoom();
  view.runAction('wall');
  assert.equal(view.mode, 'draw-wall');
  assert.equal(panel(view).actions.find(({ id }) => id === 'wall').on, true);
  assert.match(panel(view).hint, /^Drag to draw/);
  await drag(inRoom(0.4, 0.3), inRoom(0.4, 0.6));
  assert.equal(view.mode, 'select');
  assert.equal(view.selection.collection, 'walls');
  assert.ok(ids(view).includes('remove'), 'a free wall can be removed');

  view.clearSelection();
  view.runAction('column');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(view.selection.collection, 'columns');
  assert.deepEqual(ids(view), ['remove', 'details']);
});

test('nothing is edited in a plan only looked at, but its rooms open', async () => {
  const { view, openFloor, tap, inRoom } = phone({ readOnly: true, lockedSelection: true });
  openFloor();
  assert.deepEqual(allowed(view), ['select', 'details']);
  assert.equal(panel(view).hint, 'tap a room');
  await tap(inRoom(0.4, 0.4));
  assert.deepEqual(allowed(view), ['open', 'details']);
  assert.equal(view.runAction('remove'), false);
});

test("an element of a room, shown from the floor's list of issues: looked at, not edited", () => {
  const { view, openFloor, openRoom } = phone();
  openFloor();
  view.setSize(390, 600);
  const wall = view.walls.find(({ roomId }) => roomId === view.rooms[0].id);
  assert.equal(view.selectRow(wall.path), true);
  assert.deepEqual(view.selection, { collection: 'walls', id: wall.id });
  assert.deepEqual(allowed(view), ['details']);
  openRoom();
  view.selectRow(wall.path);
  assert.ok(allowed(view).includes('door'));
});

test('a row shown from a list: in the middle and large on demand, else the view stays', () => {
  const { view, openRoom } = phone();
  openRoom();
  view.setSize(390, 600);
  view.fit();
  const wall = view.walls.find(({ roomId }) => roomId === view.rooms[0].id);
  const middle = () => {
    const [start, end] = view.getRenderedWallPoints(wall).map((point) => view.worldToScreen(point));
    return { x: Math.round((start.x + end.x) / 2), y: Math.round((start.y + end.y) / 2) };
  };
  const whole = middle();
  view.selectRow(wall.path);
  assert.deepEqual(middle(), whole);
  view.selectRow(wall.path, { look: true });
  assert.deepEqual(middle(), { x: 195, y: 300 });
});

test('split from its wall: typed from the middle, done once, then rejoined at its point', async () => {
  const { view, controller, openRoom, roomId, tap } = phone();
  openRoom();
  const wall = view.walls.find(
    (entry) =>
      entry.roomId === roomId &&
      entry.isBoundary &&
      !entry.doors.length &&
      !entry.windows.length &&
      entry.points.length === 2
  );
  view.select({ collection: 'walls', id: wall.id });
  view.runAction('split');
  const typed = view.typedLength();
  const { displayLabel } = wall;
  assert.equal(typed.title, `Split ${displayLabel}`);
  assert.match(typed.was, /^from one end, of \d+\.\d\d m$/);
  assert.deepEqual([typed.apply, typed.next, typed.unit], ['Split', null, 'm']);
  assert.equal(view.stepBack(), true);
  assert.deepEqual([view.mode, view.typedLength()], ['select', null]);
  assert.deepEqual(view.selection, { collection: 'walls', id: wall.id });

  view.runAction('split');
  view.lengthFieldTyped('1');
  assert.equal(await view.applyTyped(), true);
  assert.equal(view.mode, 'select');
  const cut = view.editingCuts.find((entry) => entry.roomId === roomId && !entry.automatic);
  assert.ok(cut, 'the wall is split');

  await tap(view.worldToScreen(cut.point));
  assert.deepEqual(view.selection, { collection: 'cuts', id: cut.id });
  assert.equal(panel(view).title, 'Split point');
  assert.deepEqual(ids(view), ['rejoin']);
  view.runAction('rejoin');
  await controller.settleFieldUpdates();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(!view.editingCuts.some((entry) => entry.id === cut.id), 'one wall again');
  assert.notEqual(view.selection?.collection, 'cuts');
});

test('a tap beside a length opens it, with what surrounds its field', async () => {
  const { view, openRoom, tap } = phone();
  openRoom();
  view.render();
  const pill = view.lengthPills.find(({ dimension }) => dimension?.ends);
  const centre = view.worldToScreen(pill.centre);
  const { heard } = hear(view, 'lengthField');
  // Just past the pill's edge, across it, on the side of the room's middle.
  const middle = view.worldToScreen({
    x: view.rooms[0].rect.x + view.rooms[0].rect.width / 2,
    y: view.rooms[0].rect.y + view.rooms[0].rect.height / 2,
  });
  const across = { x: -Math.sin(pill.angle), y: Math.cos(pill.angle) };
  const side = Math.sign((middle.x - centre.x) * across.x + (middle.y - centre.y) * across.y);
  const off = pill.height / 2 + 8;
  await tap({ x: centre.x + across.x * side * off, y: centre.y + across.y * side * off });
  assert.equal(heard.at(-1)?.key, pill.dimension.key);
  const typed = view.typedLength();
  assert.equal(typed.title, 'Length');
  assert.match(typed.was, /^was \d+\.\d\d m$/);
  assert.deepEqual([typed.apply, typed.next], ['Apply', 'Next length']);
  assert.equal(typed.swap.label, 'Move the other end');
  assert.equal(view.stepBack(), true);
  assert.equal(view.typedLength(), null);
  assert.equal(heard.at(-1), null);
});

// A wall of the open room with nothing on it.
const plainWall = (view, roomId) =>
  view.walls.find(
    (entry) =>
      entry.roomId === roomId &&
      entry.isBoundary &&
      !entry.doors.length &&
      !entry.windows.length &&
      entry.points.length === 2
  );

test('while a split is typed the view moves and zooms; its mark is moved by a drag from it', async () => {
  const { view, openRoom, roomId, tap, drag, inRoom } = phone();
  openRoom();
  const wall = plainWall(view, roomId);
  view.select({ collection: 'walls', id: wall.id });
  view.runAction('split');
  const mark = () => view.worldToScreen(view.splitEdit.point);
  const placed = { ...view.splitEdit.point };
  const pan = { ...view.panOffset };
  const middle = inRoom(0.5, 0.5);
  await drag(middle, { x: middle.x + 60, y: middle.y + 60 });
  assert.notDeepEqual(view.panOffset, pan, 'a drag moves the view');
  assert.deepEqual(view.splitEdit?.point, placed);
  const zoom = view.zoomLevel;
  view.pointerDown(finger(middle, 1));
  view.pointerDown(finger({ x: middle.x + 40, y: middle.y }, 2));
  view.pointerMove(finger({ x: middle.x + 80, y: middle.y }, 2));
  await view.pointerUp(finger({ x: middle.x + 80, y: middle.y }, 2));
  await view.pointerUp(finger(middle, 1));
  assert.ok(view.zoomLevel > zoom, 'two fingers zoom it');
  assert.deepEqual(view.splitEdit?.point, placed);
  await tap(inRoom(0.5, 0.5));
  assert.deepEqual(view.splitEdit?.point, placed, 'and a tap off the walls leaves it');

  const from = mark();
  const [a, b] = wall.points.map((point) => view.worldToScreen(point));
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const [dx, dy] = [((b.x - a.x) / length) * 50, ((b.y - a.y) / length) * 50];
  await drag(from, { x: from.x + dx, y: from.y + dy });
  const moved = mark();
  assert.ok(Math.hypot(moved.x - from.x, moved.y - from.y) > 30, 'dragged along its wall');
  assert.equal(view.typedLength().apply, 'Split');
});

test('while a length is typed a drag moves the view, not the wall selected', async () => {
  const { view, openRoom, roomId, drag } = phone();
  openRoom();
  const wall = plainWall(view, roomId);
  view.select({ collection: 'walls', id: wall.id });
  view.render();
  const pill = view.lengthPills.find(({ dimension }) => dimension?.ends);
  view.pointerDown(finger(view.worldToScreen(pill.centre)));
  await view.pointerUp(finger(view.worldToScreen(pill.centre)));
  assert.ok(view.lengthEdit);
  const [a, b] = wall.points.map((point) => view.worldToScreen(point));
  const from = { x: a.x + (b.x - a.x) * 0.3, y: a.y + (b.y - a.y) * 0.3 };
  const pan = { ...view.panOffset };
  await drag(from, { x: from.x + 50, y: from.y + 50 });
  assert.notDeepEqual(view.panOffset, pan);
  assert.ok(view.lengthEdit, 'still typed');
  assert.deepEqual(plainWall(view, roomId).points, wall.points);
});

test('the length typed is in the middle of what is left, large enough, and so is the next', async () => {
  const { view, openRoom } = phone({ lengthScale: 1.2 });
  view.setSize(412, 760, 1);
  openRoom();
  view.fit();
  const before = { zoom: view.zoomLevel, ...view.panOffset };
  const ends = () => {
    const { dimension } = view.lengthPills.find((one) => one.dimension.key === view.lengthEdit.key);
    return [dimension.from, dimension.to].map((point) => view.worldToScreen(point));
  };
  const looksAtIt = (what) => {
    const [a, b] = ends();
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    assert.ok(Math.hypot(middle.x - 206, middle.y - 150) < 1, `${what}: ${JSON.stringify(middle)}`);
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    assert.ok(long > 60 && long < 412, `${what}: ${long} px long`);
  };
  const [first] = view.lengthPills.filter(({ dimension }) => dimension?.ends);
  view.pointerDown(finger(view.worldToScreen(first.centre)));
  await view.pointerUp(finger(view.worldToScreen(first.centre)));
  view.cover(460);
  looksAtIt('the first');
  const key = view.lengthEdit.key;
  view.lengthFieldKey('Tab');
  await new Promise((resolve) => setTimeout(resolve, 20));
  view.render();
  assert.notEqual(view.lengthEdit.key, key);
  looksAtIt('the next');
  // The keyboard a little higher: the same length, looked at again.
  view.cover(460);
  view.stepBack();
  view.cover(0);
  assert.deepEqual({ zoom: view.zoomLevel, ...view.panOffset }, before, 'and back');
});

test('a room drawn by typing: its width, then its depth', async () => {
  const { view, controller, openFloor, tap } = phone();
  openFloor();
  const before = view.rooms.length;
  view.runAction('room');
  const right = Math.max(...view.rooms.map(({ rect }) => rect.x + rect.width));
  const corner = view.worldToScreen({ x: right + 3 * view.gridSize, y: view.rooms[0].rect.y });
  await tap(corner);
  assert.equal(view.typedLength().title, 'Width');
  assert.equal(view.typedLength().swap.label, 'Depth');
  view.lengthFieldTyped('2.4');
  view.swapTyped();
  assert.equal(view.typedLength().title, 'Depth');
  view.lengthFieldTyped('3');
  assert.equal(await view.applyTyped(), true);
  assert.equal(view.rooms.length, before + 1);
  assert.equal(view.mode, 'select');
  assert.equal(view.selection.collection, 'rooms');
  assert.match(panel(view).facts[0], /^7\.2 m²$/);
  assert.equal(controller.canEdit(), true);
});

test('a wall drawn by typing: turned a quarter at a time, no pointer to follow', async () => {
  const { view, openRoom, tap, inRoom } = phone();
  openRoom();
  view.runAction('wall');
  await tap(inRoom(0.3, 0.3));
  assert.equal(view.typedLength().swap.label, 'Turn');
  const { start } = view.drawEdit;
  view.lengthFieldTyped('0.8');
  view.swapTyped();
  const { end } = view.drawEdit;
  assert.ok(Math.abs(end.x - start.x) < 1e-6, 'downwards after one turn');
  assert.ok(Math.abs(end.y - start.y - 0.8 * view.gridSize) < 1e-6);
  view.swapTyped();
  assert.ok(view.drawEdit.end.x < start.x, 'to the left after two');
  assert.equal(await view.applyTyped(), true);
  assert.match(panel(view).facts.join(' · '), /^0\.80 m/);
});

test('a sheet over the plan leaves what is selected in sight, and the view comes back', () => {
  const { view, openRoom, roomId } = phone();
  openRoom();
  const looked = () => ({ zoom: view.zoomLevel, ...view.panOffset });
  const wall = view.walls
    .filter((entry) => entry.roomId === roomId && entry.isBoundary)
    .map((entry) => ({ entry, points: view.getRenderedWallPoints(entry) }))
    .sort((a, b) => b.points[0].y + b.points[1].y - a.points[0].y - a.points[1].y)[0];
  view.select({ collection: 'walls', id: wall.entry.id });
  const at = () => Math.max(...wall.points.map((point) => view.worldToScreen(point).y));
  const before = looked();
  assert.ok(at() > 500, 'the lowest wall, where the sheet comes');
  view.cover(450);
  assert.ok(at() <= 250, `above the sheet: ${at()}`);
  assert.equal(view.zoomLevel, before.zoom, 'no smaller, it fits');
  view.cover(300);
  assert.ok(at() <= 400 && at() > 250, `the least it can, from where it was: ${at()}`);
  view.cover(0);
  assert.deepEqual(looked(), before);

  // Moved by hand meanwhile, it stays there.
  view.cover(450);
  view.panOffset = { x: view.panOffset.x + 40, y: view.panOffset.y };
  const moved = looked();
  view.cover(0);
  assert.deepEqual(looked(), moved);

  // Fit uses what is left.
  view.clearSelection();
  view.cover(400);
  view.fit();
  const bottom = Math.max(...view.rooms[0].vertices.map((point) => view.worldToScreen(point).y));
  assert.ok(bottom <= 300, `fitted above it: ${bottom}`);
});

test('the keyboard put away and back while a split is typed: the plan stays where it is', () => {
  const { view, openRoom, roomId } = phone();
  openRoom();
  const looked = () => ({ zoom: view.zoomLevel, ...view.panOffset });
  const before = looked();
  const wall = view.walls.find((entry) => entry.roomId === roomId && entry.isBoundary);
  view.select({ collection: 'walls', id: wall.id });
  view.runAction('split');
  const height = view.getViewSize().height;
  view.cover(height - 260);
  const typed = looked();
  assert.notDeepEqual(typed, before, 'the wall is brought above the keyboard');
  view.cover(150);
  assert.deepEqual(looked(), typed, 'the keyboard put away');
  view.cover(height - 260);
  assert.deepEqual(looked(), typed, 'and back');
  view.stepBack();
  view.cover(0);
  assert.deepEqual(looked(), before, 'and where it was once the split is dropped');
});

test('a question while the sheet is up: once answered, what mattered is in sight above it again', () => {
  const { view, openRoom } = phone();
  openRoom();
  const looked = () => ({ zoom: view.zoomLevel, ...view.panOffset });
  const before = looked();
  view.cover(450);
  const above = looked();
  assert.notDeepEqual(above, before);
  // The sheet makes way for the question's card, before the question opens or after.
  for (const order of ['cover', 'open']) {
    if (order === 'cover') view.cover(0);
    view.openQuestion();
    if (order === 'open') view.cover(0);
    view.panOffset = { x: view.panOffset.x + 30, y: view.panOffset.y - 60 };
    const during = looked();
    view.cover(450);
    assert.deepEqual(looked(), during, 'the question has the view');
    view.closeQuestion();
    assert.deepEqual(looked(), above, order);
  }
  view.cover(0);
  assert.deepEqual(looked(), before);
});

test('a plan first shown under a raised sheet is fitted again once the sheet is down', () => {
  const { view, openRoom } = phone();
  openRoom();
  const whole = { zoom: view.zoomLevel, ...view.panOffset };
  view.cover(400);
  view.fit();
  assert.ok(view.zoomLevel < whole.zoom);
  view.cover(0);
  assert.deepEqual({ zoom: view.zoomLevel, ...view.panOffset }, whole);
});

test("undo belongs to the entry that made the edit, not to one that didn't", () => {
  const state = { canUndo: true, canRedo: false, undoScopeId: 'room', redoScopeId: null };
  const editor = { getState: () => state };
  assert.equal(ownsBuildingPlanHistory(editor, 'room', 'undo'), true);
  assert.equal(ownsBuildingPlanHistory(editor, 'floor', 'undo'), false);
  assert.equal(ownsBuildingPlanHistory(editor, 'room', 'redo'), false);
});

test("an entry's own element, as the canvas has it", () => {
  const row = { model: { id: 'one' }, faceId: 'face' };
  assert.deepEqual(buildingPlanEntryElement('walls', row), { collection: 'walls', id: 'one' });
  assert.deepEqual(buildingPlanEntryElement('face_doors', row), {
    collection: 'doors',
    id: 'face:one',
  });
  assert.deepEqual(buildingPlanEntryElement('wall_beams', row), {
    collection: 'wallBeams',
    id: 'face:one',
  });
  assert.equal(buildingPlanEntryElement('doors', { model: { id: 'one' } }), null);
  assert.equal(buildingPlanEntryElement('bp_objects', row), null);
  assert.equal(buildingPlanEntryElement('floors', row), null);
});

test('split starts beside a door in the middle of a wall, which a cut may not cross', () => {
  const { view, roomId, openRoom } = phone();
  openRoom();
  const wall = view.walls.find((entry) => entry.roomId === roomId && entry.doors.length === 1);
  // Where Split starts with the wall's door there, as a share of the wall.
  const startsAt = (startRatio, endRatio) => {
    view.select({ collection: 'walls', id: wall.id });
    const door = view.doors.find(({ wallId }) => wallId === wall.id);
    Object.assign(door, { startRatio, endRatio });
    view.runAction('split');
    const { offset, target } = view.splitEdit;
    view.stepBack();
    return Number((offset / target.length).toFixed(6));
  };
  assert.equal(startsAt(0.45, 0.6), 0.45, 'at its nearer side');
  assert.equal(startsAt(0.1, 0.3), 0.5, 'free: in the middle');
});

test("in an element's own entry the panel is about that element, its fields the one thing to do", async () => {
  const { view, openRoom, tap, inRoom } = phone({ readOnly: true });
  openRoom();
  const wall = view.walls.find((entry) => entry.roomId === view.rooms[0].id);
  view.setFocus({ collection: 'walls', id: wall.id });
  assert.equal(panel(view).title, wall.displayLabel);
  assert.match(panel(view).facts.join(' · '), /^\d+\.\d\d m · 0\.\d\d m thick · \d\.\d\d m high$/);
  assert.equal(panel(view).hint, null);
  assert.deepEqual(ids(view), ['details']);
  assert.equal(panel(view).closes, false);
  // Its own row is selected, as its list has it: nothing to let go of.
  view.selection = { collection: 'walls', id: wall.id };
  view.render();
  assert.equal(panel(view).closes, false);
  assert.equal(view.stepBack(), false);
  // Whatever is tapped, and on Front too.
  await tap(inRoom(0.5, 0.5));
  assert.equal(view.showFront(), true);
  assert.equal(panel(view).title, wall.displayLabel);
  assert.deepEqual(ids(view), ['details']);
  // One that is gone from the plan: the room's again.
  view.showPlan();
  view.selection = null;
  view.setFocus({ collection: 'doors', id: 'gone' });
  assert.equal(panel(view).title, view.rooms[0].displayLabel);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import * as stable from '../src/building-plan/canvas/index.js';
import * as internals from '../src/building-plan/canvas/internals.js';
import { BuildingPlanCanvasController, buildingPlanEdits } from '../src/index.js';
import { hear, show } from './fixtures/building-plan-canvas-shown.js';

// What another frontend counts on (`canvas/index.js`): the names, what the view tells and when, and
// what may be edited with a floor or a room open. A name taken out or changed here breaks them.

const { PLAN_REPORTS, PlanView, planText, waitingCommands } = stable;

/** A `PlanView`'s methods. */
const VIEW_NAMES = [
  ...['start', 'destroy', 'open', 'showFloor', 'on', 'setOptions'],
  ...['lengthFieldTyped', 'lengthFieldKey', 'lengthFieldLeft', 'flipOpening'],
  ...['showMessage', 'dismissMessages', 'showIssues', 'showHint'],
  ...['setTool', 'addElement', 'zoomIn', 'zoomOut', 'resetZoom', 'fit'],
  ...['showFront', 'showPlan', 'stepFront', 'setFrontLayout'],
  ...['show3d', 'setScene', 'set3dMargin'],
  ...['select', 'selectRow', 'clearSelection', 'pickElement'],
  ...['setHighlight', 'setFocus', 'setFindingMarkers'],
  ...['setTheme', 'setLayers', 'setPresentation', 'setLabelSettings'],
  ...['openQuestion', 'frameQuestion', 'closeQuestion'],
  ...['pointerDown', 'pointerMove', 'pointerUp', 'pointerCancel', 'pointerLeave', 'doubleClick'],
  ...['wheelZoom', 'dragKey', 'escapeKey', 'setSize'],
];

/** What a frontend's own class gives a view. */
const SCREEN_NAMES = [
  ...['ctx', 'canvas', 'setCursor', 'holdPointer', 'releasePointer'],
  ...['nextFrame', 'cancelFrame', 'lessMotion'],
];

/** What a frontend calls on the plan's controller. */
const CONTROLLER_NAMES = [
  ...['getSnapshot', 'edits', 'followRecord', 'syncFromState'],
  ...['emitUpdate', 'showQuestion', 'clearQuestion'],
];

test('the names a frontend counts on are all there, and documented', () => {
  assert.deepEqual(Object.keys(stable).sort(), [
    'DEFAULT_PLAN_LAYERS',
    'DEFAULT_PLAN_THEME',
    'PLAN_REPORTS',
    'PlanView',
    'formatLength',
    'planFindings',
    'planHidesSome',
    'planIssues',
    'planScene',
    'planShowItems',
    'planText',
    'planTextParts',
    'waitingCommands',
  ]);
  const url = new URL('../src/building-plan/canvas/index.js', import.meta.url);
  const page = readFileSync(url, 'utf8');
  for (const name of VIEW_NAMES) {
    assert.equal(typeof PlanView.prototype[name], 'function', name);
  }
  for (const name of [...VIEW_NAMES, ...SCREEN_NAMES, ...CONTROLLER_NAMES])
    assert.match(page, new RegExp(`\\b${name}\\b`), `${name} in canvas/index.js`);
  for (const name of Object.keys(stable)) assert.equal(internals[name], stable[name], name);
});

test('both addresses are the package’s, and what may be edited comes from core’s', () => {
  const { exports } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(exports['./building-plan/canvas'], './src/building-plan/canvas/index.js');
  assert.equal(
    exports['./building-plan/canvas/internals'],
    './src/building-plan/canvas/internals.js'
  );
  const can = (scope) =>
    Object.entries(buildingPlanEdits(scope))
      .filter(([, on]) => on)
      .map(([name]) => name);
  assert.deepEqual(can(null), []);
  assert.deepEqual(can({ floorId: null, roomId: null }), []);
  assert.deepEqual(can({ floorId: 'f' }), ['canMoveRoom', 'canDrawRoom']);
  assert.deepEqual(can({ floorId: 'f', roomId: 'r' }), [
    ...['canMove', 'canMoveStructural', 'canResize', 'canDrawWall', 'canDrawColumn'],
    ...['canDrawBeam', 'canDrawDoor', 'canDrawWindow'],
  ]);
});

test('every report gives its value at once, then each new one, until stopped', () => {
  const { view } = show();
  for (const name of Object.keys(PLAN_REPORTS)) {
    const { heard, stop } = hear(view, name);
    assert.equal(heard.length, 1, name);
    stop();
  }
  const zoom = hear(view, 'zoom');
  assert.equal(zoom.heard[0], view.zoomLevel, 'the first fit came before the listener');
  view.zoomIn();
  view.zoomIn();
  assert.equal(zoom.heard.length, 3);
  assert.equal(zoom.heard.at(-1), view.zoomLevel);
  zoom.stop();
  view.zoomOut();
  assert.equal(zoom.heard.length, 3);
  assert.throws(() => view.on('zooom', () => {}), /named in PLAN_REPORTS/);
});

test('one function listening twice is told twice, and stopped once at a time', () => {
  const { view } = show();
  const heard = [];
  const listener = (tool) => heard.push(tool);
  const [stop] = [view.on('tool', listener), view.on('tool', listener)];
  view.open({ roomId: view.rooms[0].id });
  heard.length = 0;
  view.setTool('split');
  assert.deepEqual(heard, ['split', 'split']);
  stop();
  view.setTool('select');
  assert.deepEqual(heard, ['split', 'split', 'select']);
});

test('a floor or a room open: its tools, its floor, the rest dimmed; the building only looked at', () => {
  const { view, controller } = show();
  const tools = () =>
    ['draw-room', 'draw-wall', 'draw-beam', 'split', 'rejoin', 'pin'].filter((tool) => {
      view.setTool('select');
      view.setTool(tool);
      return view.mode === tool;
    });
  const floorId = controller.floorId;
  const [room, other] = view.rooms;
  assert.deepEqual(tools(), []);
  view.open({ floorId });
  assert.deepEqual(tools(), ['draw-room']);
  assert.equal(
    view.walls.some((wall) => wall.isDimmed),
    false
  );
  const tool = hear(view, 'tool');
  view.setTool('draw-room');
  // A room alone: its floor is found.
  view.open({ roomId: room.id });
  assert.deepEqual(controller.scope, { floorId, roomId: room.id });
  assert.equal(tool.heard.at(-1), 'select', 'the floor’s tool is left');
  assert.deepEqual(tools(), ['draw-wall', 'draw-beam', 'split', 'rejoin', 'pin']);
  assert.equal(view.rooms.find((entry) => entry.id === room.id).isDimmed, false);
  assert.equal(view.rooms.find((entry) => entry.id === other.id).isDimmed, true);
  assert.ok(view.walls.every((wall) => wall.isDimmed === (wall.roomId !== room.id)));
  // Opened again: the selection and the view stay.
  view.select({ collection: 'walls', id: view.walls[0].id });
  view.zoomIn();
  const zoom = view.zoomLevel;
  view.open({ floorId, roomId: room.id });
  assert.equal(view.selection.collection, 'walls');
  assert.equal(view.zoomLevel, zoom);
  view.open(null);
  assert.deepEqual(tools(), []);
  assert.notEqual(view.zoomLevel, zoom, 'fitted to the building');
});

test('a host with rules of its own opens nothing, and its snapshots carry no dimming', () => {
  const { meta, record } = createBuildingPlanExample();
  const controller = new BuildingPlanCanvasController({
    meta,
    readRecord: () => record,
    writeRecord: () => true,
  });
  assert.equal(controller.scope, null);
  assert.equal(controller.canEdit(), true);
  assert.equal('isDimmed' in controller.getSnapshot().rooms[0], false);
});

test('the selection is told with its room, its row, and the ids core’s operations take', async () => {
  const { view, controller } = show();
  const door = view.doors[0];
  view.open({ roomId: door.roomId });
  const { heard } = hear(view, 'selection');
  view.select({ collection: 'doors', id: door.id });
  view.render();
  assert.deepEqual(heard, [
    null,
    {
      collection: 'doors',
      id: door.id,
      roomId: door.roomId,
      path: door.path,
      wallId: door.physicalWallId,
      openingId: door.subjectId,
    },
  ]);
  await controller.apply({
    type: 'remove_opening',
    floorId: controller.floorId,
    wallId: heard[1].wallId,
    openingId: heard[1].openingId,
  });
  assert.equal(view.doors.length < 2, true);
  assert.equal(heard.at(-1).collection, 'walls', 'the door gone: its wall');
  assert.equal(heard.at(-1).wallId, door.physicalWallId);
  view.select({ collection: 'rooms', id: door.roomId });
  assert.equal(heard.at(-1).roomId, door.roomId);
  view.clearSelection();
  assert.equal(heard.at(-1), null);
});

test('the status, a refusal and the floors, as a frontend shows them', () => {
  const { view, controller } = show();
  const status = hear(view, 'status').heard;
  const messages = hear(view, 'messages').heard;
  const floors = hear(view, 'floors').heard;
  assert.equal(status[0].hintKey, 'plan.status.view');
  view.open({ roomId: view.rooms[0].id });
  assert.equal(status.at(-1).hintKey, 'plan.status.select');
  view.showHint('plan.status.openElsewhere', { room: 'Bedroom' });
  assert.deepEqual(status.at(-1).hintParams, { room: 'Bedroom' });
  assert.notEqual(planText(status.at(-1).hintKey, status.at(-1).hintParams), status.at(-1).hintKey);
  const count = messages.length;
  view.showIssues([
    { code: 'a', message: 'No.' },
    { code: 'b', message: 'Not there.' },
  ]);
  view.showMessage(1);
  assert.deepEqual(messages.slice(count), [
    { messages: ['No.', 'Not there.'], index: 0, codes: ['a'] },
    { messages: ['No.', 'Not there.'], index: 1, codes: ['b'] },
  ]);
  view.dismissMessages();
  assert.deepEqual(messages.at(-1), { messages: [], index: 0, codes: [] });
  // The floors once, though every update of the plan reads them.
  controller.emitUpdate();
  assert.equal(floors.length, 1);
  const [floor] = floors[0].floors;
  assert.deepEqual([floor.id, floor.active], [controller.floorId, true]);
  assert.deepEqual(waitingCommands('walls'), {});
});

test('another floor is shown by its id; with one open, only its own is there to choose', async () => {
  const { view, controller } = show();
  const first = controller.floorId;
  await controller.createFloor({});
  const { heard } = hear(view, 'floors');
  const shown = () => heard.at(-1).floors.map(({ id, active }) => [id, active]);
  const second = heard[0].floors.find((floor) => floor.id !== first)?.id;
  assert.ok(second, 'two floors');
  view.showFloor(second);
  assert.equal(controller.floorId, second);
  assert.deepEqual(new Map(shown()).get(second), true);
  view.showFloor('none');
  assert.equal(controller.floorId, second);
  view.open({ floorId: first });
  assert.deepEqual(shown(), [[first, true]]);
  // One the plan doesn't have yet (a floor being added): all, never none by mistake.
  view.open({ floorId: 'elsewhere' });
  assert.equal(shown().length, 2);
  view.open(null);
  assert.equal(shown().length, 2);
});

test('a length is typed and a door flipped through the view’s own answers', async () => {
  const { view } = show();
  const door = view.doors[0];
  view.open({ roomId: door.roomId });
  const flips = hear(view, 'openingFlips').heard;
  const field = hear(view, 'lengthField').heard;
  view.select({ collection: 'doors', id: door.id });
  assert.equal(flips.at(-1).id, door.id);
  const { side } = view.doors.find((entry) => entry.id === door.id).swing;
  await view.flipOpening('swing');
  assert.equal(view.doors.find((entry) => entry.id === door.id).swing.side, -side);
  view.setOptions({ readOnly: true });
  assert.equal(flips.at(-1), null, 'read only: no buttons');
  view.setOptions({ readOnly: false });
  // A press on the value of one of the room's lengths opens the field.
  const pill = view.lengthPills.find((entry) => entry.dimension.ends);
  assert.ok(pill, 'a length to type');
  const at = { pointerId: 1, pointerType: 'mouse', button: 0, ...view.worldToScreen(pill.centre) };
  view.nextFrame = (callback) => (callback(0), 0);
  view.pointerDown(at);
  await view.pointerUp(at);
  assert.ok(field.at(-1)?.key, 'the field is open');
  view.lengthFieldTyped('9.99');
  assert.equal(field.at(-1).text, '9.99');
  view.lengthFieldKey('Escape');
  assert.equal(field.at(-1), null);
  view.destroy();
});

test('a plan question sets a typed length aside, and it is back once the question goes', async () => {
  // Found 2026-12-30: a typed length core asks about left its field over the question's plan.
  const { view } = show();
  view.nextFrame = (callback) => (callback(0), 0);
  view.lessMotion = () => true;
  view.open({ roomId: view.rooms[0].id });
  const field = hear(view, 'lengthField').heard;
  const press = async (at) => {
    const pointer = { pointerId: 1, pointerType: 'mouse', button: 0, ...view.worldToScreen(at) };
    view.pointerDown(pointer);
    await view.pointerUp(pointer);
  };
  // Whether a length is drawn as the one being typed, without its value.
  const beingTyped = () =>
    view.layLengths(view.planLengths(null)).lines.some(({ editing }) => editing);
  const { centre } = view.lengthPills.find((entry) => entry.dimension.ends);
  await press(centre);
  view.lengthFieldTyped('9.99');
  assert.equal(field.at(-1).text, '9.99');
  assert.equal(beingTyped(), true, 'the field stands for its pill');
  assert.ok(internals.lengthEditMarks(view));

  view.openQuestion();
  assert.equal(field.at(-1), null, 'no field over the question');
  assert.equal(beingTyped(), false, 'the plan says that length again');
  assert.equal(internals.lengthEditMarks(view), null);

  // The previous layout kept: what was typed is there to change.
  view.closeQuestion();
  assert.equal(field.at(-1).text, '9.99');
  assert.equal(beingTyped(), true);
  view.lengthFieldKey('Escape');
  assert.equal(field.at(-1), null);
  view.destroy();
});

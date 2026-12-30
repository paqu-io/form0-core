import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { applySplit, cancelSplit } from '../src/building-plan/canvas/split-typing.js';
import { BuildingPlanCanvasController } from '../src/index.js';
import { NoScreen } from './helpers/no-screen.js';

// The small web items, 3 (agreed 2026-12-29): Split chosen with a wall selected starts on it, the
// mark in its middle and the distance ready to type, as a phone's Split does: select, Split, type,
// Enter. With nothing selected, or a door, it points as before. The example's Bedroom is 0..5 × 0..3
// m; the Shared door stands on its bottom side, W3.1.

function open() {
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  const view = new NoScreen({ controller });
  const [room] = view.rooms;
  view.open({ roomId: room.id });
  const told = {};
  view.on('lengthField', (value) => (told.field = value));
  const wallAt = (x, y) =>
    view.walls.find(
      ({ roomId, points: [a, b] }) =>
        roomId === room.id &&
        Math.abs((a.x + b.x) / 2 - x * view.gridSize) < 1 &&
        Math.abs((a.y + b.y) / 2 - y * view.gridSize) < 1
    );
  return { view, controller, room, told, wallAt };
}

test('a wall selected: the mark in its middle, the field open there; Enter splits it', async () => {
  const { view, room, told, wallAt } = open();
  const top = wallAt(2.5, 0);
  view.select({ collection: 'walls', id: top.id });
  view.setTool('split');
  view.render();
  assert.equal(view.mode, 'split');
  assert.equal(view.splitEdit.target.wallId, top.id);
  assert.equal(told.field.text, '2.50');
  assert.equal(told.field.status, 'ready');
  // The wall isn't left selected (4e hand test): the mark says which.
  assert.deepEqual(view.selection, { collection: 'rooms', id: room.id });
  view.splitEdit.type('1.2');
  await applySplit(view);
  assert.equal(view.splitEdit, null);
  assert.ok(view.editingCuts.some(({ point }) => Math.abs(point.x - 1.2 * view.gridSize) < 1e-6));
  // The tool stays, as after any Split on the web, pointing now.
  assert.equal(view.mode, 'split');
});

test('Esc leaves the mark, not the tool; the tool pressed again doesn’t place it again', () => {
  const { view, told, wallAt } = open();
  view.select({ collection: 'walls', id: wallAt(2.5, 0).id });
  view.setTool('split');
  cancelSplit(view);
  assert.deepEqual([view.mode, view.splitEdit, told.field], ['split', null, null]);
  view.setTool('split');
  assert.equal(view.splitEdit, null);
});

test('a door in the middle: at its nearest side, where the wall can be split', () => {
  const { view } = open();
  const [door] = view.doors.filter(({ roomId }) => roomId === view.rooms[0].id);
  view.select({ collection: 'walls', id: door.wallId });
  view.setTool('split');
  assert.equal(view.splitEdit.status, 'ready');
  assert.equal(view.splitEdit.target.wallId, door.wallId);
});

test('nothing selected, a door selected, or a plan that isn’t edited: as before', () => {
  const { view, controller } = open();
  view.setTool('split');
  assert.deepEqual([view.mode, view.splitEdit ?? null], ['split', null]);
  view.setTool('select');
  view.select({ collection: 'doors', id: view.doors[0].id });
  view.setTool('split');
  assert.deepEqual([view.mode, view.splitEdit ?? null], ['split', null]);
  view.setTool('select');
  view.select({ collection: 'walls', id: view.walls[0].id });
  controller.canEdit = () => false;
  view.setTool('split');
  assert.equal(view.splitEdit ?? null, null);
});

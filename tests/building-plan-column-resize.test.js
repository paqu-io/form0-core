import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingPlanCanvasController, createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 4, 4f (T7, C1 to C6; 2026-12-01): a column resized by a corner. `resize_column`, by ids,
// keeps the corner named in `keep` and gives the column its new width and depth (metres): an
// `update_element`, one undo step, core's placement rules refusing what leaves the room. The
// canvas controller places the dragged corner: on the step (whole centimetres of size), flush
// with a line it comes near, stopped where the column would stop, at least a step from the kept
// corner; with Shift (4f-2) one way only, the other side kept as it was. The example's Bedroom is 0..5 × 0..3 with 20 cm walls outside it; column C stands at
// (1.2, 0.8), 0.3 wide and 0.4 deep (x 1.05..1.35, y 0.6..1.0).

const near = (actual, expected, label = '') =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${label} ${actual} is not ${expected}`);

function plan({ rotation = 0 } = {}) {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    derivedCommands: true,
  });
  const bedroom = () => session.getSnapshot().floors[0].rooms[0];
  const columnId = session.apply({
    type: 'create_element',
    floorId: f.floorId,
    roomId: bedroom().id,
    collection: 'columns',
    element: { position: { x: 1.2, y: 0.8 }, width: 0.3, height: 0.4, rotation },
  }).created.id;
  const column = () => bedroom().columns.find((entry) => entry.id === columnId);
  const resize = (keep, width, height, id = columnId) =>
    session.apply({
      type: 'resize_column',
      floorId: f.floorId,
      roomId: bedroom().id,
      columnId: id,
      keep,
      width,
      height,
    });
  return { session, column, resize };
}

const refused = (result, code) => {
  assert.equal(result.status, 'conflict', JSON.stringify(result));
  assert.equal(result.issues[0].code, code, JSON.stringify(result.issues));
};

test('resize_column keeps the named corner; one undo step', () => {
  const t = plan();
  assert.equal(t.resize({ x: 'left', y: 'top' }, 0.5, 0.6).status, 'applied');
  // x 1.05..1.55, y 0.6..1.2.
  near(t.column().position.x, 1.3, 'x');
  near(t.column().position.y, 0.9, 'y');
  near(t.column().width, 0.5, 'width');
  near(t.column().height, 0.6, 'depth');
  assert.equal(t.resize({ x: 'right', y: 'bottom' }, 0.2, 0.2).status, 'applied');
  // Its bottom-right corner (1.55, 1.2) kept: x 1.35..1.55, y 1.0..1.2.
  near(t.column().position.x, 1.45, 'x');
  near(t.column().position.y, 1.1, 'y');
  near(t.column().width, 0.2, 'width');
  assert.equal(t.session.undo().status, 'undone');
  near(t.column().position.x, 1.3, 'x after undo');
  near(t.column().width, 0.5, 'width after undo');
});

test('refused: no size, no corner named, a column not in the room, a turned one, out of the room', () => {
  const t = plan();
  refused(t.resize({ x: 'left', y: 'top' }, 0, 0.4), 'invalid_length');
  refused(t.resize({ x: 'middle', y: 'top' }, 0.3, 0.4), 'invalid_length');
  refused(t.resize({ x: 'left', y: 'top' }, 0.3, 0.4, 'nope'), 'column_not_found');
  // Its right side kept at 1.35: 1.6 wide reaches x -0.25, past the left wall's far face.
  refused(t.resize({ x: 'right', y: 'top' }, 1.6, 0.4), 'column_outside_room');
  near(t.column().width, 0.3, 'width kept');
  const turned = plan({ rotation: 30 });
  refused(turned.resize({ x: 'left', y: 'top' }, 0.5, 0.5), 'column_turned');
});

// The canvas controller at 100 canvas units a metre, with one column in the Bedroom.
async function canvasWith(element) {
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    derivedCommands: true,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  controller.setGridSize(100);
  const floor = controller.session.getSnapshot().floors[0];
  const { id } = await controller.apply({
    type: 'create_element',
    floorId: floor.id,
    roomId: floor.rooms[0].id,
    collection: 'columns',
    element,
  });
  return { controller, id };
}

test('the dragged corner: on the step, flush with a face, stopped at the wall, a step at least', async () => {
  const { controller, id } = await canvasWith({
    position: { x: 1.2, y: 0.8 },
    width: 0.3,
    height: 0.4,
  });
  // Its top-left corner (105, 60 in canvas units, 1 cm a unit) kept; its bottom-right dragged.
  const keep = { x: 'left', y: 'top' };
  const place = (point, options = {}) =>
    controller.getColumnCornerPlacement(id, { keep, point, zoom: 1, ...options });
  const onStep = place({ x: 155.3, y: 120.6 });
  assert.deepEqual(onStep.corner, { x: 155, y: 121 });
  near(onStep.width, 0.5, 'width');
  near(onStep.height, 0.61, 'depth');
  assert.deepEqual(onStep.rect, { x: 105, y: 60, width: 50, height: 61 });
  // 5 units short of the right face (x 500): flush with it; with Alt, where it is.
  assert.equal(place({ x: 495, y: 120.6 }).corner.x, 500);
  assert.equal(place({ x: 495, y: 120.6 }, { bypass: true }).corner.x, 495);
  // Past the right wall's far face (x 520, the column may stand in its room's walls): stopped
  // there, from where it last was.
  const stopped = place({ x: 560, y: 120.6 }, { from: { x: 500, y: 121 } });
  assert.deepEqual(stopped.corner, { x: 520, y: 121 });
  // Past the kept corner: a step from it.
  const smallest = place({ x: 90, y: 40 });
  assert.deepEqual(smallest.corner, { x: 106, y: 61 });
  near(smallest.width, 0.01, 'smallest width');
  // A column it doesn't know: none.
  assert.equal(controller.getColumnCornerPlacement('nope', { keep, point: { x: 0, y: 0 } }), null);
  controller.dispose();
});

test('one way only (Shift, 4f-2): the other side kept as it was, not put on the step', async () => {
  // 0.405 deep, off the step: y 59.75..100.25 in canvas units; its top-left corner kept.
  const { controller, id } = await canvasWith({
    position: { x: 1.2, y: 0.8 },
    width: 0.3,
    height: 0.405,
  });
  const keep = { x: 'left', y: 'top' };
  const place = (point, options = {}) =>
    controller.getColumnCornerPlacement(id, { keep, point, zoom: 1, ...options });
  // The width only: the depth stays 0.405 wherever the pointer is.
  const wide = place({ x: 155.3, y: 140 }, { only: 'x' });
  near(wide.width, 0.5, 'width');
  near(wide.height, 0.405, 'depth kept');
  // Both ways: the depth on the step of size.
  near(place({ x: 155.3, y: 140 }).height, 0.8, 'depth on the step');
  // The depth only: the width stays 0.3.
  const deep = place({ x: 170, y: 120.6 }, { only: 'y' });
  near(deep.width, 0.3, 'width kept');
  near(deep.height, 0.61, 'depth');
  controller.dispose();
});

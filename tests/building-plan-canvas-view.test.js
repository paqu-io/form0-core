import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';

import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { PlanView } from '../src/building-plan/canvas/index.js';
import { BuildingPlanCanvasController } from '../src/index.js';

// The whole plan canvas in core (`canvas/view/plan-view.js`), opened as a frontend opens it but with
// no browser: a context that only counts, frames run by hand, a pointer given as plain numbers.

const VIEW = new URL('../src/building-plan/canvas/view/', import.meta.url);
const EVERYTHING = {
  canMove: true,
  canMoveRoom: true,
  canMoveStructural: true,
  canResize: true,
  canDrawRoom: true,
  canDrawWall: true,
  canDrawColumn: true,
  canDrawBeam: true,
  canDrawDoor: true,
  canDrawWindow: true,
};

/** A plan view on a screen that isn't there, 800 × 600 at 2 pixels each; what it asks is kept. */
class NoScreen extends PlanView {
  constructor(options) {
    super(options);
    this.drawn = [];
    this.asked = [];
    this.frames = new Map();
    this.canvas = { width: 0, height: 0 };
    const measure = (text) => ({
      width: String(text).length * 7,
      actualBoundingBoxAscent: 8,
      actualBoundingBoxDescent: 3,
    });
    this.ctx = new Proxy(
      { measureText: measure },
      {
        get: (own, key) =>
          own[key] ?? ((...args) => this.drawn.push(key === 'fillText' ? args[0] : key)),
        set: (own, key, value) => ((own[key] = value), true),
      }
    );
    this.setSize(800, 600, 2);
    this.start();
  }
  tell(name, detail) {
    this.asked.push([name, detail]);
  }
  setCursor(name) {
    this.cursor = name;
  }
  holdPointer(id) {
    this.held = id;
  }
  releasePointer() {
    this.held = null;
  }
  nextFrame(callback) {
    this.frames.set(this.frames.size + 1, callback);
    return this.frames.size;
  }
  cancelFrame(id) {
    this.frames.delete(id);
  }
  lessMotion() {
    return true;
  }
  /** Runs the frames asked for so far. */
  frame() {
    const due = [...this.frames.values()];
    this.frames.clear();
    for (const callback of due) callback(0);
  }
}

/** The example plan open on it, with a column in the Bedroom; `screen` turns metres into pixels. */
async function open() {
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  controller.toolbarState = EVERYTHING;
  const view = new NoScreen({ controller });
  const bedroom = view.rooms[0];
  const column = await controller.createColumn(bedroom.id, {
    centerU: 0.5,
    centerV: 0.5,
    width: 0.3,
    height: 0.3,
    vertical: 2.5,
  });
  const at = () => {
    const { centerU, centerV, roomId } = view.columns.find((entry) => entry.id === column.id);
    const { x, y, width, height } = view.getRoomRect(roomId);
    return { x: x + centerU * width, y: y + centerV * height };
  };
  const pointer = (point, own = {}) => {
    const { x, y } = view.worldToScreen(point);
    return { pointerId: 1, pointerType: 'mouse', button: 0, x, y, ...own };
  };
  return { view, controller, column, at, pointer };
}

test('a plan opens, fits its size and is drawn, with no browser', async () => {
  const { view, controller } = await open();
  assert.deepEqual([view.canvas.width, view.canvas.height], [1600, 1200]);
  assert.ok(view.drawn.includes('stroke'));
  assert.ok(view.drawn.includes(view.rooms[0].displayLabel), 'the room’s name');
  // The whole plan inside the view.
  for (const { points } of view.walls)
    for (const { x, y } of points.map((point) => view.worldToScreen(point)))
      assert.ok(x > 0 && x < 800 && y > 0 && y < 600, `${x}, ${y}`);
  view.destroy();
  view.drawn.length = 0;
  await controller.createColumn(view.rooms[0].id, { centerU: 0.2, centerV: 0.2 });
  assert.deepEqual(view.drawn, [], 'closed: it no longer follows the plan');
  controller.dispose();
});

test('a column is dragged with plain pointers: one step a frame, one edit at the release', async () => {
  const { view, controller, column, at, pointer } = await open();
  const start = at();
  const to = { x: start.x + 60, y: start.y };
  view.pointerMove(pointer(start));
  view.frame();
  assert.equal(view.hoverState.type, 'column');
  assert.equal(view.cursor, 'move');
  view.pointerDown(pointer(start));
  assert.equal(view.held, 1);
  view.pointerMove(pointer({ x: start.x + 20, y: start.y }));
  // Alt: where the pointer is, without the pulls.
  view.pointerMove(pointer(to, { altKey: true }));
  assert.equal(view.columnDragState.moved, false, 'nothing before the frame');
  view.frame();
  assert.equal(view.columnDragState.moved, true);
  assert.deepEqual(at(), start, 'the plan itself, not yet');
  await view.pointerUp(pointer(to));
  assert.equal(view.held, null);
  assert.deepEqual(view.selection, { collection: 'columns', id: column.id });
  assert.ok(Math.hypot(at().x - to.x, at().y - to.y) < 1e-6, JSON.stringify(at()));
  view.destroy();
  controller.dispose();
});

test('Esc gives a drag up, then leaves a tool, and else is not the plan’s', async () => {
  const { view, controller, at, pointer } = await open();
  const start = at();
  view.pointerDown(pointer(start));
  view.pointerMove(pointer({ x: start.x + 60, y: start.y }));
  view.frame();
  assert.equal(view.escapeKey(), true);
  assert.equal(view.columnDragState, null);
  await view.pointerUp(pointer({ x: start.x + 60, y: start.y }));
  assert.deepEqual(at(), start);
  view.setMode('draw-wall');
  assert.equal(view.escapeKey(), true);
  assert.equal(view.mode, 'select');
  assert.equal(view.escapeKey(), false);
  // A message goes with Esc on the plan last pressed only.
  view.receiveIssues([{ code: 'x', message: 'No.' }]);
  assert.equal(view.escapeKey({ dismisses: false }), false);
  assert.equal(view.escapeKey(), true);
  assert.deepEqual(view.messages, []);
  view.destroy();
  controller.dispose();
});

test('the wheel zooms where it is, and a drag with Shift pans', async () => {
  const { view, controller, pointer } = await open();
  const [before, point] = [view.zoomLevel, { x: 300, y: 200 }];
  const onPlan = view.getCanvasPoint(point);
  view.wheelZoom(point, -100);
  assert.ok(view.zoomLevel > before);
  const after = view.worldToScreen(onPlan);
  assert.ok(Math.hypot(after.x - 300, after.y - 200) < 1e-6, 'what was there stays there');
  const pan = { ...view.panOffset };
  const from = pointer(onPlan, { shiftKey: true });
  view.pointerDown(from);
  view.pointerMove({ ...from, x: from.x + 40, y: from.y - 10 });
  view.frame();
  await view.pointerUp({ ...from, x: from.x + 40, y: from.y - 10 });
  assert.ok(Math.hypot(view.panOffset.x - pan.x - 40, view.panOffset.y - pan.y + 10) < 1e-6);
  view.destroy();
  controller.dispose();
});

test('no two files of the view give it the same method, nor one of the class’s own', async () => {
  const owners = new Map(
    ['constructor', 'start', 'destroy', 'setTheme', 'planTheme', 'setPresentation'].map((name) => [
      name,
      'plan-view.js',
    ])
  );
  for (const file of readdirSync(VIEW))
    for (const [group, methods] of Object.entries(await import(new URL(file, VIEW)))) {
      if (!group.endsWith('_METHODS')) continue;
      for (const [name, method] of Object.entries(methods)) {
        assert.ok(!owners.has(name), `${name} in ${owners.get(name)} and ${file}`);
        owners.set(name, file);
        assert.equal(PlanView.prototype[name], method, `${name} of ${file} is the view's`);
      }
    }
  assert.ok(owners.size > 130);
});

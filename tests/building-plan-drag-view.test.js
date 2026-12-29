import assert from 'node:assert/strict';
import test from 'node:test';

import { show } from './fixtures/building-plan-canvas-shown.js';

// What a canvas hears at each step of a drag (faster drags, 2026-12-28): elements of its own, not a
// copy of the whole plan.

const dragged = (controller, metres) => {
  // From where the wall is on the plan, whatever a step before shows.
  const wall = controller.snapshot.walls[0];
  const by = metres * controller.gridSize;
  controller.previewWall(
    wall.id,
    wall.points.map((point) => ({ ...point, y: point.y - by }))
  );
};

test('at a step of a drag a canvas hears the view, what it adds to an element staying its own', () => {
  const { controller } = show();
  const [first, second] = [[], []];
  controller.subscribe((view) => first.push(view));
  controller.subscribe((view) => second.push(view));
  dragged(controller, 0.3);
  const [mine, yours] = [first.at(-1), second.at(-1)];
  assert.deepEqual(mine, yours);
  assert.deepEqual(
    JSON.parse(JSON.stringify(mine)),
    JSON.parse(JSON.stringify(controller.getSnapshot()))
  );
  mine.walls[0].isDimmed = 'mine';
  mine.rooms.length = 0;
  assert.notEqual(yours.walls[0].isDimmed, 'mine');
  assert.ok(yours.rooms.length && controller.getSnapshot().rooms.length);
  assert.notEqual(controller.getSnapshot().walls[0].isDimmed, 'mine');
});

test('who asks for the view gets a copy, a drag or not; the drag over, the plan is as it was', () => {
  const { controller } = show();
  const before = JSON.stringify(controller.getSnapshot().walls);
  dragged(controller, 0.3);
  const asked = controller.getSnapshot();
  asked.walls[0].points[0].x = 1e6;
  assert.notEqual(controller.getSnapshot().walls[0].points[0].x, 1e6);
  controller.clearPreview();
  assert.equal(JSON.stringify(controller.getSnapshot().walls), before);
});

test('each step starts from the plan as it is: there and back is the same, and an edit is seen', async () => {
  const { controller } = show();
  const at = (metres) => {
    dragged(controller, metres);
    return JSON.stringify(controller.getSnapshot().rooms.map((room) => room.vertices));
  };
  const once = at(0.3);
  at(0.7);
  assert.equal(at(0.3), once);
  controller.clearPreview();
  const wall = controller.getSnapshot().walls[0];
  await controller.updateWall(
    wall.id,
    wall.points.map((point) => ({ ...point, y: point.y - 0.5 * controller.gridSize }))
  );
  const moved = controller.getSnapshot().walls[0].points[0].y;
  assert.ok(Math.abs(moved - (wall.points[0].y - 0.5 * controller.gridSize)) < 1e-6);
  dragged(controller, 0.3);
  const now = controller.getSnapshot().walls[0].points[0].y;
  assert.ok(Math.abs(now - (moved - 0.3 * controller.gridSize)) < 1e-6, `${moved} to ${now}`);
});

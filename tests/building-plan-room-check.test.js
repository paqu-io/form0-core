import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingPlanCanvasController } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 4, 4g-1 (T14, TD6; 2026-12-01): a room drawn by typing its width, then its depth. While a
// typed value is held, the host asks core's verdict on the `create_room` it would send
// (`checkCreateRoom`, the same rectangle `createRoom` takes, canvas units) and keeps drawing its
// own draft: a refusal is reported (the status line, what is in the way outlined), nothing is
// previewed on the plan and nothing is written. The example's floor: the Bedroom 0..5 × 0..3,
// Room 2 3..8 × 3.2..6.2 (metres; 20 canvas units a metre).

const controllerFor = () => {
  const f = createBuildingPlanExample();
  let record = f.record;
  const reports = [];
  const state = { writes: 0, updates: 0 };
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    derivedCommands: true,
    readRecord: () => record,
    writeRecord: (next) => {
      record = next;
      state.writes += 1;
      return true;
    },
    reportIssues: (issues) => reports.push(issues),
  });
  controller.subscribe(() => {
    state.updates += 1;
  });
  // `subscribe` calls the listener once at once.
  state.updates = 0;
  return { controller, reports, state };
};

test('a room being typed: ready on free floor, nothing previewed or written', () => {
  const { controller, reports, state } = controllerFor();
  const result = controller.checkCreateRoom({ x: 200, y: 0, width: 80, height: 60 });
  assert.equal(result.status, 'ready');
  assert.equal(controller.getSnapshot().rooms.length, 2);
  assert.equal(state.writes, 0);
  assert.equal(state.updates, 0);
  assert.deepEqual(reports.at(-1), []);
  controller.dispose();
});

test('a room being typed over the Bedroom: refused with core message, reported, not previewed', () => {
  const { controller, reports, state } = controllerFor();
  const result = controller.checkCreateRoom({ x: 20, y: 20, width: 40, height: 20 });
  assert.notEqual(result.status, 'ready');
  assert.equal(result.issues[0].code, 'overlapping_rooms');
  assert.equal(reports.at(-1)[0].code, 'overlapping_rooms');
  assert.equal(controller.getSnapshot().rooms.length, 2);
  assert.equal(state.writes, 0);
  controller.dispose();
});

test('the rectangle checked is the one createRoom sends', async () => {
  const { controller } = controllerFor();
  const rect = { x: 200, y: 0, width: 80, height: 60 };
  assert.equal(controller.checkCreateRoom(rect).status, 'ready');
  await controller.createRoom(rect);
  const rooms = controller.session.getSnapshot().floors[0].rooms;
  assert.equal(rooms.length, 3);
  const xs = rooms[2].vertices.map((point) => point.x);
  const ys = rooms[2].vertices.map((point) => point.y);
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [10, 14]);
  assert.deepEqual([Math.min(...ys), Math.max(...ys)], [0, 3]);
  controller.dispose();
});

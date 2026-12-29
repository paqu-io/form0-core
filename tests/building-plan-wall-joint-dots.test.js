import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingPlanCanvasController, writeBuildingPlanRecord } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { box, layout } from './helpers/room-layouts.js';

// The small dot says that one wall ends and another starts. Where a third wall's end lies between the
// two, in line with them, neither end of it had one: a short wall there was found only by clicking it.

const { meta } = createBuildingPlanExample();
const round = (value) => +value.toFixed(3);

function shown(snapshot) {
  const controller = new BuildingPlanCanvasController({
    meta,
    readRecord: () => writeBuildingPlanRecord({ meta, plan: snapshot }),
    writeRecord: () => true,
  });
  const view = controller.getSnapshot();
  const g = controller.gridSize;
  const dotsOf = (index) =>
    view.editingCuts
      .filter(({ roomId }) => roomId === view.rooms[index].id)
      .map(({ point }) => `${round(point.x / g)},${round(point.y / g)}`)
      .sort();
  controller.dispose();
  return { view, dotsOf };
}

/** A Kitchen under two rooms: their shared wall ends on the Kitchen's top side, x 3 to 3.2. */
const threeRooms = (options = {}) =>
  layout({ rooms: [box(0, 0, 3, 3), box(3.2, 0, 3, 3), box(0, 3.2, 6.2, 3)], ...options });

const snapshotOf = (plan) => {
  const source = createBuildingPlanExample().snapshot;
  return { ...source, floors: [plan.floor()] };
};

test("one dot where two walls meet with another wall's end between them", () => {
  const plan = threeRooms();
  const { dotsOf } = shown(snapshotOf(plan));
  assert.equal(dotsOf(2).length, 1, dotsOf(2).join(' '));
  assert.ok(['3,3.2', '3.2,3.2'].includes(dotsOf(2)[0]), dotsOf(2)[0]);
  // At the end of the wall whose neighbour the end belongs to, never beside a wall's own end.
  assert.deepEqual(dotsOf(0), []);
  assert.deepEqual(dotsOf(1), []);
});

test('Rejoin on it says why the two walls stay apart', () => {
  const plan = threeRooms();
  const { view } = shown(snapshotOf(plan));
  const [dot] = view.editingCuts.filter(({ roomId }) => roomId === view.rooms[2].id);
  const before = JSON.stringify(plan.floor());
  const result = plan.apply({ type: 'rejoin_cut', cutId: dot.id });
  assert.equal(result.status, 'conflict');
  assert.equal(
    result.issues[0].message,
    "Another wall ends between these portions, so they can't be rejoined."
  );
  assert.equal(JSON.stringify(plan.floor()), before);
});

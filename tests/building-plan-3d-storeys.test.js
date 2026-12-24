import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  buildingPlan3dCamera,
  buildingPlan3dShownParts,
} from '../src/index.js';
import { buildingPlan3dStoreys } from '../src/building-plan/view-3d/storeys.js';
import { buildingPlan3dView } from '../src/building-plan/view-3d/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Several storeys in 3D (3D-6, 2026-12-24): the floor shown as on its own, the floors below under
// it at their story elevations, closed from every side; none above. The building: the example's
// Ground floor at 0 m, an Upper floor of one room, 5 by 3 m, at 3 m, a Basement, 4 by 3 m, at -2.6.

const near = (a, b, by = 1e-6) => Math.abs(a - b) <= by;
const named = (value, label) => ({ choice: [{ value, label }], other: [] });

async function building(change = {}) {
  const f = createBuildingPlanExample();
  let record = f.record;
  const options = {
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => {
      record = next;
      return true;
    },
  };
  const controller = new BuildingPlanCanvasController(options);
  const ground = controller.semanticSnapshot.floors[0].id;
  const add = async (key, values, width) => {
    const floor = await controller.createFloor({
      floor_structural_clear_height: 2.4,
      floor_exterior_wall_thickness: 0.3,
      floor_interior_wall_thickness: 0.2,
      ...values,
      ...change[key],
    });
    const rectangle = { x: 0, y: 0, width, height: 3 };
    const room = { type: 'create_room', floorId: floor.id, attach: true, rectangle, values: {} };
    if (width) assert.ok(await controller.apply(room));
    return floor.id;
  };
  const upper = await add(
    'upper',
    { floor_name: named('upper_floor', 'Upper floor'), floor_upper_number: 1, floor_elevation: 3 },
    5
  );
  const basement = await add(
    'basement',
    { floor_name: named('basement', 'Basement'), floor_basement_number: -1, floor_elevation: -2.6 },
    4
  );
  const { floors } = controller.semanticSnapshot;
  controller.dispose();
  const floorOf = (id) => floors.find((floor) => floor.id === id);
  return { options, floors, ground, upper, basement, floorOf };
}

const levels = (parts) =>
  parts
    .flatMap((part) => [...part.surfaces, ...part.lines])
    .flatMap(({ positions }) => positions.filter((_, index) => index % 3 === 1));

test('the floors below stand under the one shown at their elevations, none above', async () => {
  const { floors, floorOf, ground, upper, basement } = await building();
  const from = (id, options) => buildingPlan3dStoreys(floors, floorOf(id), options);
  assert.deepEqual(from(upper).floorsBelow, [ground, basement], 'the nearest first');
  assert.deepEqual(from(ground).floorsBelow, [basement]);
  assert.deepEqual(from(basement).floorsBelow, []);
  assert.deepEqual(from(upper, { below: false }).floorsBelow, []);
  const view = from(upper);
  assert.equal(view.level, 3);
  const heights = (id) => levels(view.parts.filter((part) => part.floorId === id));
  for (const [id, bottom] of [
    [upper, 3],
    [ground, 0],
    [basement, -2.6],
  ]) {
    const alone = buildingPlan3dView(floorOf(id)).bounds;
    assert.ok(near(Math.min(...heights(id)), bottom, 0.003), `${id} on its level`);
    assert.ok(near(Math.max(...heights(id)), bottom + alone.max[1], 0.004), `${id} as high`);
  }
  assert.ok(near(view.bounds.min[1], -2.6) && near(view.bounds.max[1], 5.4));
  assert.deepEqual(new Set(view.parts.map((part) => part.floorId)).size, 3);
  // The names over it are the shown floor's own, at its level.
  assert.ok(view.labels.every((label) => label.at[1] >= 3));
  assert.deepEqual(
    view.roomIds,
    floorOf(upper).rooms.map((room) => room.id)
  );
});

test('a floor below is closed: whole from every side, its outside walls once round it', async () => {
  const { floors, floorOf, upper, basement } = await building();
  const view = buildingPlan3dStoreys(floors, floorOf(upper));
  const lower = view.parts.filter((part) => part.floorId !== upper);
  assert.ok(lower.every((part) => part.shows.when === 'always'));
  assert.ok(!lower.some((part) => part.kind === 'wall_footprint'));
  for (let turn = 0; turn < 360; turn += 45) {
    const camera = buildingPlan3dCamera.fit(view.bounds, 1.6, { turn });
    const shown = buildingPlan3dShownParts(view, camera);
    assert.ok(lower.every((part) => shown[view.parts.indexOf(part)] === 1));
  }
  // The Basement, 4 by 3 m in walls of 30 cm: a line at 1 m up meets 2 × (4.6 + 3.6) m outside
  // and 2 × (4 + 3) m inside.
  let round = 0;
  for (const part of lower.filter((entry) => entry.floorId === basement && entry.kind === 'wall'))
    for (const { positions } of part.surfaces)
      for (let index = 0; index < positions.length; index += 9) {
        const [a, b, c] = [0, 3, 6].map((at) => positions.slice(index + at, index + at + 3));
        // Each rectangle is two triangles; the first has its bottom edge.
        if (!near(a[1], b[1]) || c[1] <= a[1]) continue;
        if (a[1] < -1.6 && c[1] > -1.6) round += Math.hypot(b[0] - a[0], b[2] - a[2]);
      }
  assert.ok(near(round, 16.4 + 14, 0.01), `${round} m`);
});

test('the floor shown is drawn as on its own, at its level: the same walls fade', async () => {
  const { floors, floorOf, upper } = await building();
  const alone = buildingPlan3dView(floorOf(upper));
  for (const below of [true, false]) {
    const view = buildingPlan3dStoreys(floors, floorOf(upper), { below });
    const own = view.parts.filter((part) => part.floorId === upper);
    assert.equal(own.length, alone.parts.length);
    for (let turn = 0; turn < 360; turn += 20) {
      const camera = buildingPlan3dCamera.fit(alone.bounds, 1.6, { turn });
      const [x, up, y] = camera.target;
      const lifted = { ...camera, target: [x, up + 3, y] };
      const shown = buildingPlan3dShownParts(view, lifted);
      buildingPlan3dShownParts(alone, camera).forEach((value, index) =>
        assert.ok(near(shown[view.parts.indexOf(own[index])], value, 1e-9))
      );
    }
  }
});

test('a floor without a story elevation is named, not placed', async () => {
  const lost = await building({ basement: { floor_elevation: null } });
  const from = (b, id, options) => buildingPlan3dStoreys(b.floors, b.floorOf(id), options);
  assert.deepEqual(from(lost, lost.upper).noLevel, [{ id: lost.basement, name: 'Basement -1' }]);
  assert.deepEqual(from(lost, lost.upper).floorsBelow, [lost.ground]);
  assert.deepEqual(from(lost, lost.upper, { below: false }).noLevel, []);
  // The floor shown: at the building's 0, alone, and that is what is said.
  const own = from(lost, lost.basement);
  assert.deepEqual([own.level, own.floorsBelow], [0, []]);
  assert.deepEqual(own.noLevel, [{ id: lost.basement, name: 'Basement -1' }]);
  const whole = await building();
  assert.deepEqual(from(whole, whole.upper).noLevel, []);
});

test('the canvas controller gives the floor in its building when asked', async () => {
  const { options, ground, upper, basement } = await building();
  const controller = new BuildingPlanCanvasController({ ...options, floorId: upper });
  assert.deepEqual(controller.view3d({ floorsBelow: true }).floorsBelow, [ground, basement]);
  assert.deepEqual(controller.view3d({ floorsBelow: false }).floorsBelow, []);
  assert.equal(controller.view3d().level, undefined);
  controller.dispose();
});

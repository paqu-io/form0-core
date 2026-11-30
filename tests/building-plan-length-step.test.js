import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  buildingPlanLengthStep,
  createBuildingPlanInteraction,
  createBuildingPlanPresentation,
  placeBuildingPlanColumn,
  placeBuildingPlanOpening,
} from '../src/index.js';
import { freeWallTargets } from '../src/building-plan/free-wall-targets.js';
import {
  snapFreeWallEnd,
  snapFreeWallTranslation,
} from '../src/building-plan/free-wall-snapping.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 4, 4c (C4, 2026-11-30): what a drag lands on when nothing pulls it is one step per system,
// so drags and typed values agree: the centimetre, or the inch in imperial, at every zoom. The
// canvas snapshot carries it (`lengthStep`, metres); the snapping reads it from there.

const INCH = 0.0254;
// 100 canvas units a metre: an inch is 2.54 units.
const onInches = (units) => Math.abs(units / 2.54 - Math.round(units / 2.54)) < 1e-6;
const box = (x0, y0, x1, y1) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
// Room A, 0..1000 square; its bottom face runs from x 1000 to 0, 10 m along its physical wall.
const view = (extra = {}) => ({
  gridSize: 100,
  rooms: [
    { id: 'a', vertices: box(0, 0, 1000, 1000), rect: { x: 0, y: 0, width: 1000, height: 1000 } },
  ],
  walls: [
    {
      id: 'bottom',
      roomId: 'a',
      isBoundary: true,
      physicalWallId: 'p-bottom',
      points: [
        { x: 1000, y: 1000 },
        { x: 0, y: 1000 },
      ],
      bindings: [{ interval: [0, 10], direction: 1 }],
      thickness: 0.2,
    },
  ],
  wallFootprints: [{ id: 'p-bottom', roomIds: ['a'], polygons: [box(0, 1000, 1000, 1020)] }],
  physicalOpenings: [],
  columns: [],
  ...extra,
});
const reach = () => 8;

test('the step: a centimetre, or an inch in imperial; the presentation has it', () => {
  assert.equal(buildingPlanLengthStep(), 0.01);
  assert.equal(buildingPlanLengthStep('si'), 0.01);
  assert.equal(buildingPlanLengthStep('imperial'), INCH);
  assert.equal(createBuildingPlanPresentation().lengthStep, 0.01);
  assert.equal(createBuildingPlanPresentation({ measurementSystem: 'imperial' }).lengthStep, INCH);
});

test('a free wall: an end and a move land on the step given', () => {
  const targets = freeWallTargets(view(), { roomId: 'a' });
  const options = { targets, gridSize: 100, tolerance: reach, free: true };
  assert.deepEqual(snapFreeWallEnd({ x: 403.3, y: 507.2 }, options).point, { x: 403, y: 507 });
  const end = snapFreeWallEnd({ x: 403.3, y: 507.2 }, { ...options, stepM: INCH }).point;
  assert.ok(onInches(end.x) && onInches(end.y), JSON.stringify(end));
  const original = [
    { x: 200, y: 200 },
    { x: 400, y: 200 },
  ];
  const moved = snapFreeWallTranslation(
    original.map((point) => ({ x: point.x + 31.3, y: point.y + 12.2 })),
    { ...options, originalPoints: original, stepM: INCH }
  ).points;
  assert.ok(onInches(moved[0].x) && onInches(moved[0].y), JSON.stringify(moved));
  assert.ok(Math.abs(moved[1].x - moved[0].x - 200) < 1e-9, 'it keeps its length');
});

test("the interaction takes the step from the scene's lengthStep", () => {
  const interaction = createBuildingPlanInteraction({
    scene: () => view({ lengthStep: INCH }),
    policy: () => ({ snapping: true }),
  });
  const end = interaction.snapFreeWallEnd({ x: 403.3, y: 507.2 }, { roomId: 'a', bypass: true });
  assert.ok(onInches(end.x) && onInches(end.y), JSON.stringify(end));
  const centre = interaction.snapColumn(
    { x: 503.3, y: 507.2 },
    { roomId: 'a', width: 0.3, height: 0.3, bypass: true }
  );
  // Its sides on the step: the top-left corner 15 units off the centre.
  assert.ok(onInches(centre.x - 15) && onInches(centre.y - 15), JSON.stringify(centre));
});

test('placing a door or a column by "select, then add" takes the step from the snapshot', () => {
  const door = (lengthStep) =>
    placeBuildingPlanOpening(view(lengthStep ? { lengthStep } : {}), {
      wallId: 'bottom',
      width: 0.9,
      mark: { x: 150.4, y: 1003 },
    });
  // Along the physical wall: 10 m times the ratio.
  assert.ok(Math.abs(door().startRatio * 10 - 8.05) < 1e-9);
  const start = door(INCH).startRatio * 10;
  assert.ok(Math.abs(start / INCH - Math.round(start / INCH)) < 1e-6, String(start));
  const column = placeBuildingPlanColumn(view({ lengthStep: INCH }), {
    roomId: 'a',
    mark: { x: 503.3, y: 507.2 },
    width: 0.3,
    height: 0.3,
  });
  assert.ok(onInches(column.x - 15) && onInches(column.y - 15), JSON.stringify(column));
});

test("the canvas snapshot carries the step of the plan's measurement system", () => {
  const f = createBuildingPlanExample();
  const options = {
    meta: f.meta,
    derivedCommands: true,
    readRecord: () => f.record,
    writeRecord: () => true,
  };
  const metric = new BuildingPlanCanvasController(options);
  assert.equal(metric.getSnapshot().lengthStep, 0.01);
  metric.setMeasurementSystem('imperial');
  assert.equal(metric.getSnapshot().lengthStep, INCH);
  metric.dispose();
  const feet = new BuildingPlanCanvasController({ ...options, measurementSystem: 'imperial' });
  assert.equal(feet.getSnapshot().lengthStep, INCH);
  feet.dispose();
});

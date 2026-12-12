import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingPlanCanvasController } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 4, 4g-2 (T14, TD7; 2026-12-01): free walls and room beams drawn by commands by ids that a
// host, an AI or a laser meter's app can run without a canvas, their centrelines in metres:
//   { type: 'create_free_wall', floorId, roomId, start, end, length? }
//   { type: 'create_beam', floorId, roomId, start, end, length?, width?, depth?, values? }
// `length`, when given, puts the end that far from `start` towards `end`. The session runs them
// as `create_wall` (the face half the wall's width beside the centreline) and `create_element`;
// the canvas controller's `createWall` and `createBeam` send them, and `checkFreeWall` and
// `checkBeam` give core's verdict and the end it works out, nothing previewed. The example's
// Bedroom: 0..5 × 0..3 m, at 100 canvas units a metre here.

const controllerFor = () => {
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  controller.setGridSize(100);
  const sent = [];
  const apply = controller.apply.bind(controller);
  controller.apply = (operation) => {
    sent.push(operation.type);
    return apply(operation);
  };
  const floor = controller.session.getSnapshot().floors[0];
  return { controller, sent, floorId: floor.id, roomId: floor.rooms[0].id };
};

// The free walls the canvas shows: centreline (`points`) and face (`sidePoints`), canvas units.
const freeWalls = (controller) => controller.getSnapshot().walls.filter((wall) => wall.sidePoints);
const near = (actual, expected, label) =>
  assert.ok(
    Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-4,
    `${label}: ${JSON.stringify(actual)} vs ${JSON.stringify(expected)}`
  );
const beamsOf = (controller) => controller.session.getSnapshot().floors[0].rooms[0].beams;

test('create_free_wall: its centreline in metres; a length from its first end towards its second', async () => {
  const { controller, floorId, roomId } = controllerFor();
  await controller.apply({
    type: 'create_free_wall',
    floorId,
    roomId,
    start: { x: 1, y: 1.2 },
    end: { x: 4, y: 1.2 },
    length: 2.5,
  });
  const [wall] = freeWalls(controller);
  near(wall.points[0], { x: 100, y: 120 }, 'start');
  near(wall.points.at(-1), { x: 350, y: 120 }, 'end');
  // The face, half the wall's width beside the centreline.
  const half = (controller.getSnapshot().rooms[0].freeWallWidth * 100) / 2;
  assert.ok(half > 0);
  assert.ok(Math.abs(Math.abs(wall.sidePoints[0].y - 120) - half) < 1e-4);
  controller.dispose();
});

test("the canvas's createWall sends create_free_wall: the same wall, start to end", async () => {
  const { controller, sent, roomId } = controllerFor();
  await controller.createWall(roomId, [
    { x: 100, y: 200 },
    { x: 300, y: 200 },
  ]);
  assert.deepEqual(sent, ['create_free_wall']);
  const [wall] = freeWalls(controller);
  near(wall.points[0], { x: 100, y: 200 }, 'start');
  near(wall.points.at(-1), { x: 300, y: 200 }, 'end');
  controller.dispose();
});

test('checkFreeWall: the end core works out and its verdict, nothing previewed or written', () => {
  const { controller, sent, roomId } = controllerFor();
  const points = [
    { x: 100, y: 120 },
    { x: 400, y: 120 },
  ];
  const ready = controller.checkFreeWall(roomId, points, { length: 2 });
  assert.equal(ready.status, 'ready');
  near(ready.end, { x: 300, y: 120 }, 'end');
  const past = controller.checkFreeWall(roomId, points, { length: 6 });
  assert.notEqual(past.status, 'ready');
  assert.equal(past.issues[0].code, 'free_wall_outside_room');
  near(past.end, { x: 700, y: 120 }, 'end past the room');
  const nowhere = controller.checkFreeWall(roomId, [points[0], points[0]], { length: 2 });
  assert.equal(nowhere.issues[0].code, 'invalid_length');
  assert.equal(nowhere.end, null);
  assert.equal(controller.getSnapshot().walls.filter((wall) => wall.sidePoints).length, 0);
  assert.deepEqual(sent, []);
  controller.dispose();
});

test('create_beam: in metres, 15 × 30 cm unless given, a length typed', async () => {
  const { controller, floorId, roomId } = controllerFor();
  const before = beamsOf(controller).length;
  await controller.apply({
    type: 'create_beam',
    floorId,
    roomId,
    start: { x: 1, y: 2.2 },
    end: { x: 4, y: 2.2 },
    length: 2,
  });
  const beams = beamsOf(controller);
  assert.equal(beams.length, before + 1);
  const beam = beams.at(-1);
  assert.deepEqual(beam.start, { x: 1, y: 2.2 });
  assert.deepEqual(beam.end, { x: 3, y: 2.2 });
  assert.equal(beam.width, 0.15);
  assert.equal(beam.height, 0.3);
  assert.equal(beam.values.beam_length, 2);
  controller.dispose();
});

test("the canvas's createBeam sends create_beam; checkBeam gives the end and the verdict", async () => {
  const { controller, sent, roomId } = controllerFor();
  const past = controller.checkBeam(
    roomId,
    { startU: 0.2, startV: 0.5, endU: 0.8, endV: 0.5, width: 0.15, height: 0.3 },
    { length: 6 }
  );
  assert.equal(past.issues[0].code, 'beam_outside_room');
  near(past.end, { x: 700, y: 150 }, 'end past the room');
  const ready = controller.checkBeam(
    roomId,
    { startU: 0.2, startV: 0.5, endU: 0.8, endV: 0.5, width: 0.15, height: 0.3 },
    { length: 2.5 }
  );
  assert.equal(ready.status, 'ready');
  near(ready.end, { x: 350, y: 150 }, 'end');
  assert.deepEqual(sent, []);
  await controller.createBeam(roomId, {
    startU: 0.2,
    startV: 0.5,
    endU: 0.8,
    endV: 0.5,
    width: 0.15,
    height: 0.3,
  });
  assert.deepEqual(sent, ['create_beam']);
  const beam = beamsOf(controller).at(-1);
  assert.deepEqual(beam.start, { x: 1, y: 1.5 });
  assert.deepEqual(beam.end, { x: 4, y: 1.5 });
  // Unit 4 of step 6, 2: no wall values in a beam's answers; core keeps where it is.
  assert.ok(!Object.keys(beam.values).some((name) => /_ratio$|_segment_index$/.test(name)));
  controller.dispose();
});

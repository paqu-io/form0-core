import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanInteraction } from '../src/index.js';

// Step 4, 4c-2 (C5, 2026-11-30): a room's wall drag, a corner drag and a room move put the
// distance moved on the step when nothing pulls them (the centimetre, or the inch in imperial),
// so a side that was a whole number stays one. Pulls win; Alt drops the pulls and keeps the step.

// 100 canvas units a metre: a centimetre is 1 unit, an inch 2.54.
const INCH = 2.54;
const near = (actual, expected, label) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} is not ${expected}`);
const interaction = (extra = {}) => {
  const helper = createBuildingPlanInteraction({
    scene: () => ({ gridSize: 100, rooms: [], walls: [], ...extra }),
    policy: () => ({ snapping: true }),
  });
  helper.begin();
  return helper;
};
const wall = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
];
const moved = (points, dx, dy) => points.map((p) => ({ x: p.x + dx, y: p.y + dy }));

test("a room's wall drag: the distance moved on the step", () => {
  const options = { originalPoints: wall, roomId: 'a' };
  const cm = interaction().snapWallTranslation(moved(wall, 0, 23.4), options);
  near(cm[0].y, 23, 'cm');
  near(cm[1].y, 23, 'cm, both ends');
  near(cm[0].x, 0, 'along the wall, nothing');
  const inches = interaction({ lengthStep: 0.0254 }).snapWallTranslation(
    moved(wall, 0, 23.4),
    options
  );
  near(inches[0].y, 9 * INCH, 'inches');
  // Alt: no pulls, still the step.
  const alt = interaction().snapWallTranslation(moved(wall, 0, 23.4), { ...options, bypass: true });
  near(alt[0].y, 23, 'Alt');
});

test('a pull wins over the step: the wall lines up exactly', () => {
  // A corner of the floor below at y 23.37, within reach.
  const helper = interaction({ floorBelow: { walls: [[{ x: 50, y: 23.37 }]] } });
  const result = helper.snapWallTranslation(moved(wall, 0, 23.4), {
    originalPoints: wall,
    roomId: 'a',
  });
  near(result[0].y, 23.37, 'pulled');
});

test('a slanted wall moved along its normal: that distance on the step', () => {
  const slanted = [
    { x: 0, y: 0 },
    { x: 80, y: 60 },
  ];
  // Its normal is (-0.6, 0.8); moved 12.34 units along it.
  const points = moved(slanted, -0.6 * 12.34, 0.8 * 12.34);
  const result = interaction().snapWallTranslation(points, {
    originalPoints: slanted,
    roomId: 'a',
    perpendicular: true,
  });
  near(-0.6 * result[0].x + 0.8 * result[0].y, 12, 'along the normal');
  near(0.8 * result[0].x + 0.6 * result[0].y, 0, 'nothing along the wall');
});

test('a corner drag: the distance moved on the step, on its axis; Alt on both', () => {
  const originalPoint = { x: 10, y: 10 };
  assert.deepEqual(interaction().snapCorner({ x: 25.37, y: 13 }, { originalPoint }), {
    x: 25,
    y: 10,
  });
  const inches = interaction({ lengthStep: 0.0254 }).snapCorner(
    { x: 25.37, y: 13 },
    { originalPoint }
  );
  near(inches.x, 10 + 6 * INCH, 'inches');
  const alt = interaction().snapCorner({ x: 25.37, y: 13.62 }, { originalPoint, bypass: true });
  near(alt.x, 25, 'Alt, x');
  near(alt.y, 14, 'Alt, y');
});

test('a room move: the distance moved on the step, on each axis', () => {
  const vertices = [
    { x: 0, y: 0 },
    { x: 300, y: 0 },
    { x: 300, y: 200 },
    { x: 0, y: 200 },
  ];
  const helper = interaction({ rooms: [{ id: 'a', vertices }] });
  const result = helper.snapTranslation(moved(vertices, 12.3, 7.6), {
    roomId: 'a',
    originalPoints: vertices,
  });
  near(result[0].x, 12, 'x');
  near(result[0].y, 8, 'y');
  near(result[2].x, 312, 'the whole room');
  // Another room's corner within reach on x: x lines up with it, y still on the step.
  const other = { id: 'b', vertices: [{ x: 512.6, y: 900 }] };
  const pulled = interaction({ rooms: [{ id: 'a', vertices }, other] }).snapTranslation(
    moved(vertices, 512.3 - 0, 7.6),
    { roomId: 'a', originalPoints: vertices }
  );
  near(pulled[0].x, 512.6, 'pulled on x');
  near(pulled[0].y, 8, 'stepped on y');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanInteraction } from '../src/index.js';

// Shift for moves (SM1 to SM5, 2026-12-01): a move kept to one direction (`only`, the axis that
// moves) keeps the other coordinate exactly where it was at the press, and still snaps along the
// one it moves on. 100 canvas units a metre: the 1 cm step is 1 unit. Room A is 0..1000 square,
// room B to its right (1020..1520 × 137..637). In A: free wall W along y 400 (x 300..600), a
// 30 × 30 column at (800, 800), beam "mine" from (200, 300) to (500, 300), 25 cm wide.
const square = (x, y, size) => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
];
const view = {
  gridSize: 100,
  rooms: [
    { id: 'a', vertices: square(0, 0, 1000), rect: { x: 0, y: 0, width: 1000, height: 1000 } },
    {
      id: 'b',
      vertices: square(1020, 137, 500),
      rect: { x: 1020, y: 137, width: 500, height: 500 },
    },
  ],
  walls: [
    {
      id: 'w',
      roomId: 'a',
      isBoundary: false,
      physicalWallId: 'pw',
      points: [
        { x: 300, y: 400 },
        { x: 600, y: 400 },
      ],
    },
  ],
  columns: [{ id: 'c', roomId: 'a', centerU: 0.8, centerV: 0.8, width: 0.3, height: 0.3 }],
  beams: [{ id: 'mine', roomId: 'a', startU: 0.2, startV: 0.3, endU: 0.5, endV: 0.3, width: 0.25 }],
};
const interaction = () => createBuildingPlanInteraction({ scene: () => view });
const by = (points, dx, dy) => points.map((point) => ({ x: point.x + dx, y: point.y + dy }));

test('a column moved one way keeps its other coordinate from where it stood', () => {
  const options = { roomId: 'a', columnId: 'c', width: 0.3, height: 0.3, from: { x: 800, y: 800 } };
  const centre = { x: 500.4, y: 812.6 };
  assert.deepEqual(interaction().snapColumn(centre, options), { x: 500, y: 813 });
  assert.deepEqual(interaction().snapColumn(centre, { ...options, only: 'x' }), { x: 500, y: 800 });
  // Along the way it moves, its side still goes flush with the room's face.
  assert.deepEqual(interaction().snapColumn({ x: 983.2, y: 806.1 }, { ...options, only: 'x' }), {
    x: 985,
    y: 800,
  });
});

test('a free wall moved one way keeps its other coordinate; an end still meets a face', () => {
  const original = view.walls[0].points;
  const options = { roomId: 'a', wallId: 'w', originalPoints: original };
  const free = interaction().snapFreeWallTranslation(by(original, 7.3, 120.4), options);
  assert.notEqual(free[0].x, 300);
  const down = interaction().snapFreeWallTranslation(by(original, 7.3, 120.4), {
    ...options,
    only: 'y',
  });
  assert.deepEqual(
    down.map((point) => point.x),
    [300, 600]
  );
  assert.equal(down[0].y, 520);
  // Moved right to the room's face: the end on the face, the line still at y 400.
  const right = interaction().snapFreeWallTranslation(by(original, 396.3, 3.2), {
    ...options,
    only: 'x',
  });
  assert.deepEqual(right.at(-1), { x: 1000, y: 400 });
});

test('a room beam moved one way keeps its other coordinate', () => {
  const original = [
    { x: 200, y: 300 },
    { x: 500, y: 300 },
  ];
  const options = { roomId: 'a', beamId: 'mine', width: 0.25, originalPoints: original };
  const moved = interaction().snapBeamTranslation(by(original, 150.6, 9.7), {
    ...options,
    only: 'x',
  });
  assert.deepEqual(
    moved.map((point) => point.y),
    [300, 300]
  );
  assert.equal(moved[0].x, 351);
});

test('a room moved one way keeps its other coordinate; a corner still lines up', () => {
  const original = view.rooms[0].vertices;
  const options = { roomId: 'a', originalPoints: original };
  const free = interaction().snapTranslation(by(original, 2.6, 640.3), options);
  assert.deepEqual(free[0], { x: 3, y: 637 });
  const down = interaction().snapTranslation(by(original, 2.6, 640.3), { ...options, only: 'y' });
  assert.deepEqual(down[0], { x: 0, y: 637 });
  assert.deepEqual(
    down.map((point) => point.x),
    original.map((point) => point.x)
  );
});

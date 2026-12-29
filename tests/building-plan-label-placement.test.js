import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingPlanLabelPlacement } from '../src/index.js';

const rect = (width, height) => [
  { x: 0, y: 0 },
  { x: width, y: 0 },
  { x: width, y: height },
  { x: 0, y: height },
];
const round = ({ x, y, scale }) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100, scale];
const inside = ({ x, y }, vertices) => {
  let result = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const [a, b] = [vertices[i], vertices[j]];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) result = !result;
  }
  return result;
};

test('a rectangular room puts its label at its centre, full size when it fits', () => {
  assert.deepEqual(
    round(buildingPlanLabelPlacement(rect(5, 3), { width: 3.3, height: 1 })),
    [2.5, 1.5, 1]
  );
  assert.deepEqual(
    round(buildingPlanLabelPlacement(rect(10, 1.2), { width: 3.3, height: 0.8 })),
    [5, 0.6, 1]
  );
});

test('a badge too large for a small room shrinks to fit', () => {
  const placement = buildingPlanLabelPlacement(rect(2, 2), { width: 3.3, height: 1 });
  assert.deepEqual(round(placement), [1, 1, 0.55]);
});

test('an L-shaped or U-shaped room keeps its label inside, on an arm wide enough for it', () => {
  const shapes = {
    L: [
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 6, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 6 },
      { x: 0, y: 6 },
    ],
    U: [
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 6, y: 5 },
      { x: 4, y: 5 },
      { x: 4, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 5 },
      { x: 0, y: 5 },
    ],
  };
  for (const [name, vertices] of Object.entries(shapes)) {
    const placement = buildingPlanLabelPlacement(vertices, { width: 3.3, height: 1 });
    assert.equal(placement.scale, 1, name);
    // The badge lies strictly inside the room (its margin may touch a wall): all four corners.
    const [w, h] = [3.3 / 2, 1 / 2];
    for (const [dx, dy] of [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
    ])
      assert.ok(inside({ x: placement.x + dx, y: placement.y + dy }, vertices), name);
  }
});

test('without a badge size the label point is still inside the room', () => {
  assert.deepEqual(round(buildingPlanLabelPlacement(rect(4, 4))), [2, 2, 1]);
  assert.equal(buildingPlanLabelPlacement([{ x: 0, y: 0 }]), null);
});

/** How often a room's outline is read to place a badge: each point measured reads all of it. */
function readsFor(vertices, badge) {
  let reads = 0;
  const outline = vertices.map(({ x, y }) => ({
    get x() {
      reads += 1;
      return x;
    },
    y,
  }));
  return { placement: buildingPlanLabelPlacement(outline, badge), reads };
}

test('a room is measured all over only when its middle is no place for its name', () => {
  // One corner dragged: a drag asks for a new outline's place at every step.
  const slanted = (x) => [
    { x: 0, y: 0 },
    { x: 5, y: 0 },
    { x, y: 3.3 },
    { x: 0, y: 3 },
  ];
  const small = readsFor(slanted(5.4), { width: 2, height: 0.5 });
  assert.equal(small.placement.scale, 1);
  const large = readsFor(slanted(5.5), { width: 5, height: 2 });
  assert.ok(large.placement.scale < 1);
  assert.ok(small.reads < large.reads / 2, `${small.reads} beside ${large.reads}`);
});

test('a name too large for the middle goes where it can be larger', () => {
  const wedge = [
    { x: 0, y: 0 },
    { x: 6, y: 0 },
    { x: 6, y: 3 },
    { x: 5, y: 3 },
  ];
  const middle = buildingPlanLabelPlacement(wedge);
  const moved = buildingPlanLabelPlacement(wedge, { width: 2.4, height: 0.9 });
  assert.ok(Math.hypot(moved.x - middle.x, moved.y - middle.y) > 0.05, JSON.stringify(moved));
});

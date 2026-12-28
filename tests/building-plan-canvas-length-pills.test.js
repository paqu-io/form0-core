// Where the lengths' pills go on the plan canvas (`draw/dimension-layout.js`): never over each other
// while there is a clear spot, and on their lines' middles, as before, when nothing is in the way.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PILL_HEIGHT, layoutPills } from '../src/building-plan/canvas/draw/dimension-layout.js';

const line = (from, to, width = 36, more = {}) => {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const u = { x: (to[0] - from[0]) / length, y: (to[1] - from[1]) / length };
  const [a, b] = [from, to].map(([x, y]) => ({ x, y }));
  return { a, b, u, n: { x: -u.y, y: u.x }, angle: Math.atan2(u.y, u.x), width, ...more };
};

// Upright or flat pills only: their boxes are what they cover.
const over = (lines, spots) => {
  const boxes = spots.map(({ centre }, index) => {
    const flat = Math.abs(lines[index].u.x) > 0.5;
    const [wide, high] = flat
      ? [lines[index].width, PILL_HEIGHT]
      : [PILL_HEIGHT, lines[index].width];
    return [centre.x - wide / 2, centre.x + wide / 2, centre.y - high / 2, centre.y + high / 2];
  });
  return boxes.flatMap((p, i) =>
    boxes
      .slice(i + 1)
      .filter((q) => p[0] < q[1] && q[0] < p[1] && p[2] < q[3] && q[2] < p[3])
      .map(() => i)
  );
};

test('a pill stands on the middle of its line when it fits there', () => {
  const lines = [line([0, 0], [200, 0]), line([0, 0], [0, 200])];
  const spots = layoutPills(lines, { pixel: 1 });
  assert.deepEqual(spots, [
    { centre: { x: 100, y: 0 }, leader: null },
    { centre: { x: 0, y: 100 }, leader: null },
  ]);
});

test('two lines that cross at their middles: the second pill moves along its line', () => {
  const lines = [line([0, 100], [200, 100]), line([100, 0], [100, 200])];
  const spots = layoutPills(lines, { pixel: 1 });
  assert.deepEqual(spots[0].centre, { x: 100, y: 100 });
  assert.equal(spots[1].centre.x, 100);
  assert.equal(spots[1].leader, null, 'still on its line');
  assert.deepEqual(over(lines, spots), []);
});

test('short lengths side by side all find a clear spot', () => {
  // Five of 20 px in a row, each too short for its pill, and one along them all.
  const lines = [0, 1, 2, 3, 4].map((at) => line([at * 20, 0], [at * 20 + 20, 0]));
  lines.push(line([0, 22], [100, 22]));
  const spots = layoutPills(lines, { pixel: 1 });
  assert.deepEqual(over(lines, spots), []);
});

test('what changes has its place first, what is faded last', () => {
  const across = line([0, 100], [200, 100], 36, { faded: true });
  const down = line([100, 0], [100, 200]);
  const moving = line([50, 50], [150, 150], 36, { changing: true });
  const [faded, plain, changing] = layoutPills([across, down, moving], { pixel: 1 });
  assert.deepEqual(changing.centre, { x: 100, y: 100 });
  assert.notDeepEqual(plain.centre, { x: 100, y: 100 });
  assert.notDeepEqual(faded.centre, { x: 100, y: 100 });
});

test('where no spot is clear, the one that covers the least', () => {
  // The same short line many times over: more pills than there are spots.
  const lines = Array.from({ length: 14 }, () => line([0, 0], [20, 0]));
  const spots = layoutPills(lines, { pixel: 1 });
  assert.equal(spots.length, 14);
  assert.ok(spots.every(({ centre }) => Number.isFinite(centre.x) && Number.isFinite(centre.y)));
  assert.deepEqual(over(lines.slice(0, 10), spots.slice(0, 10)), []);
});

test('the same picture at any zoom', () => {
  const at = (scale) => {
    const lines = [line([0, 0], [20 * scale, 0]), line([0, 0], [0, 20 * scale])];
    return layoutPills(lines, { pixel: scale }).map(({ centre }) => [
      Math.round((centre.x / scale) * 100) / 100,
      Math.round((centre.y / scale) * 100) / 100,
    ]);
  };
  assert.deepEqual(at(1), at(0.25));
});

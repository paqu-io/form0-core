import assert from 'node:assert/strict';
import test from 'node:test';

import { createBuildingPlanInteraction } from '../src/building-plan/interaction.js';

// A wall a finger drags leaves its line at once (2026-12-28): what lies in line with it doesn't hold
// it there, and pulls it back only once it has gone some way.

const p = (x, y) => ({ x, y });
const began = [p(0, 0), p(100, 0)];
const wall = (id, roomId, points, axis) => ({
  id,
  roomId,
  isBoundary: true,
  thickness: 0.4,
  points,
  axisPoints: axis,
});
const room = (id, x, y) => ({
  id,
  vertices: [p(x, y), p(x + 100, y), p(x + 100, y + 60), p(x, y + 60)],
});

/** The first room's top wall, drawn from y 0, with `others` elsewhere; `finger` drags it to y. */
function dragging(others, heading = p(1, 9)) {
  const interaction = createBuildingPlanInteraction({
    scene: () => ({
      gridSize: 20,
      rooms: [room('own', 0, 0), room('other', 150, -68)],
      walls: [wall('moving', 'own', began, [p(0, -4), p(100, -4)]), ...others],
    }),
  });
  interaction.begin();
  return (y, options = {}) =>
    interaction.snapWallTranslation([p(0, y), p(100, y)], {
      faceId: 'moving',
      roomId: 'own',
      originalPoints: began,
      heading,
      ...options,
    })[0].y;
}
const path = (drag, ys, options) => ys.map((y) => Math.round(drag(y, options) * 10) / 10);

// Its wall lies along the moving one's, seen from the other side: it holds across its thickness.
const across = wall('across', 'other', [p(250, -8), p(150, -8)], [p(250, -4), p(150, -4)]);

test('alone, it goes with the finger; a mouse still holds it for a moment', () => {
  assert.deepEqual(path(dragging([]), [1, 2, 5, 9]), [1, 2, 5, 9]);
  assert.deepEqual(path(dragging([], null), [1, 5, 13, 14]), [0, 0, 0, 14]);
});

test('a wall of another room in line with it does not hold it, either way', () => {
  assert.deepEqual(path(dragging([across]), [1, 5, 9, 15, 25]), [1, 5, 9, 15, 25]);
  assert.deepEqual(path(dragging([across]), [-1, -5, -9, -15, -25]), [-1, -5, -9, -15, -25]);
  assert.deepEqual(path(dragging([across], null), [1, 5]), [0, 0]);
  assert.deepEqual(path(dragging([across], null), [-1, -9, -15]), [0, 0, 0]);
});

test('gone some way, its own line pulls it back when it is near, not across a thickness', () => {
  for (const others of [[], [across]]) {
    const drag = dragging(others);
    assert.deepEqual(path(drag, [-10, -20, -12, -9, -8, -3, 0]), [-10, -20, -12, -9, 0, 0, 0]);
    // It holds there now, as anything it was pulled to, and lets go past that.
    assert.deepEqual(path(drag, [5, 13, 14]), [0, 0, 14]);
  }
  // A finger that goes back before that is followed too.
  assert.deepEqual(path(dragging([across]), [6, 12, 6, 2, 0]), [6, 12, 6, 2, 0]);
});

test('another wall it comes near pulls it as ever', () => {
  const ahead = wall('ahead', 'other', [p(150, 30), p(250, 30)], [p(150, 26), p(250, 26)]);
  assert.deepEqual(path(dragging([ahead]), [5, 20, 23, 28, 36]), [5, 20, 30, 30, 30]);
});

test('a slanted wall goes the way the finger went, from the first', () => {
  const slanted = [p(0, 0), p(100, 50)];
  const by = (x, y) => slanted.map((point) => p(point.x + x, point.y + y));
  for (const [heading, moved] of [
    [p(8, 3), by(1, 0)],
    [p(3, 8), by(0, 1)],
  ]) {
    const interaction = createBuildingPlanInteraction();
    interaction.begin();
    assert.deepEqual(
      interaction.snapWallTranslation(by(1, 1), { originalPoints: slanted, heading }),
      moved
    );
  }
});

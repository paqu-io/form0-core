import { project } from './geometry.js';

/**
 * A wall or corner dragged on in an open entry is pulled to where it stood before the drags it
 * goes on with (chunk 6, agreed 2026-12-23; the row is `derive/drags-in-a-row.js`): back near its
 * start it lands on it, also where no other wall lies in line with it. Pure functions in canvas
 * units; the interaction helper calls them.
 */

/** Only on the way back: `moved` goes from where this drag began towards the start, `start`. */
const onTheWay = (start, moved) => start * moved > 1e-9;

/**
 * The pull on a dragged wall, as one of the interaction's candidates.
 * @param {Object} own the wall's frame where the pointer has it
 * @param {{x: number, y: number}} began a point of the wall where this drag began
 * @param {Array<{x: number, y: number}>} stood the wall's ends at the start (none: no pull)
 * @returns {Object|null}
 */
export function wallStartPull(own, began, stood) {
  if (stood.length < 2) return null;
  const [from, to] = stood;
  const offset = project(own, from).offset;
  const back = project(own, began).offset;
  if (!onTheWay(offset - back, -back)) return null;
  return {
    key: 'start',
    error: Math.abs(offset),
    normal: own.normal,
    delta: { x: own.normal.x * offset, y: own.normal.y * offset },
    guides: [{ from, to }],
  };
}

/** The pull on a corner dragged along `axis`, as one of its targets (none, or one). */
export function cornerStartPull(point, began, [stood], axis) {
  if (!stood || !onTheWay(stood[axis] - began[axis], point[axis] - began[axis])) return [];
  return [{ point: stood }];
}

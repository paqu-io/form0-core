import { extractBuildingPlanPrimary } from './extract.js';
import { deriveBuildingPlanPieces } from './pieces.js';

/**
 * A floor's primary data (`extractBuildingPlanPrimary`) as an edit finds it, only to read. The last
 * one is kept: every step of a drag starts from the same floor, and an edit makes another.
 *
 * @returns {(floor: Object) => Object}
 */
export function keptStart() {
  let last = null;
  let start = null;
  return (floor) => {
    if (floor !== last) {
      start = extractBuildingPlanPrimary(floor);
      last = floor;
    }
    return start;
  };
}

const pieces = new WeakMap();

/**
 * The walls derived from a start (`keptStart`), only to read: worked out once, for as long as the
 * start is kept.
 */
export function startPieces(start, specifications) {
  if (!pieces.has(start)) pieces.set(start, deriveBuildingPlanPieces(start, specifications));
  return pieces.get(start);
}

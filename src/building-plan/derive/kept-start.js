import { extractBuildingPlanPrimary } from './extract.js';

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

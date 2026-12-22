import { SAME, along, pointAt } from './grid.js';
import { intersect } from './stretch-ends.js';

/**
 * Where a room's own wall ends at the end of a slanted shared wall, just past which stands the
 * other room's adjoining wall (chunk 6, decided 2026-12-22): its step stands in line with that
 * wall, as on a square plan. A step's body lies on the wall's own side when the wall has moved into
 * the room past the shared wall's end, and beyond the step when it is short of it; so the step
 * stands on the adjoining wall's room side, or on its outer side. Between the two places the wall
 * ends on the shared wall's line, with no step. So only where the wall is counts, not from where
 * it was dragged.
 *
 * @param {Object} line the wall's room line
 * @param {Object} beyond the room line past the step: the shared wall's
 * @param {{corner: Object, width: number}} adjoining the other room's adjoining line, its wall's width
 * @returns {{outer: Object, end: function(number): Object}} `outer`: the place on the adjoining
 *   wall's outer side; `end(moved)`: how the wall ends once moved so far into its room, `{point}` or
 *   `{station, direction, foot}`. Null when the lines don't meet.
 */
export function stepInLine(line, beyond, { corner, width }) {
  const direction = corner.frame.tangent;
  const [inner, outer] = [0, width].map((side) =>
    intersect(
      pointAt(corner.frame, 0, corner.outward * side),
      direction,
      beyond.frame.start,
      beyond.frame.tangent
    )
  );
  if (!inner || !outer) return null;
  // How far into the room each place is from the line.
  const depth = ({ x, y }) =>
    -line.outward *
    ((x - line.frame.start.x) * line.frame.normal.x +
      (y - line.frame.start.y) * line.frame.normal.y);
  const [near, far] = [inner, outer].map(depth).sort((a, b) => a - b);
  const end = (moved) => {
    if (moved >= near - SAME && moved <= far + SAME) {
      const start = pointAt(line.frame, 0, -line.outward * moved);
      const point = intersect(start, line.frame.tangent, beyond.frame.start, beyond.frame.tangent);
      return point && { point };
    }
    const foot = moved > far ? inner : outer;
    const top = intersect(foot, direction, line.frame.start, line.frame.tangent);
    return top && { station: along(line.frame, top), direction, foot };
  };
  return { outer, end };
}

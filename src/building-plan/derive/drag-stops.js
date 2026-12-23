import { SAME, along, offset } from './grid.js';

/**
 * A drag distance within SAME of a stop lands on it (G4, 2026-12-20). A stop is a distance at
 * which a moved line passes exactly through a corner beyond its stretch: the first two corners off
 * the line on either side, in its room's outline. Off a stop by less than SAME, one end of the
 * moved line would merge into the corner beside it and the other would not, and the line would
 * turn by a hair (its face no longer parallel to its wall). A host rounds the dragged points (the
 * web to 0.05 mm), so a drag back to where a wall was can miss by that much.
 *
 * @param {Object} primary the floor's primary model
 * @param {Array<Object>} runs the drag's stretches (the first is the dragged one)
 * @param {number} distance outward from the first stretch's room
 * @param {function(Object): Array<{x: number, y: number}>} [more] a stretch's other stops, as points
 *   its moved line passes through (`sharedWallStops`)
 * @returns {number} the distance, on a stop when one is that close
 */
export function stopDistance(primary, runs, distance, more = () => []) {
  const reference = runs[0].line;
  let best = distance;
  let gap = Infinity;
  for (const run of runs) {
    if (run.stationary) continue;
    const { frame } = run.line;
    // +1 when this line's room lies on the same side as the dragged one's, else -1.
    const sign = reference.outward * run.line.outward * dotNormals(reference.frame, frame);
    const consider = (point) => {
      const stop = sign * run.line.outward * offset(frame, point);
      const off = Math.abs(stop - distance);
      if (off <= SAME && off < gap) [best, gap] = [stop, off];
    };
    more(run).forEach(consider);
    const vertices = primary.rooms.find((room) => room.id === run.roomId)?.vertices || [];
    const onLine = (vertex) => Math.abs(offset(frame, vertex)) <= SAME;
    const first = vertices.findIndex((vertex) => {
      const station = along(frame, vertex);
      return onLine(vertex) && station >= run.from - SAME && station <= run.to + SAME;
    });
    if (first < 0) continue;
    for (const step of [1, -1]) {
      let found = 0;
      for (let k = 1; k < vertices.length && found < 2; k++) {
        const vertex = vertices[(first + step * k + vertices.length * k) % vertices.length];
        if (onLine(vertex)) continue;
        found += 1;
        consider(vertex);
      }
    }
  }
  return best;
}

const dotNormals = (a, b) => a.normal.x * b.normal.x + a.normal.y * b.normal.y;

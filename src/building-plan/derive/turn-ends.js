import { SAME, along, lineFrame, offset, pointAt } from './grid.js';

/** Intersection of the lines through p (direction u) and q (direction v), or null if parallel. */
function intersect(p, u, q, v) {
  const det = u.x * v.y - u.y * v.x;
  if (Math.abs(det) <= 1e-12) return null;
  const t = ((q.x - p.x) * v.y - (q.y - p.y) * v.x) / det;
  return { x: p.x + u.x * t, y: p.y + u.y * t };
}

/**
 * The point a turn leaves where it is (the corner room's fixed end), or null for a map that only
 * slides the line.
 */
function pivotOf(map) {
  const o = map({ x: 0, y: 0 });
  const [ex, ey] = [map({ x: 1, y: 0 }), map({ x: 0, y: 1 })];
  // map(p) = A p + o; the pivot solves (I - A) p = o.
  const [a, b, c, d] = [1 - (ex.x - o.x), -(ey.x - o.x), -(ex.y - o.y), 1 - (ey.y - o.y)];
  const det = a * d - b * c;
  if (Math.abs(det) <= 1e-12) return null;
  return { x: (o.x * d - b * o.y) / det, y: (a * o.y - c * o.x) / det };
}

/**
 * Decision D (pivot bend): a stretch turned by a corner drag turns about a point next to the
 * corner room's fixed end. Where the room's line goes on past such an end, the line bends where
 * the moved line crosses the old one, if that lies within the wall's width of the end (a square
 * jog there would be a sliver). Where the line already bent there and the moved line now lies on
 * the line beyond, the end becomes a point of one straight line again: across from the pivot, if
 * the turn carries it within the wall's width of there, where the bend's station was before it
 * bent. The turn alone would leave it a mitre's length past (the wall's width times the angle),
 * and a row ending there would make a sliver of wall (finding 3, 2026-12-15).
 *
 * @param {Object} run A run of `editRuns` with its prepared ends.
 * @param {boolean} atEnd The run's end (else its start).
 * @returns {Object|null} A `bend` end plan for `moveRoomStretch`, or null for the usual plan.
 */
export function planTurnedEnd(run, atEnd) {
  const { line, situation } = run.ends[atEnd ? 1 : 0];
  const map = run.maps?.[atEnd ? 1 : 0] || run.map;
  if (!map) return null;
  const moved = lineFrame(map(line.frame.start), map(line.frame.end));
  if (!moved) return null;
  if (situation.kind === 'slide') {
    const { start, end } = situation.adjoining.frame;
    const straight = Math.abs(offset(moved, start)) <= SAME && Math.abs(offset(moved, end)) <= SAME;
    if (!straight) return null;
    const pivot = pivotOf(map);
    const carried = map(pointAt(line.frame, atEnd ? run.to : run.from));
    const across = pivot && pointAt(moved, along(moved, pivot));
    const near =
      across && Math.hypot(across.x - carried.x, across.y - carried.y) <= (run.width ?? 0) + SAME;
    return near ? { type: 'bend', station: null, point: across } : { type: 'bend', station: null };
  }
  if (situation.kind !== 'straight') return null;
  const station = atEnd ? run.to : run.from;
  const corner = pointAt(line.frame, station);
  const crossing = intersect(moved.start, moved.tangent, line.frame.start, line.frame.tangent);
  if (!crossing) return null;
  const distance = Math.hypot(crossing.x - corner.x, crossing.y - corner.y);
  return distance <= (run.width ?? 0) + SAME ? { type: 'bend', station, point: crossing } : null;
}

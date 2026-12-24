import { SAME, along, lineFrame, offset, pointAt } from './grid.js';
import { contactCorner, contactEnd, neighbourLine } from './contact-bends.js';
import { removeStation } from './corner-stations.js';
import { pieceAtLineEnd } from './junction-allowance.js';

/**
 * Where a bend stands so that the shared wall's band and the turned wall's meet at the other room's
 * corner across them, for a turned wall going to `to`. From the foot of that corner `a` runs along
 * the shared wall's line towards the turned wall and `b` out of the room; the corner is at
 * (0, shared). With both walls as thick that is half the turn's tangent (a mitre) past the foot, or
 * short of it when the wall turns into the room. A thicker wall turned out of the room stands
 * farther, for the corner to be outside it or beside its start. The turn depends on where the bend
 * is, so the place is found by repeating, a few times.
 */
function placeOfBend(to, shared, wall) {
  let place = 0;
  for (let i = 0; i < 50; i++) {
    const turn = Math.atan2(to.b, to.a - place);
    let next = shared * Math.tan(turn / 2);
    if (turn > 1e-6) {
      const beside = turn < Math.PI / 2 ? shared * Math.tan(turn) : Infinity;
      const clear = (wall - shared * Math.cos(turn)) / Math.sin(turn);
      next = Math.max(next, Math.min(beside, clear));
    }
    if (Math.abs(next - place) <= 1e-10) break;
    place = next;
  }
  return place;
}

/** Turned back on the shared wall, there is no such place. */
const folded = (to) => to.a <= 0;

/**
 * Where the bend at a corner run's fixed end goes when the drag turns the run (note 2, decided
 * 2026-12-24). The bend is where a shared wall ends, across from the other room's corner. Left
 * where it was, the turned wall cut that corner by a fraction of a millimetre: it slides along the
 * shared wall's line to where the two walls meet there (`placeOfBend`), millimetres for a small
 * turn, and back when the corner goes back. The other room stays as it is.
 *
 * @param {Object} derived the derivation before the edit
 * @param {Object} room the corner's room
 * @param {{corner: Object, fixed: Object, keepsLine: boolean}} side one side of the drag (`cornerRun`)
 * @param {{x: number, y: number}} point where the corner goes
 * @returns {{x: number, y: number}|null} null: the bend stays
 */
export function bendAfterTurn(derived, room, side, point) {
  const { corner, fixed } = side;
  if (!fixed.physicalBoundaryId || fixed.editingCutId || side.keepsLine) return null;
  const line = derived.lines.find(
    ({ roomId, frame }) =>
      roomId === room.id &&
      [corner.id, fixed.id].every((id) => id === frame.start.id || id === frame.end.id)
  );
  if (!line) return null;
  const atEnd = line.frame.end.id === fixed.id;
  const beyond = neighbourLine(derived.lines, line, atEnd ? 1 : -1);
  const wall = pieceAtLineEnd(derived, line, atEnd)?.width;
  const found = beyond && wall ? contactCorner(derived, beyond, !atEnd) : null;
  if (!found) return null;
  const { frame, outward } = beyond;
  const end = pointAt(frame, contactEnd(derived, beyond, !atEnd));
  const [across] = [found.corner.frame.start, found.corner.frame.end].sort(
    (p, q) => Math.hypot(p.x - end.x, p.y - end.y) - Math.hypot(q.x - end.x, q.y - end.y)
  );
  const foot = along(frame, across);
  const sign = atEnd ? -1 : 1;
  const from = (vertex) => ({
    a: sign * (along(frame, vertex) - foot),
    b: outward * offset(frame, vertex),
  });
  const shared = from(across).b;
  const [before, to, now] = [from(corner), from(point), from(fixed).a];
  if (shared <= SAME || folded(to)) return null;
  const place = placeOfBend(to, shared, wall);
  // A bend drawn elsewhere stays, unless the wall would cut the corner from there.
  const stood = [wall, shared].some(
    (width) => !folded(before) && Math.abs(placeOfBend(before, shared, width) - now) <= SAME
  );
  if (!stood && (to.b <= 0 || now >= place)) return null;
  return Math.abs(place - now) <= 1e-9 ? null : pointAt(frame, foot + sign * place);
}

/**
 * A bend that slides into the shared wall passes the point where that wall ended, a strip away: the
 * point leaves the outline with the strip, and the shared wall ends at the bend again.
 */
export function dropPassedByBend(primary, room, { ids, fixed, bend }) {
  for (;;) {
    const edge = room.edges.find(
      ({ startId, endId }) =>
        (startId === fixed.id && !ids.includes(endId)) ||
        (endId === fixed.id && !ids.includes(startId))
    );
    const nextId = edge.startId === fixed.id ? edge.endId : edge.startId;
    const next = room.vertices.find((vertex) => vertex.id === nextId);
    if (!next.physicalBoundaryId || next.editingCutId) return;
    const strip = lineFrame(fixed, next);
    if (strip && along(strip, bend) < strip.length - SAME) return;
    removeStation(primary, room, nextId, edge.id);
  }
}

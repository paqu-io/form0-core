import { GEOMETRY_EPSILON } from '../geometry.js';
import { SAME, along, bends, lineFrame, offset, pointAt } from './grid.js';
import { intersect } from './stretch-ends.js';
import { junctionReturn } from './junction-allowance.js';
import { contactCorner, isStation, neighbourLine, parallel, vertexAt } from './contact-bends.js';

const gap = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

/**
 * The other room's end across this end of a neighbour's stretch, where that room's dragged corner
 * stands, and the drag's side there. Past a step shared with that room too, the two ends are apart.
 */
function draggedAcross(run, atEnd) {
  const across = run.partnerRuns?.[atEnd ? 1 : 0] || run.partnerRun;
  const { side } = across || {};
  if (!side || isStation(side.corner)) return null;
  // The two rooms' lines run opposite ways.
  const partner = across.ends[atEnd ? 0 : 1];
  if (partner.situation.kind !== 'slide') return null;
  const { frame } = partner.line;
  const corner = pointAt(frame, partner.atEnd ? frame.length : 0);
  return gap(corner, side.corner) <= SAME ? { side, partner } : null;
}

/**
 * Where a room's own wall (its line `beyond`) and a shared wall, whose face runs on to `far`, meet
 * with the shared wall `width` off the other room's `corner`: the face touches the circle `width`
 * about it. The corner stands `width` off the own wall too, or as good as: a thickness typed on a
 * slant leaves it a hundredth of a millimetre off. `sign`: which way along the line the shared wall
 * lies.
 */
function placeOfMeeting(beyond, sign, corner, far, width) {
  const { frame, outward } = beyond;
  const a = sign * (along(frame, far) - along(frame, corner));
  const b = outward * (offset(frame, far) - offset(frame, corner));
  const turn = Math.atan2(b, a) + Math.asin(Math.min(1, width / Math.hypot(a, b)));
  const excess = outward * offset(frame, corner) - width;
  // What the model takes as exact is no reason to move the place; nor is a wall as good as straight.
  const aside = Math.abs(excess) <= GEOMETRY_EPSILON ? 0 : excess / Math.tan(turn);
  const place = width * Math.tan(turn / 2) - (Math.abs(aside) < width ? aside : 0);
  return pointAt(frame, along(frame, corner) + sign * place);
}

/**
 * A room's corner dragged at a slanted shared wall's end (decided 2026-12-24): how the other room's
 * side, turning with it, meets that room's own wall beyond the shared wall's end. It slid along that
 * wall's line to wherever the two lines met, metres away at a shallow slant. As on the square plan
 * it makes a step instead, against the dragged room's adjoining wall: outside it when the other room
 * shrinks, on its room face when it grows. A bend only where the two lines meet between the two.
 *
 * @param {Object} derived the derivation before the edit
 * @param {Object} primary the floor being edited
 * @param {Object} run the other room's stretch
 * @param {boolean} atEnd which end of it
 * @returns {Object|null} an end plan (`planEnd`), a junction's with `beyond`, the line its step
 *   leaves; null: not such an end
 */
export function turnedContactEnd(derived, primary, run, atEnd) {
  const { line, situation } = run.ends[atEnd ? 1 : 0];
  const map = run.maps?.[atEnd ? 1 : 0] || run.map;
  if (!map || situation.kind === 'straight') return null;
  const dragged = draggedAcross(run, atEnd);
  if (!dragged) return null;
  const { side, partner } = dragged;
  // The own wall beyond the shared wall's end, past the step between them if one stands there.
  const next = situation.kind === 'shift' ? situation.jog : situation.adjoining;
  const step = bends(line, next) ? null : next;
  const beyond = step ? neighbourLine(derived.lines, line, atEnd ? 2 : -2) : next;
  if (!beyond || beyond === line || !bends(line, beyond)) return null;
  const ends = [vertexAt(primary, line, atEnd), vertexAt(primary, beyond, !atEnd)];
  if (ends.some((vertex) => !vertex || vertex.editingCutId)) return null;

  // The dragged room's adjoining wall: where its outside and its room face cross the own wall.
  const { frame } = beyond;
  const [outside, inside] = [false, true].map((onRoomFace) => {
    const found = junctionReturn(derived, line, partner, onRoomFace);
    const from = found && pointAt(line.frame, found.station);
    const foot = found && intersect(from, found.direction, frame.start, frame.tangent);
    return foot ? { ...found, foot } : null;
  });
  const moved = lineFrame(map(line.frame.start), map(line.frame.end));
  if (!outside || !inside || !moved) return null;
  // Only a step at the shared wall's end, on one of the two.
  const stands = ({ foot }) => Math.abs(offset(step.frame, foot)) <= SAME;
  if (step && !stands(outside) && !stands(inside)) return null;

  const sign = atEnd ? -1 : 1; // along the own wall, towards the shared wall
  const width = run.width ?? 0;
  const passes = step ? step.edges.length : 0;
  const slide = (point) => ({ type: 'slide', point, passes, marks: true });
  // How far the corner stands from where the two walls meet at a bend.
  const corner = map(side.corner);
  const offWall = (point) => beyond.outward * offset(frame, point) - width;
  const off = offWall(corner);
  if (Math.abs(off) <= SAME)
    return slide(
      placeOfMeeting(beyond, sign, corner, pointAt(moved, atEnd ? 0 : moved.length), width)
    );
  const meets = intersect(moved.start, moved.tangent, frame.start, frame.tangent);
  // On its way to such a place (a typed run's first step): no step to leave behind.
  if (meets && side.towards && Math.abs(offWall(side.towards)) <= SAME) return slide(meets);
  const reach = (point) => sign * along(frame, point);
  // Dragged sideways, the corner takes its room's wall along: up to that wall's new room face.
  const { frame: across } = partner.situation.adjoining;
  const far = gap(across.start, side.corner) > gap(across.end, side.corner) ? 'start' : 'end';
  const taken = lineFrame(corner, across[far]);
  const face = taken && intersect(corner, taken.tangent, frame.start, frame.tangent);
  const farthest = Math.max(reach(inside.foot), face ? reach(face) : -Infinity);
  if (
    meets &&
    off < 0 &&
    reach(meets) >= reach(outside.foot) - SAME &&
    reach(meets) <= farthest + SAME
  )
    return slide(meets);
  // The step stays, or flips where it stands once the corner passes its end (decision F).
  if (step) return { type: 'slide' };
  const top = intersect(moved.start, moved.tangent, inside.foot, inside.direction);
  if (!top) return null;
  const shrinks = beyond.outward * offset(frame, top) < 0;
  const at = atEnd ? 0 : frame.length;
  return { type: 'junction', ...(shrinks ? outside : inside), at, beyond, leaves: true };
}

/**
 * The room's own corner at the shared wall's other end dragged: the shared wall turns about the bend
 * where it ends. Left where it was, the bend kept a hair of the old contact or cut the other room's
 * corner across it; it slides along the room's own wall beyond, to where both walls clear that
 * corner, which stays where it is.
 *
 * @param {Object} derived the derivation before the edit
 * @param {Object} room the corner's room
 * @param {{corner: Object, fixed: Object, keepsLine: boolean}} side one side of the drag (`cornerRun`)
 * @param {{x: number, y: number}} point where the corner goes
 * @returns {{x: number, y: number}|null} null: the bend stays
 */
export function bendBesideTurned(derived, room, { corner, fixed, keepsLine }, point) {
  if (!isStation(fixed) || isStation(corner) || keepsLine) return null;
  const line = derived.lines.find(
    ({ roomId, frame }) =>
      roomId === room.id &&
      [corner.id, fixed.id].every((id) => id === frame.start.id || id === frame.end.id)
  );
  if (!line) return null;
  const atEnd = line.frame.end.id === fixed.id;
  const beyond = neighbourLine(derived.lines, line, atEnd ? 1 : -1);
  const found = beyond && bends(line, beyond) ? contactCorner(derived, line, atEnd) : null;
  if (!found || parallel(found.corner, beyond)) return null;
  const { frame, outward } = beyond;
  const [across] = [found.corner.frame.start, found.corner.frame.end].sort(
    (p, q) => gap(p, fixed) - gap(q, fixed)
  );
  const width = Math.abs(offset(line.frame, across));
  if (Math.abs(outward * offset(frame, across) - width) > SAME) return null;
  const sign = atEnd ? -1 : 1;
  if (sign * (along(frame, point) - along(frame, across)) <= width) return null;
  // The other room follows: its corner lands `width` off the own wall, if it wasn't quite.
  const settled = pointAt(frame, along(frame, across), outward * width);
  const place = placeOfMeeting(beyond, sign, settled, point, width);
  return gap(place, fixed) <= 1e-9 ? null : place;
}

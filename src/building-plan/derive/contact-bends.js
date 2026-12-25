import { SAME, along, bends, offset, pointAt } from './grid.js';
import { intersect } from './stretch-ends.js';
import { junctionReturn, pieceAtLineEnd } from './junction-allowance.js';
import { stepInLine } from './step-in-line.js';

/**
 * G4 (diagonals, decided 2026-12-20, option B): a station where a shared wall ends that a
 * neighbour's slant has bent (rule D turns a room's facing line about its station) is still where
 * the shared wall ends, not a corner of the room. A stretch moved up to it ends as at a straight
 * station: the shared wall's own stretch with a return along the other room's adjoining wall (the
 * junction return, as on a square plan), the room's own wall beyond it with a step square to it.
 * Sliding the bend as a corner would carry it 1 / sin(turn) times the drag along the other line
 * (8.4 times at 6.8°), and the drag back would step instead.
 *
 * Only where the other room's adjoining wall there isn't in line with this room's other line: in
 * line (a full side shared, the rooms' walls one facade) the corner slides with the other room's.
 */

export const parallel = (a, b) =>
  Math.abs(a.frame.tangent.x * b.frame.tangent.y - a.frame.tangent.y * b.frame.tangent.x) < 1e-6;
const roomLinesOf = (lines, roomId) =>
  lines.filter((line) => line.roomId === roomId).sort((a, b) => a.index - b.index);
export const neighbourLine = (lines, line, step) => {
  const own = roomLinesOf(lines, line.roomId);
  return own[(own.indexOf(line) + step + own.length * 2) % own.length];
};

/** A station: a vertex marked as where a shared wall ends, not a Split point. */
export const isStation = (vertex) => Boolean(vertex?.physicalBoundaryId && !vertex.editingCutId);

/**
 * The room's vertex at one end of its line. Found by its place: a room edited earlier in the same
 * edit has new edges, its untouched vertices stay.
 */
export function vertexAt(primary, line, atEnd) {
  const room = primary?.rooms.find((entry) => entry.id === line.roomId);
  const point = pointAt(line.frame, atEnd ? line.frame.length : 0);
  return room?.vertices.find((entry) => Math.hypot(entry.x - point.x, entry.y - point.y) <= SAME);
}

/**
 * Where a contact reaching this end of the line stops: the line's end, or short of it by the cap
 * between them (the strip beside a bend that turns outwards, a mitre long).
 */
function contactReach(derived, line, atEnd) {
  const last = atEnd ? line.frame.length : 0;
  const cap = derived.caps.find(
    (entry) =>
      entry.roomId === line.roomId &&
      entry.index === line.index &&
      Math.abs((atEnd ? entry.to : entry.from) - last) <= SAME
  );
  if (!cap) return last;
  return atEnd ? cap.from : cap.to;
}

/**
 * Across the contact that ends at `line`'s end (`atEnd`; or at the station `end` near it): the other
 * room's stretch (`other`, on `otherLine`), and that room's line beyond its corner past it (its
 * adjoining wall there), with that wall's width. Null when it isn't a contact there.
 */
export function facingCorner(derived, line, atEnd, end = contactReach(derived, line, atEnd)) {
  const touches = (entry) =>
    entry.roomId === line.roomId &&
    entry.index === line.index &&
    Math.abs((atEnd ? entry.to : entry.from) - end) <= SAME;
  const piece = derived.pieces.find((entry) => !entry.partition && entry.lines.some(touches));
  const other = piece?.lines.find((entry) => entry.roomId && entry.roomId !== line.roomId);
  if (!other) return null;
  const otherLine = derived.lines.find(
    (entry) => entry.roomId === other.roomId && entry.index === other.index
  );
  // Which end of the other room's stretch lies at this end (the lines run opposite ways).
  const point = pointAt(line.frame, end);
  const near = (station) =>
    Math.hypot(...['x', 'y'].map((k) => pointAt(otherLine.frame, station)[k] - point[k]));
  const otherAtEnd = near(other.to) < near(other.from);
  const corner = neighbourLine(derived.lines, otherLine, otherAtEnd ? 1 : -1);
  const width = pieceAtLineEnd(derived, corner, !otherAtEnd)?.width ?? 0;
  return { corner, width, other, otherLine, otherAtEnd };
}

/**
 * The other room's line beyond its corner, and its wall's width, where a contact on `line` ends at
 * that corner (`facingCorner`). Null when it isn't a contact there, or the other room's line runs on.
 */
export function contactCorner(derived, line, atEnd, end) {
  const found = facingCorner(derived, line, atEnd, end);
  if (!found) return null;
  const { corner, width, other, otherLine, otherAtEnd } = found;
  // The other room's stretch reaches its line's end there, past caps between, or past a block of
  // that room's own at the corner, no longer than its adjoining wall is wide.
  let reach = otherAtEnd ? other.to : other.from;
  const onLine = (entry) => entry.roomId === otherLine.roomId && entry.index === otherLine.index;
  const blocks = derived.pieces
    .filter((entry) => !entry.partition && entry.lines.length === 1)
    .flatMap((entry) => entry.lines)
    .filter((entry) => entry.to - entry.from <= width + SAME);
  const between = [...derived.caps, ...blocks].filter(onLine);
  for (let guard = 0; guard < between.length; guard++) {
    const cap = between.find((entry) =>
      otherAtEnd ? Math.abs(entry.from - reach) <= SAME : Math.abs(entry.to - reach) <= SAME
    );
    if (!cap) break;
    reach = otherAtEnd ? cap.to : cap.from;
  }
  const lineEnd = otherAtEnd ? otherLine.frame.length : 0;
  return Math.abs(reach - lineEnd) > SAME ? null : { corner, width };
}

/**
 * How a moved stretch whose end reaches a bent station reconnects there, or null (it slides as
 * today). `moved`: how far the line moves into its room at this end. `partner`: the end of the
 * stretch across the moved wall (a shared wall's), if any. `place`: where a growing stretch's jog
 * may stand (`retreatStation`).
 *
 * - The shared wall's stretch (a partner whose corner is there): the bend slides along the line
 *   beyond it until it would pass the other room's adjoining wall, then the junction return, a
 *   `junction` whose foot stands on the line beyond the bend. A shrinking room's return stands
 *   outside that wall, beyond the line's end. A growing room's stands on its room face, within the
 *   line: what lay between it and the bend was the shared wall's end (the other room's corner
 *   across it), which moves with the wall, so the corner squares up on the line beyond the bend,
 *   as the other room's does when it grows (`at`: that line's end at the bend).
 * - The room's own wall beyond the bend (no partner; the line beyond is the contact): a step
 *   square to it at the bend (a `jog` at the line's end), or where `place` steps it back. Where
 *   the bend is just past the shared wall's end (`sharedWallEnd`), a step in line with the other
 *   room's wall there (`step-in-line.js`); the same place at a corner, not a bend, is the room's
 *   own corner, which slides.
 */
export function bentStationEnd(derived, primary, end, moved, partner, place = (value) => value) {
  const { line, situation, atEnd } = end;
  if (situation.kind !== 'slide' || Math.abs(moved) <= SAME) return null;
  const vertex = vertexAt(primary, line, atEnd);
  const adjoining = situation.adjoining;
  if (!isStation(vertex) && (partner || !adjoining || !bends(line, adjoining))) return null;
  const last = atEnd ? line.frame.length : 0;
  const sign = atEnd ? 1 : -1;
  if (partner) {
    if (partner.situation.kind !== 'slide') return null;
    if (parallel(adjoining, partner.situation.adjoining)) return null;
    const square = junctionReturn(derived, line, partner, moved < 0);
    if (!square) return null;
    // Where the return's line and the moved line meet the line beyond the bend: the bend slides
    // along that line until it would pass the other room's wall (the return's line), as before.
    const foot = intersect(
      pointAt(line.frame, square.station),
      square.direction,
      adjoining.frame.start,
      adjoining.frame.tangent
    );
    const inward = {
      x: -line.outward * line.frame.normal.x * moved,
      y: -line.outward * line.frame.normal.y * moved,
    };
    const slid = intersect(
      { x: line.frame.start.x + inward.x, y: line.frame.start.y + inward.y },
      line.frame.tangent,
      adjoining.frame.start,
      adjoining.frame.tangent
    );
    if (!foot || !slid) return null;
    const bend = atEnd ? 0 : adjoining.frame.length;
    const [toFoot, toSlid] = [foot, slid].map((point) => along(adjoining.frame, point) - bend);
    // Slid the other way it would go into the shared wall itself (a slant the other way).
    if (Math.sign(toFoot) === Math.sign(toSlid) && Math.abs(toSlid) <= Math.abs(toFoot) + SAME)
      return null;
    const beyond = sign * (square.station - last);
    if (Math.abs(beyond) <= SAME) return null;
    const junction = { type: 'junction', station: square.station, direction: square.direction };
    if (beyond < -SAME) return { ...junction, foot, at: bend };
    // The return's foot on the line beyond the bend, short of that line's far end. At the far end,
    // where a step stands on the return's line, the step stays and reaches the moved line.
    const at = along(adjoining.frame, foot);
    const step = standingStep(derived, end, square, moved, at);
    if (step) return step;
    if (!(at > SAME && at < adjoining.frame.length - SAME)) return null;
    return { ...junction, foot, at };
  }
  const found = sharedWallEnd(derived, line, vertex, adjoining, atEnd);
  if (!found) return null;
  const inLine = !isStation(vertex) && stepInLine(line, adjoining, found)?.end(moved);
  if (inLine?.point) return { type: 'slide', point: inLine.point };
  if (inLine) return { type: 'junction', ...inLine, at: atEnd ? 0 : adjoining.frame.length };
  return { type: 'jog', station: place(last) };
}

/**
 * The step past a bend that a junction's return would stand on (chunk 6): the room's own wall
 * beyond the bend was moved, and its step stands where the return would, at the far end (`at`) of
 * the line beyond the bend. The step stays: the corner goes to where the moved line meets it, and
 * that short line leaves (`passes`). Null when there is no such step, or the moved line passes it.
 */
function standingStep(derived, end, square, moved, at) {
  const { line, situation, atEnd } = end;
  const { adjoining } = situation;
  if (Math.abs(at - (atEnd ? adjoining.frame.length : 0)) > SAME) return null;
  const step = neighbourLine(derived.lines, line, atEnd ? 2 : -2);
  if (!step || step === line || !parallel(step, { frame: { tangent: square.direction } }))
    return null;
  const point = intersect(
    pointAt(line.frame, 0, -line.outward * moved),
    line.frame.tangent,
    step.frame.start,
    step.frame.tangent
  );
  if (!point) return null;
  const reach = along(step.frame, point);
  if (atEnd ? reach >= step.frame.length - SAME : reach <= SAME) return null;
  // `station`, `direction`: the return's, for the other room's contact end (`bentPartnerFollow`).
  const { station, direction } = square;
  return { type: 'slide', point, passes: adjoining.edges.length, station, direction };
}

/**
 * How far the contact's end at this end follows the other room's corner along this line, when
 * that room's end is a bent station (`bentStationEnd`): its corner goes onto the return along this
 * room's adjoining wall, and the contact ends where that corner faces this room's moved line (as
 * G4b's `cornerFollow`, whose other corner slides along its own adjoining line). Zero otherwise.
 */
export function bentPartnerFollow(derived, primary, end, station, shift) {
  const { partner, line } = end;
  if (!partner || partner.stationary) return 0;
  const other = partner.line;
  const inward = {
    x: -other.outward * other.frame.normal.x,
    y: -other.outward * other.frame.normal.y,
  };
  const moved = shift.x * inward.x + shift.y * inward.y;
  const bent = bentStationEnd(derived, primary, partner, moved, end);
  if (!bent?.direction) return 0;
  const start = { x: other.frame.start.x + shift.x, y: other.frame.start.y + shift.y };
  const corner = intersect(
    start,
    other.frame.tangent,
    pointAt(other.frame, bent.station),
    bent.direction
  );
  if (!corner) return 0;
  const tangent = line.frame.tangent;
  return along(line.frame, corner) - (station + shift.x * tangent.x + shift.y * tangent.y);
}

/** Where the shared wall on `line` that is nearest one of its ends stops, as a station. */
export function contactEnd(derived, line, atEnd) {
  const end = atEnd ? line.frame.length : 0;
  return derived.pieces
    .filter((piece) => !piece.partition && piece.lines.length > 1)
    .flatMap((piece) => piece.lines)
    .filter((entry) => entry.roomId === line.roomId && entry.index === line.index)
    .map((entry) => (atEnd ? entry.to : entry.from))
    .sort((a, b) => Math.abs(a - end) - Math.abs(b - end))[0];
}

/**
 * The other room's adjoining line, and its wall's width, where the shared wall on the line `beyond`
 * the vertex `bend` ends there, for the room's own wall on `line`; else null. The vertex is a
 * station, or (chunk 6) just past the shared wall's end: on the outer side of that adjoining wall,
 * or, at a bend, anywhere across it (`step-in-line.js` puts it there).
 */
function sharedWallEnd(derived, line, bend, beyond, atEnd) {
  if (!bend || bend.editingCutId) return null;
  const at = isStation(bend) ? undefined : contactEnd(derived, beyond, !atEnd);
  const found = contactCorner(derived, beyond, !atEnd, at);
  if (!found || parallel(line, found.corner)) return null;
  if (isStation(bend)) return found;
  const outside = found.corner.outward * offset(found.corner.frame, bend);
  const from = bends(line, beyond) ? 0 : found.width;
  // A wall that close to the corner ends farther off along the slant.
  const [a, b] = [line.frame.tangent, beyond.frame.tangent];
  const slack = Math.min(SAME / Math.abs(a.x * b.y - a.y * b.x), found.width / 2);
  return found.width > 0 && outside >= from - slack && outside <= found.width + slack
    ? found
    : null;
}

/**
 * A step up to where a shared wall ends (`sharedWallEnd`): the room's own wall, moved off that
 * bend, whose step's far end is the bend and the line beyond it the contact. Null otherwise.
 */
function stepToBend(derived, primary, end) {
  const { line, situation, atEnd, partner } = end;
  const step = situation.adjoining;
  if (situation.kind !== 'slide' || partner || !step || parallel(step, line)) return null;
  const bend = vertexAt(primary, step, atEnd);
  const beyond = neighbourLine(derived.lines, line, atEnd ? 2 : -2);
  if (!beyond || beyond === line || parallel(beyond, line)) return null;
  // A scrap of a side almost in line with the shared wall is no step.
  if (bends(step, beyond)) return null;
  const found = sharedWallEnd(derived, line, bend, beyond, atEnd);
  if (!found) return null;
  const inLine = !isStation(bend) && bends(line, beyond) ? stepInLine(line, beyond, found) : null;
  return { step, bend, beyond, inLine };
}

/**
 * Where a step at this end of the room's own wall closes, one the wall can be dragged on from with
 * a step again (`bentStationEnd`). Null when there is none.
 */
export function closingBend(derived, primary, end) {
  const found = stepToBend(derived, primary, end);
  if (!found) return null;
  return isStation(found.bend) ? found.bend : (found.inLine?.outer ?? null);
}

/**
 * The room's own wall dragged past the bend its step stands on (W3 dragged up, then down past
 * where it was): the step closes at the bend and the drag goes on as from there
 * (`bentStationEnd`'s step for that wall), not along the line beyond the bend. A `junction` whose
 * return stands where `place` puts the step, its foot on the line through the bend; the bend
 * stays. On a square plan the same drag is a `shift` (the line beyond runs parallel). Just past the
 * shared wall's end, the bend goes where the step is in line with the other room's wall (`moves`),
 * or the wall ends on the line beyond, with no step. Null when the moved line doesn't pass the bend.
 */
export function steppedBendEnd(derived, primary, end, moved, place = (value) => value) {
  const found = stepToBend(derived, primary, end);
  if (!found) return null;
  const { line, atEnd } = end;
  const { step, bend, beyond } = found;
  const inLine = found.inLine?.end(moved);
  if (inLine?.point) return { type: 'slide', point: inLine.point, passes: step.edges.length };
  const inward = { x: -line.outward * line.frame.normal.x, y: -line.outward * line.frame.normal.y };
  const depth = (bend.x - line.frame.start.x) * inward.x + (bend.y - line.frame.start.y) * inward.y;
  if (Math.sign(depth) !== Math.sign(moved) || Math.abs(moved) <= Math.abs(depth) + SAME)
    return null;
  // The step's inner vertices (where another room's wall ended along it) leave with it.
  const passes = step.edges.length - 1;
  const closing = { type: 'junction', closes: bend.id, passes, stay: beyond };
  if (inLine) return { ...closing, ...inLine, moves: true };
  const station = place(along(line.frame, bend));
  const direction = step.frame.tangent;
  const foot = intersect(pointAt(line.frame, station), direction, bend, line.frame.tangent);
  if (!foot) return null;
  return { ...closing, station, direction, foot };
}

/**
 * The drag back of a return (a junction's, say): the moved line passes the return's far end and
 * meets the line beyond the return behind its start, within the stretch. The return closes: the
 * corner goes where the moved line meets the line beyond, which lengthens to it, and the return's
 * other vertices leave (`passes`). Null otherwise (the corner slides as today).
 */
export function closedReturn(derived, primary, run, atEnd, shift) {
  const lines = derived.lines;
  const { line, situation } = run.ends[atEnd ? 1 : 0];
  const { adjoining } = situation;
  if (situation.kind !== 'slide' || !adjoining) return null;
  // A step up to a bent station closes there (`steppedBendEnd`), never past it.
  if (stepToBend(derived, primary, run.ends[atEnd ? 1 : 0])) return null;
  const beyond = neighbourLine(lines, line, atEnd ? 2 : -2);
  if (!beyond || beyond === line || parallel(line, beyond) || parallel(adjoining, beyond))
    return null;
  const start = { x: line.frame.start.x + shift.x, y: line.frame.start.y + shift.y };
  const onReturn = intersect(
    start,
    line.frame.tangent,
    adjoining.frame.start,
    adjoining.frame.tangent
  );
  const point = intersect(start, line.frame.tangent, beyond.frame.start, beyond.frame.tangent);
  if (!onReturn || !point) return null;
  const reach = along(adjoining.frame, onReturn);
  const behind = along(beyond.frame, point);
  const passed = atEnd ? reach > adjoining.frame.length + SAME : reach < -SAME;
  const before = atEnd ? behind < -SAME : behind > beyond.frame.length + SAME;
  if (!passed || !before) return null;
  // The corner stays within the stretch's reach on the moved line.
  const at = along(line.frame, point);
  const within = atEnd
    ? at >= run.from + SAME && at <= line.frame.length + SAME
    : at <= run.to - SAME && at >= -SAME;
  if (!within) return null;
  return { type: 'slide', point, passes: adjoining.edges.length };
}

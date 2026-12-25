import { SAME, along, bends, offset, pointAt } from './grid.js';
import { intersect } from './stretch-ends.js';
import {
  contactEnd,
  facingCorner,
  isStation,
  neighbourLine,
  parallel,
  vertexAt,
} from './contact-bends.js';
import { pieceAtLineEnd } from './junction-allowance.js';
import { meetAt } from './corner-neighbours.js';

/**
 * A room's wall pushed out beside a slanted shared wall (chunk 6, decided 2026-12-24), and the bend
 * it leaves between two shared walls.
 */

const dot = (a, b) => a.x * b.x + a.y * b.y;

/** Two lines at a shallow angle, whichever way each runs. */
const almostInLine = (a, b) => Math.abs(dot(a.frame.tangent, b.frame.tangent)) > Math.SQRT1_2;

/** How far into its room a point lies from a line. */
const depth = (line, point) => -line.outward * offset(line.frame, point);

/** Two sides this close to meeting at their bend meet there: no step of a hair. */
const CLOSED = SAME * 2;

/**
 * How one end of a moved stretch reconnects at such a bend, or null (it goes on as elsewhere).
 *
 * @param {number} moved how far the stretch's line moves into its room at this end
 * @param {{x: number, y: number}} delta the edit's move, for a stretch with none of its own
 */
export function planSharedBend(derived, primary, run, atEnd, moved, delta) {
  const end = run.ends[atEnd ? 1 : 0];
  const { partner } = end;
  const across = run.partnerRuns?.[atEnd ? 1 : 0] || run.partnerRun;
  const into = (line, by) => -line.outward * dot(line.frame.normal, by);
  const other = partner && !partner.stationary ? into(partner.line, across?.delta || delta) : 0;
  return (
    stepAtSharedBend(derived, primary, end, moved, other, run.width ?? 0) ||
    followOuterFace(derived, end, moved) ||
    closeOnBend(derived, primary, end, moved) ||
    turnAsStepCloses(derived, end, moved, other)
  );
}

/**
 * The shared wall dragged back where the other room's step closes, while this room's side ends at a
 * corner past that bend (its stretch beyond was shorter than a step, and went): the side turns at the
 * bend again and follows the other room's wall up to the corner (`followOuterFace`).
 */
function turnAsStepCloses(derived, end, moved, partnerMoved) {
  const { line, situation, partner, atEnd } = end;
  const side = situation.adjoining;
  if (situation.kind !== 'slide' || !partner || end.bendMoves || moved >= -SAME) return null;
  const across = pastBend(derived, partner);
  if (!across?.step || !side || bends(line, side)) return null;
  if (Math.abs(partnerMoved - depth(partner.line, across.foot)) > CLOSED) return null;
  const { frame, outward } = across.other;
  const width = pieceAtLineEnd(derived, across.other, !partner.atEnd)?.width ?? 0;
  const face = pointAt(frame, 0, outward * width);
  const start = pointAt(line.frame, 0, -line.outward * moved);
  const bend = intersect(start, line.frame.tangent, face, frame.tangent);
  const foot = intersect(face, frame.tangent, side.frame.start, side.frame.tangent);
  const top = intersect(face, frame.tangent, line.frame.start, line.frame.tangent);
  if (!bend || !foot || !top || !(width > 0)) return null;
  // Its corner lies past the bend, or there is nothing to turn onto.
  if ((atEnd ? 1 : -1) * (along(line.frame, foot) - along(line.frame, bend)) <= SAME) return null;
  const station = along(line.frame, top);
  const at = atEnd ? 0 : side.frame.length;
  return { type: 'junction', station, direction: frame.tangent, foot, at, leaves: true };
}

/**
 * The room's own wall pushed out past the bend where the shared wall beside it ends: the room's
 * slanted side, running on, would enter the other room's wall there. It turns at that wall's outer
 * face and follows it, as on a square plan, where the two are in line. Null when the side stays
 * clear of that wall (a slant the other way, a square plan) or the other room turns a corner there.
 *
 * @param {Object} derived the derivation before the edit
 * @param {Object} end the moved stretch's end (`prepareEnds`)
 * @param {number} moved how far the wall moves into its room (negative: pushed out)
 * @returns {Object|null} a `junction` whose foot is the bend (`reconnectEnd`)
 */
function followOuterFace(derived, end, moved) {
  const { line, situation, atEnd, partner } = end;
  const side = situation.adjoining;
  if (situation.kind !== 'slide' || partner || !side || moved >= -SAME) return null;
  // A wall that runs almost along the side would slide far down that face: it steps, as elsewhere.
  if (almostInLine(line, side)) return null;
  const found = facingCorner(derived, side, !atEnd);
  if (!found?.width || !almostInLine(side, found.corner)) return null;
  const { frame, outward } = found.corner;
  const ownLine = side.frame.tangent;
  const start = pointAt(line.frame, 0, -line.outward * moved);
  const slid = intersect(start, line.frame.tangent, side.frame.start, ownLine);
  if (!slid || outward * offset(frame, slid) >= found.width - SAME) return null;
  const face = pointAt(frame, 0, outward * found.width);
  const foot = intersect(face, frame.tangent, side.frame.start, ownLine);
  const top = intersect(face, frame.tangent, line.frame.start, line.frame.tangent);
  if (!foot || !top) return null;
  // The wall passes the bend: beyond the room's corner (a thicker wall's face would meet the side
  // within the shared wall), and short of where the wall goes.
  const past = (point) => {
    const reach = along(side.frame, point);
    return atEnd ? -reach : reach - side.frame.length;
  };
  if (past(foot) < -SAME || past(slid) <= past(foot) + SAME) return null;
  const at = atEnd ? 0 : side.frame.length;
  const station = along(line.frame, top);
  return { type: 'junction', station, direction: frame.tangent, foot, at, marks: true };
}

/**
 * The room's own wall pushed in again onto such a bend: its side along the other room's wall is gone,
 * and the bend with it, so the wall's corner stands there (past it, `closedReturn`).
 */
function closeOnBend(derived, primary, end, moved) {
  const { line, situation, atEnd, partner } = end;
  const side = situation.adjoining;
  if (situation.kind !== 'slide' || partner || !side || moved <= SAME) return null;
  const beyond = neighbourLine(derived.lines, line, atEnd ? 2 : -2);
  if (!beyond || beyond === line || !bends(side, beyond) || parallel(side, beyond)) return null;
  if (!isStation(vertexAt(primary, side, atEnd))) return null;
  const bend = pointAt(side.frame, atEnd ? side.frame.length : 0);
  if (Math.abs(depth(line, bend) - moved) > SAME) return null;
  if (![side, beyond].every((entry) => contactEnd(derived, entry, !atEnd) !== undefined))
    return null;
  return { type: 'slide', point: bend, passes: side.edges.length };
}

/**
 * Past one end of a room's line: the line it bends onto (`other`), and the step between the two if
 * one stands there. Null where the outline turns a corner.
 */
export function pastBend(derived, { line, situation, atEnd }) {
  const next = situation.adjoining;
  if (situation.kind !== 'slide' || !next) return null;
  const step = bends(line, next) ? null : next;
  const other = step ? neighbourLine(derived.lines, line, atEnd ? 2 : -2) : next;
  if (!other || other === line || !bends(line, other) || parallel(line, other)) return null;
  return { step, other, foot: pointAt(other.frame, atEnd ? 0 : other.frame.length) };
}

/** A shared wall between the two lines. */
const shared = (derived, a, b) =>
  derived.pieces.some((piece) =>
    [a, b].every((line) =>
      piece.lines.some((entry) => entry.roomId === line.roomId && entry.index === line.index)
    )
  );

/**
 * Where a room's two sides meet with no step: at its own foot, or, where its step stands a wall
 * farther along (the room that shrank), across from the other room's foot.
 */
function bendOf(end, own, across) {
  const { line, atEnd } = end;
  const { frame } = own.other;
  const reach = (point) => (atEnd ? 1 : -1) * along(line.frame, point);
  const width = Math.abs(offset(across.other.frame, frame.start));
  const cos = Math.abs(dot(line.frame.tangent, frame.tangent));
  const mitre = (width * Math.sqrt(1 - cos * cos)) / cos;
  if (reach(own.foot) <= reach(across.foot) + mitre + SAME) return own.foot;
  const opposite = pointAt({ ...line.frame, start: across.foot }, 0, -line.outward * width);
  return intersect(opposite, line.frame.tangent, frame.start, frame.tangent) || own.foot;
}

/**
 * Two shared walls that meet at a bend of both rooms, one of them moved: a step between them there,
 * as between two in line. A room steps at its bend; one that shrinks while the other grows, a wall's
 * width beyond, clear of the other's step. A step already there goes along, closes at the bend, or
 * changes sides past it. Sliding the bend along the other wall instead would carry it 1 / sin(turn)
 * times the drag. Null anywhere else, where the other wall moves too (a thickness), and at a bend
 * drawn as a corner of both rooms (no station), which slides.
 *
 * @param {number} moved how far the wall moves into this room, and `partnerMoved` into the other
 * @param {number} width the moved wall's thickness
 * @returns {Object|null} how the end reconnects (`reconnectEnd`), with `at`, that end of `other`
 */
function stepAtSharedBend(derived, primary, end, moved, partnerMoved, width) {
  const { line, atEnd, partner } = end;
  if (!partner || end.bendMoves || Math.abs(moved) <= SAME) return null;
  const [own, across] = [pastBend(derived, end), pastBend(derived, partner)];
  if (!own || !across || !parallel(own.other, across.other)) return null;
  // A short side and a step can part the two faces along the wall: a wall's width apart is enough.
  const apart = Math.abs(offset(across.other.frame, own.other.frame.start));
  const beyond = pieceAtLineEnd(derived, own.other, !atEnd)?.width ?? 0;
  const faces = (own.step || across.step) && Math.abs(apart - beyond) <= CLOSED;
  if (!faces && !shared(derived, own.other, across.other)) return null;
  const { step, other, foot } = own;
  const vertices = [
    vertexAt(primary, line, atEnd),
    vertexAt(primary, other, !atEnd),
    vertexAt(primary, across.other, !partner.atEnd),
  ];
  if (vertices.some((vertex) => vertex?.editingCutId) || !vertices.some(isStation)) return null;

  const bend = bendOf(end, own, across);
  const partnerBend = bendOf(partner, across, own);
  const past = moved - depth(line, bend);
  const partnerPast = partnerMoved - depth(partner.line, partnerBend);
  const { tangent, normal } = line.frame;
  const start = pointAt(line.frame, 0, -line.outward * moved);
  const meets = (entry) => intersect(start, tangent, entry.frame.start, entry.frame.tangent);
  // Closed: the two sides meet again, at the step's foot or where it is no more.
  if (Math.abs(past) <= CLOSED) {
    const point = meets(other);
    const stays = Math.hypot(point.x - foot.x, point.y - foot.y) <= SAME;
    const passes = step ? step.edges.length - (stays ? 1 : 0) : 0;
    return { type: 'slide', point, passes, marks: !stays };
  }
  const was = step ? -depth(line, bend) : 0;
  if (step && Math.abs(was) > CLOSED && was * past > 0) return { type: 'slide' };

  const beside = past > 0 && partnerPast < -CLOSED;
  const shift = beside ? (atEnd ? width : -width) : 0;
  const station = along(line.frame, beside ? partnerBend : bend) + shift;
  const at = atEnd ? 0 : other.frame.length;
  const target = intersect(
    pointAt(line.frame, station),
    normal,
    other.frame.start,
    other.frame.tangent
  );
  const stands = Math.hypot(target.x - foot.x, target.y - foot.y) <= SAME * 2;
  if (stands && !step) return { type: 'jog', station: atEnd ? line.frame.length : 0, at };
  if (stands) return { type: 'slide', point: meets(step), passes: step.edges.length - 1 };
  // The sides' stations the step passes leave, and an old step with them.
  const reach = along(other.frame, target);
  const gone = step ? step.edges.length : 0;
  if (atEnd ? reach < other.frame.length - SAME : reach > SAME) {
    const passed = other.edges.filter((edge) =>
      atEnd ? edge.to <= reach + SAME : edge.from >= reach - SAME
    );
    const passes = gone + passed.length;
    return { type: 'junction', station, direction: normal, foot: target, passes, at };
  }
  // The side beyond the bend is too short for the step: it goes, as on a square plan.
  const next = neighbourLine(derived.lines, line, (atEnd ? 1 : -1) * (step ? 3 : 2));
  const point = next && next !== line && meets(next);
  return point ? { type: 'slide', point, passes: gone + other.edges.length } : null;
}

/**
 * Two walls that meet at a bend and get thicker or thinner in one edit: each room's bend goes
 * straight to where its two moved sides meet. One after the other, the first slid it 1 / sin(turn)
 * times the change, past the end of a short second one.
 */
export function bendsMeet(derived, runs) {
  for (const first of runs) {
    const past = first.ends[1].bendMoves && pastBend(derived, first.ends[1]);
    const second = past && !past.step && runs.find((run) => run.line === past.other);
    if (!second || !second.ends[0].bendMoves) continue;
    const [a, b] = [first, second].map(({ line, delta }) => ({
      start: { x: line.frame.start.x + delta.x, y: line.frame.start.y + delta.y },
      tangent: line.frame.tangent,
    }));
    const point = intersect(a.start, a.tangent, b.start, b.tangent);
    if (point) meetAt(first, second, point, { type: 'slide', point, out: first.line.frame.end });
  }
}

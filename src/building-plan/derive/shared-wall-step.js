import { SAME, along, bends, offset, pointAt } from './grid.js';
import { intersect } from './stretch-ends.js';
import { stepInLine } from './step-in-line.js';
import { contactCorner, contactEnd, neighbourLine, parallel } from './contact-bends.js';

/**
 * A slanted shared wall dragged past the end of the room's own wall beside it (chunk 6, agreed
 * 2026-12-22): that wall, which stands still, ends where the two walls stand now, by the rule its own
 * drag goes by (`stepInLine`): with a step on either side of the other room's adjoining wall, or on
 * the shared wall's line with none. Without it the shared wall's corner runs along the still wall,
 * 1 / sin(turn) times the drag.
 */

/** A Split holds that end of the line: what was drawn from it stays (as in `sharedWallEnd`). */
const cutAt = (line, atEnd) =>
  line.cuts.some(({ station }) => Math.abs(station - (atEnd ? line.frame.length : 0)) <= SAME);

/** The step runs along the line the rule puts it on. */
const standsAt = (step, { foot }) => Math.abs(offset(step.frame, foot)) <= SAME * 2;

/**
 * The room's own wall beyond a moved shared stretch's end (`own`, its line), the step between them
 * if there is one, and the other room's adjoining wall there (`found`). Null when there is no such
 * wall, or it doesn't end by the rule: a step standing elsewhere was drawn so.
 */
function wallBeside(derived, { line, situation, atEnd, partner }) {
  const next = situation.adjoining;
  if (situation.kind !== 'slide' || !partner || !next) return null;
  const step = bends(line, next) ? null : next;
  const own = step ? neighbourLine(derived.lines, line, atEnd ? 2 : -2) : next;
  if (!own || own === line || !bends(line, own) || parallel(line, own)) return null;
  if (cutAt(line, atEnd) || (step && cutAt(step, atEnd))) return null;
  const found = contactCorner(derived, line, atEnd, contactEnd(derived, line, atEnd));
  if (!found?.width || parallel(own, found.corner)) return null;
  const now = stepInLine(own, line, found)?.end(0);
  if (!now || Boolean(now.point) === Boolean(step) || (step && !standsAt(step, now))) return null;
  return { own, step, found, now };
}

/**
 * How the end of a moved shared stretch reconnects when the drag takes the wall beside it from one of
 * the three to another; null otherwise (it moves as today).
 *
 * @param {Object} derived the derivation before the edit
 * @param {Object} end the moved stretch's end (`prepareEnds`)
 * @param {number} moved how far the shared wall moves into this room
 * @returns {Object|null} a `slide` to a point, or a `junction` whose return stands on the step's line,
 *   with `own`, the still wall's line (`reconnectEnd`)
 */
export function sharedWallStepEnd(derived, end, moved) {
  const beside = Math.abs(moved) > SAME && wallBeside(derived, end);
  if (!beside) return null;
  const { line, atEnd } = end;
  const { own, step, found, now } = beside;
  const start = pointAt(line.frame, 0, -line.outward * moved);
  const then = stepInLine(own, { ...line, frame: { ...line.frame, start } }, found)?.end(0);
  if (!then) return null;
  if (now.point ? then.point : !then.point && Math.abs(now.station - then.station) <= SAME)
    return null;
  // A wall that would keep no length isn't one that ends there: a piece as short as the other room's
  // wall is wide, between the shared wall and another step (c1, W3 out and in again).
  const at = then.point ? along(own.frame, then.point) : then.station;
  if ((atEnd ? own.frame.length - at : at) <= SAME) return null;
  // The step's far end leaves with it; a new one's foot stands on the still wall's line.
  const passes = step ? step.edges.length : 0;
  if (then.point) return { type: 'slide', point: then.point, passes };
  const foot = pointAt(own.frame, then.station);
  const top = intersect(foot, then.direction, line.frame.start, line.frame.tangent);
  if (!top) return null;
  const { direction } = then;
  const station = along(line.frame, top);
  return { type: 'junction', station, direction, foot, passes, leaves: true, own };
}

/**
 * The points a moved shared stretch's line passes through where the wall beside it changes from one of
 * the three to another: on that wall's line, at either side of the other room's adjoining wall. A
 * drag that close to one lands on it (`stopDistance`).
 */
export function sharedWallStops(derived, run) {
  return (run.ends || []).flatMap((end) => {
    const beside = wallBeside(derived, end);
    if (!beside) return [];
    const { own, found } = beside;
    const { frame, outward } = found.corner;
    return [0, found.width]
      .map((side) =>
        intersect(
          pointAt(frame, 0, outward * side),
          frame.tangent,
          own.frame.start,
          own.frame.tangent
        )
      )
      .filter(Boolean);
  });
}

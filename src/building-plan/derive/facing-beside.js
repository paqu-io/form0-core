import { SAME, along, bends, offset, pointAt } from './grid.js';
import { anchorAt } from './line-spans.js';
import { neighbourLine } from './contact-bends.js';
import { inward } from './face-plans.js';
import { intersect } from './stretch-ends.js';

/**
 * A wall beside another room's that isn't one shared wall with it (chunk 15, decided 2027-01-01): a few
 * degrees off parallel, where a slanted shared wall goes on past its bend, or an outside wall's
 * thickness away where a shared one is thinner. A push runs into the other room. Refused, it is tried
 * again with that room's side across giving way, as a shared wall's does (`takesFacing`, which
 * `session.js` adds). Only where that room has a place for a step at each end.
 */

/** Shorter than this (m), what gives way would be a sliver in its room, not a step. */
const SHORTEST = 0.01;
/** They stand a wall's thickness apart at their nearest, or up to a quarter more: no walls farther off. */
const REACH = 1.25;

const dot = (a, b) => a.x * b.x + a.y * b.y;
const scaled = ({ x, y }, by) => ({ x: x * by, y: y * by });

/** The widest wall on a stretch's side of its line. */
const widthOf = ({ pieces }, { roomId, line, from, to }) =>
  Math.max(
    0,
    ...pieces
      .filter(({ lines }) =>
        lines.some(
          (entry) =>
            entry.roomId === roomId &&
            entry.index === line.index &&
            entry.from < to - SAME &&
            entry.to > from + SAME
        )
      )
      .map(({ width }) => width)
  );

/**
 * How what gives way ends where its line does (`atEnd`): at a bend, a step a wall's thickness farther
 * on, clear of the pushed room's new corner; at a corner it slides along the next side.
 *
 * @returns {Object|null|undefined} an end for `ownEnds`; null: as any moved stretch's; undefined: no place
 */
function stepPast(derived, line, atEnd, width, goes) {
  const next = neighbourLine(derived.lines, line, atEnd ? 1 : -1);
  const { frame } = next;
  if (!bends(line, next)) {
    // Past the end of a short side there, the whole side beyond it would move.
    const into = (atEnd ? 1 : -1) * dot(frame.tangent, inward(line)) * frame.length;
    return into > SAME && into <= goes + SAME ? undefined : null;
  }
  const last = atEnd ? line.frame.length : 0;
  const station = last + (atEnd ? width : -width);
  const direction = line.frame.normal;
  const top = pointAt(line.frame, station);
  const foot = intersect(top, direction, frame.start, frame.tangent);
  const at = foot ? along(frame, foot) : 0;
  if (at <= SAME || at >= frame.length - SAME) return undefined;
  // A short push meets the side past the bend before that: no step, the bend slides along it.
  if (dot({ x: foot.x - top.x, y: foot.y - top.y }, inward(line)) >= goes - SAME)
    return { type: 'slide' };
  const inner = last + (atEnd ? -2 : 2) * SAME;
  const jogAnchor = anchorAt(line, inner, inner) || null;
  return { type: 'junction', station, direction, foot, at: atEnd ? 0 : frame.length, jogAnchor };
}

/**
 * The other rooms' sides across from a pushed stretch that give way to it, as runs for `editRuns`, each
 * with how far it goes (`delta`) and how far off its ends' partners may stand (`reach`).
 *
 * @param {Object} derived
 * @param {Object} stretch the pushed one (`locateFace`)
 * @param {number} distance outward, positive
 */
export function facingBeside(derived, stretch, distance) {
  const { frame } = stretch.line;
  const own = widthOf(derived, stretch);
  const runs = [];
  for (const { partition, lines, width: thickness, subjectId } of derived.pieces) {
    const [side] = lines;
    if (partition || lines.length > 1 || !side.roomId || side.roomId === stretch.roomId) continue;
    const line = derived.lines.find(
      ({ roomId, index }) => roomId === side.roomId && index === side.index
    );
    // Facing each other, less than 45 degrees off.
    const cos = -dot(frame.tangent, line.frame.tangent);
    if (cos <= Math.SQRT1_2) continue;
    const points = [stretch.to, stretch.from].map((station) => pointAt(frame, station));
    const ends = points.map((point) => along(line.frame, point));
    const from = Math.max(ends[0], side.from);
    const to = Math.min(ends[1], side.to);
    if (to - from < SHORTEST) continue;
    const gapAt = (station) =>
      offset(stretch.line.frame, pointAt(line.frame, station)) * stretch.line.outward;
    const gaps = [from, to].map(gapAt);
    const nearest = Math.min(...gaps);
    const width = Math.max(thickness, own);
    if (nearest <= SAME || nearest > width * REACH) continue;
    // As far as the pushed wall, and where they aren't parallel a wall's thickness clear of it, all
    // along (up to a step's width past each end) and once rounded.
    const clear = Math.min(
      gapAt(Math.max(ends[0], from - width)),
      gapAt(Math.min(ends[1], to + width))
    );
    const rounding = Math.abs(gaps[0] - gaps[1]) > SAME ? SAME : 0;
    const goes = Math.max(distance, (width + rounding - clear + distance) / cos);
    const ownEnds = [false, true].map((atEnd) => {
      const reaches = Math.abs((atEnd ? to : from) - (atEnd ? line.frame.length : 0)) <= SAME;
      return reaches ? stepPast(derived, line, atEnd, width, goes) : null;
    });
    if (ownEnds.includes(undefined)) continue;
    const delta = scaled(inward(line), goes);
    const reach = Math.max(...gaps) * 1.1;
    runs.push({ roomId: line.roomId, line, from, to, width, subjectId, delta, reach, ownEnds });
  }
  return runs;
}

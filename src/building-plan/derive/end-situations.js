import { SAME, along, parallelTo } from './grid.js';
import { sameCapAnswers } from './caps.js';

const dot = (a, b) => a.x * b.x + a.y * b.y;

const roomLinesOf = (lines, roomId) =>
  lines.filter((line) => line.roomId === roomId).sort((a, b) => a.index - b.index);
const neighbourLine = (lines, line, step) => {
  const own = roomLinesOf(lines, line.roomId);
  return own[(own.indexOf(line) + step + own.length * 2) % own.length];
};

/**
 * How a moved stretch of a room line reconnects at one end (`atEnd`: its end, else its start):
 *
 * - `straight`: the line continues past the stretch, which then needs a jog.
 * - `slide`: the line turns at a corner there; the corner slides along the adjoining line.
 * - `shift`: the line ends at a right-angle jog to a parallel continuation in the same direction
 *   (a step made by an earlier edit); the jog is placed again, or removed.
 *
 * Caps between the stretch end and the line end move with the stretch (`reach`): they are the
 * junction a previous edit left, not walls of their own. So does a junction's corner block (G9,
 * `cornerReach`) when `pieces` and `subjects` are given.
 */
export function endSituation(lines, caps, line, station, atEnd, pieces = null, subjects = null) {
  const length = line.frame.length;
  const onLine = caps.filter((cap) => cap.roomId === line.roomId && cap.index === line.index);
  let reach = station;
  for (let guard = 0; guard < onLine.length; guard++) {
    const cap = onLine.find((entry) =>
      atEnd
        ? Math.abs(entry.from - reach) <= SAME && entry.to > reach
        : Math.abs(entry.to - reach) <= SAME && entry.from < reach
    );
    if (!cap) break;
    reach = atEnd ? cap.to : cap.from;
  }
  const step = atEnd ? 1 : -1;
  const next = neighbourLine(lines, line, step);
  if (pieces && subjects && (atEnd ? reach < length - SAME : reach > SAME))
    reach = cornerReach(pieces, caps, subjects, line, next, reach, atEnd) ?? reach;
  if (atEnd ? reach < length - SAME : reach > SAME) return { kind: 'straight', reach: station };
  const beyond = neighbourLine(lines, line, 2 * step);
  const square =
    Math.abs(along(line.frame, next.frame.start) - along(line.frame, next.frame.end)) <= SAME;
  const continues =
    beyond !== line &&
    dot(line.frame.tangent, beyond.frame.tangent) > 0 &&
    parallelTo(line.frame, beyond.frame.start, beyond.frame.end);
  if (square && continues) return { kind: 'shift', reach, jog: next, continuation: beyond };
  // A return along another wall (not square) to a parallel continuation can close the same way.
  return { kind: 'slide', reach, adjoining: next, ...(continues ? { continuation: beyond } : {}) };
}

/**
 * G9 (2026-12-02): the corner block of a junction at the line's end moves with the stretch, as caps
 * do. A push of a Split portion into the neighbour leaves one in the neighbour, where the new step
 * meets the pushed portion: a wall of that room alone (its material no other wall covers), from
 * the stretch's end to the line's end, no longer than the wall on the next line is wide there (on a
 * slant longer, by the slant of that wall and of the moved wall's square end).
 * Left behind by the drag back, it would be a slit inside the room (M7). Only a block with no
 * answers of its own beyond the moved stretch's wall's (`sameCapAnswers`, as a cap) moves: one
 * kept a wall by its own answers stays, and the drag refuses as before.
 *
 * @returns {number|null} The line's end, when the stretch reaches it so; else null.
 */
function cornerReach(pieces, caps, subjects, line, next, reach, atEnd) {
  const end = atEnd ? line.frame.length : 0;
  const entryOn = (piece, target) =>
    piece.lines.find((entry) => entry.roomId === target.roomId && entry.index === target.index);
  const covering = (target, station) =>
    pieces.find((piece) => {
      const entry = entryOn(piece, target);
      return entry && entry.from - SAME <= station && station <= entry.to + SAME;
    });
  const block = pieces.find((piece) => {
    const entry = piece.lines.length === 1 && entryOn(piece, line);
    return (
      entry &&
      Math.abs((atEnd ? entry.from : entry.to) - reach) <= SAME &&
      Math.abs((atEnd ? entry.to : entry.from) - end) <= SAME
    );
  });
  if (!block) return null;
  const moving = covering(line, atEnd ? reach - SAME * 2 : reach + SAME * 2);
  if (!moving || !sameCapAnswers(subjects.get(block.subjectId), subjects.get(moving.subjectId)))
    return null;
  // The wall on the next line at the corner: a piece, or the source of a cap there.
  const corner = atEnd ? 0 : next.frame.length;
  const jog =
    covering(next, corner) ||
    caps.find(
      (cap) =>
        cap.roomId === next.roomId &&
        cap.index === next.index &&
        cap.from - SAME <= corner &&
        corner <= cap.to + SAME
    )?.source;
  if (!jog) return null;
  const cos = Math.abs(dot(line.frame.tangent, next.frame.tangent));
  const sin = Math.sqrt(1 - cos * cos);
  const width = jog.width ?? 0;
  const longest = sin < 0.5 ? width : (width + (moving.width ?? 0) * cos) / sin;
  return Math.abs(end - reach) <= longest + SAME ? end : null;
}

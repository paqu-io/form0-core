import { SAME, along, parallelTo } from './grid.js';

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
 * junction a previous edit left, not walls of their own.
 */
export function endSituation(lines, caps, line, station, atEnd) {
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
  if (atEnd ? reach < length - SAME : reach > SAME) return { kind: 'straight', reach: station };
  const step = atEnd ? 1 : -1;
  const next = neighbourLine(lines, line, step);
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

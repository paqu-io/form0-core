import { SAME, along, pointAt } from './grid.js';
import { facingGap } from './contact-window.js';
import { annotateLines } from './line-spans.js';
import { roomLines } from './room-lines.js';

/**
 * A shared wall gets thicker or thinner by one room's face, the other room standing still (chunk 6,
 * 2026-12-23). On a slant the moved face slides along its room's side wall, so the wall ends further
 * along the standing room's line, or less far: the strip in between goes to the wall that is there
 * now, and no wall of a few centimetres is left with the other's answers. On a square plan the end
 * stays where it was.
 *
 * A strip with an opening on it, or that would take all of the other wall there, stays as it is.
 *
 * @param {Object} standing the shared wall's stretch of the standing room's line before the change:
 *   `{roomId, line, from, to, subjectId}`
 * @param {string} movedRoomId the room whose face moved
 */
export function standingEndsFollow(primary, standing, movedRoomId, createId) {
  const lines = annotateLines(primary.rooms.flatMap(roomLines), primary);
  const line = lines.find(
    (entry) => entry.roomId === standing.roomId && entry.index === standing.line.index
  );
  const ends = line && wallEnds(lines, line, standing, movedRoomId);
  if (!ends) return;
  for (const [was, now, outward] of [
    [standing.from, ends[0], -1],
    [standing.to, ends[1], 1],
  ]) {
    if (Math.abs(now - was) <= SAME) continue;
    const rowAt = (side) =>
      line.anchors.find(({ from, to }) => Math.abs((side < 0 ? to : from) - was) <= SAME);
    const [wall, next] = [rowAt(-outward), rowAt(outward)];
    const grows = (now - was) * outward > 0;
    if (wall?.subjectId !== standing.subjectId || !next || next.subjectId === wall.subjectId)
      continue;
    const [taker, giver] = grows ? [wall, next] : [next, wall];
    handOver(primary, line, [Math.min(was, now), Math.max(was, now)], taker, giver, createId);
  }
}

/** Where the wall's moved row ends, on the standing line. */
function wallEnds(lines, line, { from, to, subjectId }, movedRoomId) {
  const spans = lines
    .filter((other) => other.roomId === movedRoomId && facingGap(line, other))
    .flatMap((other) =>
      other.anchors
        .filter((anchor) => anchor.subjectId === subjectId)
        .map((anchor) =>
          [anchor.from, anchor.to]
            .map((station) => along(line.frame, pointAt(other.frame, station)))
            .sort((a, b) => a - b)
        )
    )
    .filter(([a, b]) => Math.min(b, to) - Math.max(a, from) > SAME);
  if (!spans.length) return null;
  return [
    Math.max(0, Math.min(...spans.map(([a]) => a))),
    Math.min(line.frame.length, Math.max(...spans.map(([, b]) => b))),
  ];
}

function handOver(primary, line, [from, to], taker, giver, createId) {
  const edge = line.edges.find((entry) => entry.from <= from + SAME && entry.to >= to - SAME);
  const anchor =
    edge &&
    primary.anchors.find((entry) => entry.faceId === giver.faceId && entry.edgeId === edge.id);
  const goesOn = giver.to - giver.from > to - from + SAME;
  if (!anchor || !goesOn || openingOn(primary, giver, edge, from, to)) return;
  if (Math.abs(giver.from - from) <= SAME) anchor.from = to - edge.from;
  else anchor.to = from - edge.from;
  primary.anchors.push({
    subjectId: taker.subjectId,
    faceId: createId(),
    roomId: line.roomId,
    edgeId: edge.id,
    from: from - edge.from,
    to: to - edge.from,
    bindingId: null,
    lineage: { jogOriginFaceId: taker.faceId },
  });
}

/** An opening on the row lies over this stretch of the line (openings count from the edge's start). */
const openingOn = (primary, row, edge, from, to) =>
  (primary.subjects.get(row.subjectId)?.openings || []).some(
    (opening) =>
      opening.faceId === row.faceId &&
      Math.min(edge.from + opening.from + opening.width, to) -
        Math.max(edge.from + opening.from, from) >
        SAME
  );

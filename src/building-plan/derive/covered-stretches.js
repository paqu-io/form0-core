import { SAME, along, bends, offset, pointAt } from './grid.js';
import { clearAnswers } from './side-resets.js';

const onLine = (a, b) => a.roomId === b.roomId && a.index === b.index;
const touches = (a, b) => Math.abs(a.to - b.from) <= SAME || Math.abs(a.from - b.to) <= SAME;
const lengthOf = (piece) => piece.line.to - piece.line.from;

/**
 * Covered stretches that are part of an outside wall of their room (chunk 6, 2026-12-21): the wall
 * goes on in line with the stretch, no thicker than it (so no material is added), and the stretch
 * has no answers of its own beside it (`alike`). A plan drawn that way has one wall there; a drag
 * back left a stub a longer drag did not. A stretch next to one already joined goes on with it.
 * A stretch that ends at a Split is never covered (`separateCaps`), so none lies between.
 *
 * @param {Array<Object>} covered The covered pieces, on the candidates' own lines.
 * @param {Array<Object>} pieces Every boundary piece.
 * @param {(piece: Object, wall: Object) => boolean} alike
 * @returns {Map<Object, Object>} The wall's piece by stretch.
 */
export function stretchesInLine(covered, pieces, alike) {
  const joined = new Map();
  const open = new Set(covered);
  for (let changed = true; changed; ) {
    changed = false;
    for (const piece of open) {
      const [wall] = pieces
        .filter(
          (other) =>
            other !== piece &&
            other.exposure === 'exterior' &&
            onLine(other.line, piece.line) &&
            touches(other.line, piece.line)
        )
        .map((other) => (covered.includes(other) ? joined.get(other) : other))
        .filter((other) => other && other.width <= piece.width + SAME && alike(piece, other))
        .sort((a, b) => lengthOf(b) - lengthOf(a));
      if (!wall) continue;
      joined.set(piece, wall);
      open.delete(piece);
      changed = true;
    }
  }
  return joined;
}

/**
 * A covered stretch's wall goes on elsewhere, in the stretch's room (chunk 6, rule (b) of
 * 2026-11-23): its answers stay with that wall, its side towards the room included, so the stretch
 * loses nothing. In a settled plan each wall is one piece: this is an edit leaving a stretch
 * behind.
 *
 * @param {Object} piece The covered piece.
 * @param {Array<Object>} walls Every boundary piece that is not covered.
 */
export const wallGoesOn = (piece, walls) =>
  piece.subjectId != null &&
  walls.some(
    (other) =>
      other !== piece &&
      other.subjectId === piece.subjectId &&
      other.lines.some((entry) => entry.roomId === piece.line.roomId)
  );

const overlaps = (a, b) => Math.min(a.to, b.to) - Math.max(a.from, b.from) > SAME;

/**
 * The edit moved the whole stretch to where it lies, and its wall goes on along the same line: two
 * walls a drag parted are one again (2026-12-22). Such a stretch is part of the wall it now lies in
 * line with, whatever it holds. One that stood still while its wall left it stays a cap.
 */
export const movedWithWall = (primary, line, piece, walls) =>
  line.edges
    .filter((edge) => overlaps(edge, piece.line))
    .every((edge) => primary.movedEdges?.has(edge.id)) &&
  walls.some((other) =>
    other.lines.some(
      (entry) =>
        onLine(entry, piece.line) &&
        line.anchors.some(
          (anchor) => anchor.subjectId === piece.subjectId && overlaps(anchor, entry)
        )
    )
  );

/**
 * The stretch was `wall`'s cap before the edit: an earlier one left it there by a wall with other
 * answers, so it is not part of `wall` (`stretchesInLine`). It stays a cap, for the wall that left
 * it to take back, instead of lengthening `wall` at the next edit elsewhere.
 */
export const wasCapOf = (primary, line, piece, wall) =>
  piece.subjectId == null &&
  (primary.coveredEdges || []).some(({ roomId, edgeId, wallId }) => {
    const edge = roomId === line.roomId && line.edges.find((entry) => entry.id === edgeId);
    return (
      edge &&
      wallId === wall.subjectId &&
      Math.min(edge.to, piece.line.to) - Math.max(edge.from, piece.line.from) > SAME
    );
  });

/** The stretch reaches an end of its line where the room's outline only bends. */
export function endsAtBend(piece, line, lines) {
  const own = lines
    .filter(({ roomId }) => roomId === line.roomId)
    .sort((a, b) => a.index - b.index);
  const beside = (step) => own[(own.indexOf(line) + step + own.length) % own.length];
  return (
    (piece.line.from <= SAME && bends(line, beside(-1))) ||
    (piece.line.to >= line.frame.length - SAME && bends(line, beside(1)))
  );
}

/**
 * The stretch lies inside the end of the shared wall next to it (chunk 6, 2026-12-23): the room's
 * side wall at the corner beyond it, carried on across the shared wall, still meets the other room's
 * face within the shared run. A shared wall ends square, so on a slant a strip is left between that
 * end and the corner, longer the thicker the wall; on a square plan there is none. Where the line only
 * bends into the next wall, there is no such corner, and the stretch is an outside wall.
 *
 * @param {{line: Object}} piece An outside stretch at a corner of its room's line.
 * @param {Object} line Its line.
 */
export function insideSharedEnd(piece, line, pieces, lines) {
  const { frame, outward, roomId } = line;
  const own = lines.filter((entry) => entry.roomId === roomId).sort((a, b) => a.index - b.index);
  const beside = (step) => own[(own.indexOf(line) + step + own.length) % own.length];
  const corners = [
    { at: 0, side: beside(-1), reaches: piece.line.from <= SAME },
    { at: frame.length, side: beside(1), reaches: piece.line.to >= frame.length - SAME },
  ];
  return corners.some(({ at, side, reaches }) => {
    if (!reaches || bends(line, side)) return false;
    const { x, y } = side.frame.tangent;
    const corner = pointAt(frame, at);
    const across = outward * offset(frame, { x: corner.x + x, y: corner.y + y });
    if (Math.abs(across) <= SAME) return false;
    return pieces.some((other) => {
      if (other.exposure !== 'interior') return false;
      const run = other.lines.find((entry) => onLine(entry, line));
      if (!run || !touches(run, piece.line)) return false;
      const reach = other.width / across;
      const met = along(frame, { x: corner.x + x * reach, y: corner.y + y * reach });
      return met >= run.from - SAME && met <= run.to + SAME;
    });
  });
}

/** How much of a stretch may stand outside the walls beside it: a share of its own area. */
const SCRAP = 0.05;

/**
 * The stretch lies between a shared wall and the end of its line, no longer than a wall's square end
 * can leave there: half its width, at a slant of 27 degrees. Or, of any length, between two shared
 * walls that meet at a bend, across the end of the wall that parts the rooms behind; the other one's
 * own square end may lie between.
 */
function endsBesideShared({ piece, line }, pieces, lines) {
  const sharedOn = (at) =>
    pieces
      .filter(({ exposure }) => exposure === 'interior')
      .flatMap(({ width, lines: faced }) =>
        faced.filter((entry) => onLine(entry, at)).map(({ from, to }) => ({ from, to, width }))
      );
  const own = lines
    .filter(({ roomId }) => roomId === line.roomId)
    .sort((a, b) => a.index - b.index);
  const { from, to } = piece.line;
  const atEnd = to >= line.frame.length - SAME;
  if (!atEnd && from > SAME) return false;
  const shared = sharedOn(line).find((entry) => touches(entry, piece.line));
  if (!shared) return false;
  if (to - from <= shared.width / 2 + SAME) return true;
  const next = own[(own.indexOf(line) + (atEnd ? 1 : -1) + own.length) % own.length];
  const corner = atEnd ? 0 : next.frame.length;
  return (
    bends(line, next) &&
    sharedOn(next).some(
      (entry) => Math.abs((atEnd ? entry.from : entry.to) - corner) <= entry.width
    )
  );
}

/**
 * Covers the stretches beside a shared wall that are wall only by a scrap (numbers 4 and 6 of the
 * wider check, 2026-12-26): the other room's outline bends a few millimetres before this room's
 * corner, its next wall slants away there, and what lies between is a millimetre deep. One covered may
 * cover the next: it adds no material beyond its own scrap.
 *
 * @param {Array<{piece: Object, line: Object, band: Array<Object>, covered: boolean}>} candidates
 * @param {Object} plan
 * @param {Array<Object>} plan.pieces Every boundary piece.
 * @param {Array<Object>} plan.lines
 * @param {(candidate: Object, excluded: Set<Object>) => Array<Array<Object>>} plan.materialBeside The
 *   clear space and the walls' material a candidate may lie in.
 * @param {Object} plan.ops Polygon operations.
 */
export function coverScraps(candidates, { pieces, lines, materialBeside, ops }) {
  let open = candidates.filter((entry) => !entry.covered && endsBesideShared(entry, pieces, lines));
  for (let found = open; found.length; open = open.filter((entry) => !entry.covered)) {
    const walls = new Set(
      candidates.filter(({ covered }) => !covered).map((candidate) => candidate.piece)
    );
    found = open.filter((entry) => {
      const rest = materialBeside(entry, walls).reduce(
        (parts, clip) => parts.flatMap((part) => ops.difference(part, [clip])),
        [entry.band]
      );
      return ops.area(rest) <= SCRAP * ops.area([entry.band]);
    });
    for (const entry of found) entry.covered = true;
  }
}

/** Write-back: the walls reach over the stretches that are part of them (`stretchesInLine`). */
export function joinCoveredStretches(context) {
  for (const cap of context.caps) {
    const entry = cap.joins && cap.piece.lines.find((line) => onLine(line, cap));
    if (!entry) continue;
    entry.from = Math.min(entry.from, cap.from);
    entry.to = Math.max(entry.to, cap.to);
  }
}

/** The whole piece lies on an edge that was covered (a cap) before the edit, in one room. */
const wasCovered = (context, piece) =>
  piece.lines.some((entry) =>
    (context.primary.coveredEdges || []).some(({ roomId, edgeId }) => {
      const located = roomId === entry.roomId && context.edgeLine.get(`${roomId}:${edgeId}`);
      return (
        located &&
        located.line.index === entry.index &&
        located.edge.from <= entry.from + SAME &&
        located.edge.to >= entry.to - SAME
      );
    })
  );

/**
 * The walls this edit made on stretches it uncovered: a new wall, or a copy of the wall across
 * (which goes on, so the copy holds nothing of its own). Such a stretch is part of the wall it
 * goes on from, whatever that wall holds (`rejoinAutomaticPieces`).
 */
export function uncoveredSubjects(context) {
  const made = ({ subjectId }) =>
    context.created.includes(subjectId) || context.children.has(subjectId);
  return new Set(
    context.pieces
      .filter((piece) => made(piece) && !context.subjects.get(piece.subjectId).openings.length)
      .filter((piece) => wasCovered(context, piece))
      .map((piece) => piece.subjectId)
  );
}

/** An uncovered stretch's wall about to join another gives up what it was copied with. */
export function emptyUncovered(context, subject) {
  for (const owner of [subject, ...subject.sides]) clearAnswers(owner);
  for (const division of context.divisions)
    division.subjectIds = division.subjectIds.filter((id) => id !== subject.id);
}

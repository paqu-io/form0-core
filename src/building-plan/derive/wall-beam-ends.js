import { planIssue } from '../model.js';
import { nameOf } from '../wall-children.js';
import { bandOf } from '../band-rows.js';
import { SAME } from './grid.js';
import { edgeLength } from './cut-edges.js';
import { openingPart, refusalError, said } from '../refusal-words.js';

/**
 * A wall beam's end at its wall's end follows that end (WB8, wall beams 2b, 2026-11-24): a beam
 * over the whole wall stays over the whole wall when the wall gets longer or shorter.
 *
 * Before a geometry command, each beam touching an end of its wall's stretch (its row, the wall
 * piece in that room) is held (`holdWallBeamEnds`). One over the whole stretch, and a band row (it
 * spans its whole wall), is carried at its full length, `heldAs: 'whole'`: where the command
 * would cut it, it keeps what is left of its row instead (G36, 2026-12-16: held at its middle, a
 * wall shortened past half refused the edit). One touching one end is replaced by a point at its
 * free end, `heldAs: 'end'`, carried as a door's edge is. A held beam whose row the command
 * removes is marked `rowGone` and left for its release.
 *
 * After the command, `releaseWallBeamEnds` rebuilds each from its point to the end(s) of the row
 * now holding it (found by where it is: a row the edit lengthened and stopped keeps its face on
 * the stretch it gained). One whose row went stays on its wall's row in another room when it is
 * over the whole wall (WB8: a room moved away, it stays on the wall that stays), else it goes with
 * its wall: the write-back retires the wall, its bands with it (their own values listed in its
 * question), and asks for any other beam as for a door. Split and Rejoin don't hold: a cut across
 * a beam is still refused (WB8). A beam at one end that the move would leave under 1 cm long
 * refuses the edit, named.
 */

const MIN_LENGTH_M = 0.01;

/** Whether a carried entry is a held wall beam (`holdWallBeamEnds`). */
export const isHeld = (entry) => Boolean(entry?.heldAs);

/** Whether a carried entry is a wall beam held over its whole row. */
export const isHeldWhole = (entry) => entry?.heldAs === 'whole';

/**
 * A beam held over its whole row where the command would cut it: kept over `from`–`to`, what is
 * left of its row (stations on its edge), or its row gone when nothing is.
 */
export function keepHeldWhole(entry, from, to) {
  if (to - from > SAME) Object.assign(entry, { from, width: to - from });
  else entry.rowGone = true;
}

/** A row's stretch on its edge: [from, to]. */
function rowStretch(primary, anchor) {
  const room = primary.rooms.find((entry) => entry.id === anchor.roomId);
  const edge = room?.edges.find((entry) => entry.id === anchor.edgeId);
  return edge ? [anchor.from, anchor.to ?? edgeLength(room, edge)] : null;
}

/** The row a carried entry is anchored to, by its face: `{ faceId, stretch }`. */
function rowOf(primary, faceId) {
  const anchor = primary.anchors.find((entry) => entry.faceId === faceId);
  if (anchor) {
    const stretch = rowStretch(primary, anchor);
    return stretch && { faceId, stretch, anchor };
  }
  const partition = primary.partitions?.find((entry) => entry.faceId === faceId);
  if (!partition || partition.path.length < 2) return null;
  const [a, b] = partition.path;
  return { faceId, stretch: [0, Math.hypot(b.x - a.x, b.y - a.y)] };
}

/**
 * The row now holding a held beam: of its wall, on its row's room edge, the one it lies on most
 * (a point: the one it is in); its own face's row when none holds it.
 */
function rowHolding(primary, subject, entry) {
  const own = rowOf(primary, entry.faceId);
  if (!own?.anchor) return own;
  const [a, b] = [entry.from, entry.from + entry.width];
  let best = null;
  for (const anchor of primary.anchors) {
    if (anchor.subjectId !== subject.id) continue;
    if (anchor.roomId !== own.anchor.roomId || anchor.edgeId !== own.anchor.edgeId) continue;
    const stretch = rowStretch(primary, anchor);
    const overlap = stretch && Math.min(b, stretch[1]) - Math.max(a, stretch[0]);
    if (stretch && (!best || overlap > best.overlap))
      best = { faceId: anchor.faceId, stretch, overlap };
  }
  return best && best.overlap >= -SAME ? best : own;
}

/**
 * The wall's longest row left (a row of its in another room, once its own went; a free wall's
 * portion).
 */
function otherRow(primary, subject) {
  let best = null;
  const rows = [
    ...primary.anchors.filter((anchor) => anchor.subjectId === subject.id),
    ...(primary.partitions || []).filter((entry) => entry.subjectId === subject.id),
  ];
  for (const { faceId } of rows) {
    const row = rowOf(primary, faceId);
    if (row && (!best || row.stretch[1] - row.stretch[0] > best.stretch[1] - best.stretch[0]))
      best = row;
  }
  return best;
}

/**
 * Hold each wall beam touching an end of its stretch: over the whole of it (or a band row) at its
 * full length, at one end by a point at its free end.
 * @param {object} primary the floor's primary data (changed in place)
 * @returns {Array<{ entry: object, subject: object, start: boolean, end: boolean }>} the held beams
 */
export function holdWallBeamEnds(primary) {
  const held = [];
  for (const subject of primary.subjects.values())
    for (const entry of subject.openings || []) {
      if (entry.type !== 'beam') continue;
      const stretch = rowOf(primary, entry.faceId)?.stretch;
      if (!stretch) continue;
      const start = Math.abs(entry.from - stretch[0]) <= SAME;
      const end = Math.abs(entry.from + entry.width - stretch[1]) <= SAME;
      if (bandOf(entry) || (start && end)) {
        entry.heldAs = 'whole';
        held.push({ entry, subject, start: true, end: true });
        continue;
      }
      if (!start && !end) continue;
      const point = start ? entry.from + entry.width : entry.from;
      Object.assign(entry, { from: point, width: 0, heldAs: 'end' });
      held.push({ entry, subject, start, end });
    }
  return held;
}

/**
 * Rebuild the held beams after the command over the rows now holding them.
 * @returns {Array<object>} issues: a beam left too short
 * @throws a beam at one end whose row went while its wall stays, named as a cut opening (the
 *   session asks whether it goes, as for a door)
 */
export function releaseWallBeamEnds(primary, held) {
  const issues = [];
  const cut = [];
  for (const { entry, subject, start, end } of held) {
    const whole = entry.heldAs === 'whole';
    const gone = entry.rowGone;
    delete entry.heldAs;
    delete entry.rowGone;
    // Gone with its room and wall (WB8), or taken off by the command.
    if (primary.subjects.get(subject.id) !== subject || !subject.openings.includes(entry)) continue;
    const row = gone ? null : rowHolding(primary, subject, entry);
    if (!row) {
      const other = otherRow(primary, subject);
      // Its wall leaves the plan: the write-back retires it with its beams.
      if (!other) continue;
      if (!whole) {
        cut.push(entry);
        continue;
      }
      const [from, to] = other.stretch;
      Object.assign(entry, { faceId: other.faceId, from, width: to - from });
      continue;
    }
    const from = start ? row.stretch[0] : entry.from;
    const to = end ? row.stretch[1] : entry.from;
    Object.assign(entry, { faceId: row.faceId, from, width: to - from });
    if (to - from < MIN_LENGTH_M)
      issues.push(
        planIssue(
          'beam_too_short',
          said('{beam} would be too short.', { beam: openingPart(entry) }),
          {
            type: 'beam',
            id: entry.id,
          }
        )
      );
  }
  if (cut.length) {
    throw refusalError(
      'opening_crosses_edit_boundary',
      said('{opening} crosses this wall edit. Move it or split a different portion.', {
        opening: openingPart(cut[0]),
      }),
      { subject: { type: 'beam', id: cut[0].id }, openingIds: cut.map((entry) => entry.id) }
    );
  }
  return issues;
}

/**
 * A command that refused a held beam's point (the wall's end moved past the beam's free end) is
 * the beam left too short, as room beams say it (3a-4), not an opening cut by the edit. One whose
 * row the edit removed is a cut opening: the session asks, as for a door.
 * @returns {Error} the error to throw
 */
export function heldBeamRefusal(error, held) {
  const ids = new Set(
    (error?.issues || []).flatMap((issue) => [...(issue.openingIds || []), issue.subject?.id])
  );
  const entry = held.find(({ entry: beam }) => ids.has(beam.id) && !beam.rowGone)?.entry;
  if (!entry) return error;
  const message = said('{beam} would be too short.', { beam: openingPart(entry) });
  return Object.assign(new Error(message.message), {
    issues: [planIssue('beam_too_short', message, { type: 'beam', id: entry.id })],
  });
}

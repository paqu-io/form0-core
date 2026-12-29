import { copyBuildingPlanData as copy } from '../model.js';
import { GAP_TOLERANCE, SAME, along, offset, pointAt } from './grid.js';
import { resolutionFloor, resolveWallThickness } from './thickness.js';
import { deriveBuildingPlanPieces } from './pieces.js';
import { startPieces } from './kept-start.js';
import { sameAnswers } from './subject-joins.js';

/**
 * Option b (the answer sweep, 2026-12-14): a row whose edge an edit lengthened follows its end
 * (`span-remap.js`, which marks the stretch it gained as `followed`), but not over another room's
 * existing wall whose answers differ. Where that stretch lies against a stretch of another
 * room's line that another wall held before the edit, and the two walls do not answer alike
 * (the rejoin rule's comparison, each side as it faces), that wall continues over it (as F2 for
 * a seated stretch) and the row stops: each wall's answers stay on the stretch they covered.
 * Walls that answer alike keep today's result (the row follows; nothing can spread). A row of a
 * wall that already held the other side (a shared wall running on) keeps following. An entry
 * return (`returned`) restores the editor's earlier walls: its rows follow. The marks are
 * removed either way.
 *
 * @param {Object} before Primary data before the edit.
 * @param {Object} primary Primary data after the edit's geometry (its anchors are edited).
 * @param {Object} specifications
 * @param {() => string} createId
 * @param {boolean} returned Whether the edit returned a neighbour in its editor.
 * @returns {Object | null} The floor's pieces after the edit, when it had to derive them and no row
 *   stopped.
 */
export function stopLengthenedRows(before, primary, specifications, createId, returned = false) {
  const followers = primary.anchors.filter((anchor) => anchor.followed);
  const { anchors } = primary;
  let now = null;
  if (followers.length && !returned) {
    const was = startPieces(before, specifications);
    now = deriveBuildingPlanPieces(primary, specifications);
    for (const anchor of followers)
      for (const line of now.lines.filter((entry) => entry.roomId === anchor.roomId)) {
        const edge = line.edges.find((entry) => entry.id === anchor.edgeId);
        if (!edge) continue;
        for (const [x, y] of anchor.followed)
          for (const piece of now.pieces) {
            const own = piece.lines.find(
              (entry) => entry.roomId === line.roomId && entry.index === line.index
            );
            const other = own && piece.lines.find((entry) => entry !== own);
            if (!other) continue;
            const stretch = [Math.max(edge.from + x, own.from), Math.min(edge.from + y, own.to)];
            if (stretch[1] - stretch[0] <= SAME) continue;
            const held = heldBefore(before, was, now, other, line, stretch);
            if (held.has(anchor.subjectId)) continue;
            for (const id of [...held.keys()]) {
              if (fits(primary, specifications, id, piece)) continue;
              held.delete(id);
              giveWay(primary, now, id, other, line, stretch, createId);
            }
            const subject = primary.subjects.get(anchor.subjectId);
            const unlike = [...held].some(
              ([id, sideId]) =>
                !answerAlike(subject, anchor.sideId, primary.subjects.get(id), sideId)
            );
            if (unlike) stopRow(primary, anchor, stretch, line, createId);
          }
      }
  }
  for (const anchor of [...primary.anchors, ...followers]) {
    delete anchor.followed;
    delete anchor.parts;
  }
  // A row that stops leaves a new list (`stopRow`).
  return primary.anchors === anchors ? now : null;
}

/**
 * Whether a wall can continue over a contact: it would be as thick as the contact is wide. One with
 * another thickness of its own can't, and the row follows (the shared wall runs on).
 */
function fits(primary, specifications, subjectId, piece) {
  const subject = primary.subjects.get(subjectId);
  const { value } = resolveWallThickness(
    resolutionFloor(primary),
    specifications,
    subject,
    piece.roomIds
  );
  return !(value > 0) || Math.abs(value - piece.width) <= GAP_TOLERANCE;
}

/** The other room's row of `subjectId` leaves the stretch: the wall running on has it. */
function giveWay(primary, now, subjectId, other, line, stretch, createId) {
  const facing = now.lines.find(
    (entry) => entry.roomId === other.roomId && entry.index === other.index
  );
  const across = stretch
    .map((station) => along(facing.frame, pointAt(line.frame, station)))
    .sort((x, y) => x - y);
  for (const { faceId } of facing.anchors.filter(
    (entry) =>
      entry.subjectId === subjectId &&
      Math.min(entry.to, across[1]) - Math.max(entry.from, across[0]) > SAME
  )) {
    const row = primary.anchors.find((entry) => entry.faceId === faceId);
    if (row) stopRow(primary, row, across, facing, createId);
  }
}

/**
 * The subjects anchored, before the edit, on the other room's line facing `stretch`, each with
 * the side its row there was on.
 */
function heldBefore(before, was, now, other, line, stretch) {
  const otherLine = now.lines.find(
    (entry) => entry.roomId === other.roomId && entry.index === other.index
  );
  const held = new Map();
  if (!otherLine) return held;
  const frame = otherLine.frame;
  for (const old of was.lines) {
    // The other room's same supporting line before the edit.
    if (
      old.roomId !== otherLine.roomId ||
      old.frame.tangent.x * frame.tangent.x + old.frame.tangent.y * frame.tangent.y <= 0 ||
      Math.abs(offset(frame, old.frame.start)) > SAME ||
      Math.abs(offset(frame, old.frame.end)) > SAME
    )
      continue;
    const [from, to] = stretch
      .map((station) => along(old.frame, pointAt(line.frame, station)))
      .sort((x, y) => x - y);
    for (const anchor of old.anchors || [])
      if (Math.min(anchor.to, to) - Math.max(anchor.from, from) > SAME)
        held.set(
          anchor.subjectId,
          before.anchors.find((entry) => entry.faceId === anchor.faceId)?.sideId ?? null
        );
  }
  return held;
}

/**
 * Whether two walls answer alike over a stretch where `a`'s side `nearId` and `b`'s side
 * `farId` face opposite rooms: the same whole-wall answers, and each side the same as the
 * other wall's side facing the same way. A side it cannot place counts as unlike.
 */
function answerAlike(a, nearId, b, farId) {
  if (!a || !b || !sameAnswers(a, b)) return false;
  const facing = (subject, sideId) => {
    const near = subject.sides.find((side) => side.id === sideId);
    return near ? [near, subject.sides.find((side) => side !== near) || {}] : null;
  };
  const [ours, theirs] = [facing(a, nearId), facing(b, farId)];
  // Our near side faces the room their far side faces, and the other way round.
  return (
    Boolean(ours && theirs) && sameAnswers(ours[0], theirs[1]) && sameAnswers(ours[1], theirs[0])
  );
}

/**
 * Takes `stretch` (stations of `line`) off the follower's row (its parts so far: the first keeps
 * the row). An anchor left in two parts keeps its row on the first; the second gets a new row, as
 * the remap gives one.
 */
function stopRow(primary, follower, stretch, line, createId) {
  const anchors = [];
  const ids = new Set([follower.faceId, ...(follower.parts || [])]);
  for (const anchor of primary.anchors) {
    const edge =
      anchor.roomId === line.roomId &&
      anchor.edgeId === follower.edgeId &&
      ids.has(anchor.faceId) &&
      line.edges.find((entry) => entry.id === anchor.edgeId);
    if (!edge) {
      anchors.push(anchor);
      continue;
    }
    const length = edge.to - edge.from;
    const [a, b] = [edge.from + anchor.from, edge.from + (anchor.to ?? length)];
    if (Math.min(b, stretch[1]) - Math.max(a, stretch[0]) <= SAME) {
      anchors.push(anchor);
      continue;
    }
    const parts = [
      [a, Math.min(b, stretch[0])],
      [Math.max(a, stretch[1]), b],
    ].filter(([x, y]) => y - x > SAME);
    parts.forEach(([x, y], index) => {
      const to = y >= edge.to - SAME && anchor.to == null ? null : y - edge.from;
      const faceId = index === 0 ? anchor.faceId : createId();
      // A later stretch of the same follower finds this part too.
      if (index) follower.parts = [...(follower.parts || []), faceId];
      anchors.push({
        ...anchor,
        from: x - edge.from,
        to,
        ...(index === 0
          ? {}
          : {
              faceId,
              bindingId: null,
              lineage: {
                ...copy(anchor.lineage || {}),
                jogOriginFaceId: anchor.lineage?.jogOriginFaceId || anchor.faceId,
              },
            }),
      });
    });
  }
  primary.anchors = anchors;
}

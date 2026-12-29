import { SAME, along, lineFrame, offset, pointAt } from './grid.js';
import { edgeLength } from './cut-edges.js';
import { isHeldWhole } from './wall-beam-ends.js';
import { openingPart, refusalError, said } from '../refusal-words.js';

/**
 * Doors, windows and wall beams on a wall that a corner drag turns: each keeps its distance from the
 * end of the wall that stays, as on a wall that only gets longer. The wall's own points are stretched
 * with it (`turnMap`), and what is between two of them went along in proportion: a corner dragged
 * 0.3 m sideways moved the door 24 cm as soon as it also went a few millimetres up.
 */

const edgeFrame = (room, edge) =>
  lineFrame(...[edge.startId, edge.endId].map((id) => room.vertices.find((v) => v.id === id)));

/** The side of the drag that turns the wall `middle` is on, or null; `own` is the opening's room. */
function sideTurning({ room, sides, runs }, own, edge, middle) {
  if (own === room)
    return sides.find(
      ({ keepsLine, ids }) => !keepsLine && ids.includes(edge.startId) && ids.includes(edge.endId)
    );
  // In a neighbour: across from a stretch of the dragged room's wall that they share.
  return runs.find(({ stationary, partnerRun, line, from, to, width }) => {
    if (!stationary || partnerRun.roomId !== own.id) return false;
    const station = along(line.frame, middle);
    const isAcross = Math.abs(Math.abs(offset(line.frame, middle)) - width) <= SAME;
    return isAcross && station > from - SAME && station < to + SAME;
  })?.side;
}

/**
 * Before the drag: where the middle of each opening on a turned wall goes.
 *
 * @param {Object} primary
 * @param {{room: Object, sides: Object[], runs: Object[]}} drag the dragged corner's room, its two
 *   sides, and the neighbours' runs (`cornerNeighbourRuns`)
 * @returns {Map<Object, {x: number, y: number}>} by opening
 */
export function openingsOnTurned(primary, drag) {
  const places = new Map();
  for (const subject of primary.subjects.values())
    for (const opening of subject.openings || []) {
      // A beam over its whole wall follows both ends (G36).
      if (isHeldWhole(opening)) continue;
      const anchor = primary.anchors.find(({ faceId }) => faceId === opening.faceId);
      const own = anchor && primary.rooms.find(({ id }) => id === anchor.roomId);
      const edge = own?.edges.find(({ id }) => id === anchor.edgeId);
      const frame = edge && edgeFrame(own, edge);
      if (!frame) continue;
      const middle = pointAt(frame, opening.from + opening.width / 2);
      const side = sideTurning(drag, own, edge, middle);
      if (side) places.set(opening, side.keep(middle));
    }
  return places;
}

/** The row of the opening's wall, in the room it is seen from, that holds it whole at `middle`. */
function rowAt(primary, subject, opening, middle) {
  const { roomId } = primary.anchors.find(({ faceId }) => faceId === opening.faceId);
  const room = primary.rooms.find(({ id }) => id === roomId);
  for (const anchor of primary.anchors) {
    if (anchor.subjectId !== subject.id || anchor.roomId !== roomId) continue;
    const edge = room.edges.find(({ id }) => id === anchor.edgeId);
    const frame = edge && edgeFrame(room, edge);
    if (!frame || Math.abs(offset(frame, middle)) > SAME) continue;
    const from = along(frame, middle) - opening.width / 2;
    const end = anchor.to ?? edgeLength(room, edge);
    if (from >= anchor.from - SAME && from + opening.width <= end + SAME)
      return { faceId: anchor.faceId, from };
  }
  return null;
}

/**
 * After the drag: each opening at its place, on the row that holds it there. One that no longer fits
 * on its wall is refused, named, so the session offers its removal, as for a face drag (G23).
 */
export function placeOnTurned(primary, places) {
  for (const subject of primary.subjects.values())
    for (const opening of subject.openings || []) {
      const middle = places.get(opening);
      if (!middle) continue;
      const row = rowAt(primary, subject, opening, middle);
      if (!row)
        throw refusalError(
          'opening_crosses_edit_boundary',
          said('{opening} crosses this wall edit. Move it or split a different portion.', {
            opening: openingPart(opening),
          }),
          { subject: { type: opening.type, id: opening.id }, openingIds: [opening.id] }
        );
      Object.assign(opening, row);
    }
}

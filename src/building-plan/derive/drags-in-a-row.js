import { SAME, along, overlap } from './grid.js';
import { rowIn, spanAlong, stoodAt } from './entry-rows.js';

/**
 * In an editor, drags of the same wall or corner in a row are one drag (chunk 6; agreed
 * 2026-12-22): each runs from the plan before the first of them, so out and back is that plan
 * again, whatever the first drag left (a scrap, a step the way back can't pass). Anything else in
 * between ends the row: another wall's drag, a typed value, a question the drag asked, Undo, Save.
 */

/** What makes two drags of a wall different gestures. */
const WAYS = ['sharedWallDrag', 'keepContactThickness', 'pinnedFaceIds'];
// No walls pinned, or none said.
const said = (value) => JSON.stringify(value?.length === 0 ? null : (value ?? null));
const floorOf = (plan, id) => plan.floors?.find((entry) => entry.id === id);

/** The edit, when it is a wall or corner drag that can be part of a row (else null). */
export function rowDrag(operation) {
  const { type, interval, wholeLine, removeOpeningIds } = operation || {};
  const whole = type === 'resize_face' && !interval && !wholeLine;
  return (whole || type === 'move_corner') && !removeOpeningIds?.length ? operation : null;
}

/** How much of span `a` lies on span `b`. */
const shared = (a, b) => {
  const found = overlap(a, b);
  return found ? Math.abs(found[1] - found[0]) : 0;
};

/**
 * The wall row a drag moved, in the plan after it: the row dragged, or, when the rooms' parting
 * gave it another id, the row where the drag put it. Null when no row is just what was dragged: it
 * joined a wall already there, or another room it reached divides it (a piece at its end no longer
 * than the wall is thick, by a corner, doesn't count).
 */
function movedRow(before, after, { faceId, distance }) {
  const from = rowIn(before, faceId);
  const roomId = before?.rooms.find((room) => room.faces.some((face) => face.id === faceId))?.id;
  const room = after?.rooms.find((entry) => entry.id === roomId);
  if (!from || !room) return null;
  const { line } = from;
  const rowsOf = (floor, faces) =>
    faces
      .map((face) => ({ id: face.id, row: rowIn(floor, face.id) }))
      .map(({ id, row }) => ({ id, row, at: stoodAt(line, row) }))
      .filter(({ at }) => at != null);
  const stood = spanAlong(line, from);
  const rows = rowsOf(after, room.faces);
  const nearest = (a, b) =>
    Math.abs(a.at - distance) - Math.abs(b.at - distance) ||
    shared(spanAlong(line, b.row), stood) - shared(spanAlong(line, a.row), stood);
  const moved =
    rows.find(({ id }) => id === faceId) ||
    rows.filter(({ at }) => at * distance > 0).sort(nearest)[0];
  if (!moved) return null;
  const inLine = ({ id, at }) => id !== moved.id && Math.abs(at - moved.at) <= SAME;
  const now = spanAlong(line, moved.row);
  const old = rowsOf(before, before.rooms.find((entry) => entry.id === roomId).faces);
  const joined = old.some(
    (other) => other.id !== faceId && inLine(other) && shared(spanAlong(line, other.row), now)
  );
  const divided = rows.some(
    (other) => inLine(other) && shared(spanAlong(line, other.row), stood) > from.thickness
  );
  return joined || divided ? null : moved.id;
}

/** Whether `next`, on the plan the last entry holds, goes on with the drag that made that plan. */
function goesOn([before, after], next) {
  const { drag } = after;
  if (!drag || drag.type !== next.type || drag.floorId !== next.floorId) return false;
  if (WAYS.some((way) => said(drag[way]) !== said(next[way]))) return false;
  if (drag.type === 'move_corner')
    return drag.roomId === next.roomId && drag.vertexId === next.vertexId;
  const [from, to] = [before, after].map(({ plan }) => floorOf(plan, drag.floorId));
  return movedRow(from, to, drag) === next.faceId;
}

/**
 * The first of the drags `operation` goes on with and its place in `entryStates`: the entry it
 * started from. Null when it goes on with none.
 */
function firstInRow(operation, entryStates) {
  // One that takes openings away, asked for, still goes on with the drags before it.
  if (!entryStates?.length || !rowDrag({ ...operation, removeOpeningIds: null })) return null;
  let first = entryStates.length - 1;
  let start = operation;
  while (first > 0 && goesOn(entryStates.slice(first - 1, first + 1), start))
    start = entryStates[first--].drag;
  return start === operation ? null : { first, start };
}

/**
 * Where the wall or corner a drag moves stood before the drags it goes on with.
 *
 * @param {Object} operation the drag, on the plan as it is now
 * @param {Array<Object>|null} entryStates as for `dragsInARow`
 * @returns {Array<{x: number, y: number}>} metres: the wall row's ends along its line, or the
 *   corner; empty when the drag goes on with none
 */
export function rowStartedAt(operation, entryStates) {
  const row = firstInRow(operation, entryStates);
  if (!row) return [];
  const { roomId, vertexId, faceId, floorId } = row.start;
  const floor = floorOf(entryStates[row.first].plan, floorId);
  if (operation.type === 'move_corner') {
    const room = floor.rooms.find((entry) => entry.id === roomId);
    const { x, y } = room.vertices.find((vertex) => vertex.id === vertexId);
    return [{ x, y }];
  }
  const { line, points } = rowIn(floor, faceId);
  const sorted = [...points].sort((a, b) => along(line.frame, a) - along(line.frame, b));
  return [sorted[0], sorted.at(-1)].map(({ x, y }) => ({ x, y }));
}

/**
 * The row's drags and this one as one drag, from the plan before the first of them.
 *
 * @param {Object} operation the drag, on the plan as it is now
 * @param {Array<{plan: Object, kind: string, drag: Object|null}>|null} entryStates the plans the
 *   editor went through, earliest first (`entry-plans.js`; none outside an editor)
 * @returns {{from: Object, operation: Object, entryStates: Array<Object>}|null} the plan to start
 *   from, the whole drag on it and the plans the editor went through until then; null when the
 *   drag goes on with nothing
 */
export function dragsInARow(operation, entryStates) {
  const found = firstInRow(operation, entryStates);
  if (!found) return null;
  const { first, start } = found;
  const from = entryStates[first].plan;
  const row = { from, entryStates: entryStates.slice(0, first + 1) };
  if (operation.type === 'move_corner') return { ...row, operation };
  // From where the wall stood to where it is, then on.
  const { faceId, floorId } = start;
  const stood = rowIn(floorOf(from, floorId), faceId);
  const here = rowIn(floorOf(entryStates.at(-1).plan, floorId), operation.faceId);
  const distance = stoodAt(stood.line, here) + operation.distance;
  const { edgeId: _edge, ...whole } = operation;
  return {
    ...row,
    operation: { ...whole, faceId, distance: Math.abs(distance) <= SAME ? 0 : distance },
  };
}

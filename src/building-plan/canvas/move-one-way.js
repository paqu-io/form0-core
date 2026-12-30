/**
 * Shift for moves (SM1 to SM5, 2026-12-01): a column, a room beam, a free wall or a room moved
 * with Shift held keeps to one direction, the one the pointer has moved more since the press,
 * re-decided as it moves; the other coordinate stays exactly where it was at the press (core's
 * snapping holds it, `only`), and the pulls still work along the one it moves on. Pressing or
 * releasing Shift, or Alt (no snapping), redoes the move at once. Shift before the press still
 * pans: press first. The same as a column's corner (4f-2, `column-corners.js`). Room walls, doors
 * and windows already move one way.
 *
 * An end of a room beam or a free wall, dragged or being drawn, is kept horizontal or vertical with
 * the other end instead, whichever the pointer is nearer (2026-12-29; core's snapping, `level`).
 */

/** @typedef {{ x: number, y: number }} Point */

/**
 * Where a move goes for the pointer at `point`, pressed at `start`: with Shift, kept to the axis
 * the pointer has moved more on (`only`), the other coordinate the press's.
 * @param {Point} start the press
 * @param {Point} point the pointer
 * @param {boolean} shift
 * @returns {{ point: Point, only: 'x' | 'y' | null }}
 */
export function movePoint(start, point, shift) {
  if (!shift || !start) return { point, only: null };
  const only = Math.abs(point.x - start.x) >= Math.abs(point.y - start.y) ? 'x' : 'y';
  const held = only === 'x' ? 'y' : 'x';
  return { point: { ...point, [held]: start[held] }, only };
}

/**
 * Whether a move Shift keeps to one direction is under way: a room's, a free wall's, a column's
 * or a room beam's, once it has moved.
 * @param {object} canvas the plan canvas
 */
export function freeMoveRunning(canvas) {
  const { dragState, wallDragState, columnDragState, beamDragState } = canvas;
  return Boolean(
    (dragState?.type === 'move' && dragState.moved) ||
      (wallDragState?.type === 'move' && wallDragState.freeWall && wallDragState.moved) ||
      columnDragState?.moved ||
      (beamDragState?.mode === 'move' && beamDragState.moved)
  );
}

/**
 * Whether an end Shift keeps horizontal or vertical is being dragged: a free wall's or a room
 * beam's, once it has moved, or the one a drag is drawing.
 * @param {object} canvas the plan canvas
 */
export function freeEndRunning(canvas) {
  const { wallDragState, beamDragState, wallDraft, beamDraft, drawEdit } = canvas;
  return Boolean(
    (wallDragState?.type === 'resize' && wallDragState.freeEnd && wallDragState.moved) ||
      (['resize-start', 'resize-end'].includes(beamDragState?.mode) && beamDragState.moved) ||
      ((wallDraft || beamDraft) && !drawEdit)
  );
}

/**
 * Shift or Alt pressed or released during such a move: the move redone where the pointer is,
 * with the keys as they are now, without waiting for the pointer to move (through the canvas's
 * own pointer move, which also previews it in core).
 * @param {object} canvas the plan canvas: `lastPointerEvent`, `pendingMove`,
 *   `flushPointerMove`
 * @param {KeyboardEvent} event
 * @returns {boolean} whether the key was the move's
 */
export function freeMoveKey(canvas, event) {
  if (!['Shift', 'Alt'].includes(event.key)) return false;
  if (!freeMoveRunning(canvas) && !freeEndRunning(canvas)) return false;
  const last = canvas.lastPointerEvent;
  if (!last) return true;
  const redone = {
    pointerId: last.pointerId,
    pointerType: last.pointerType,
    x: last.x,
    y: last.y,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
  };
  canvas.lastPointerEvent = redone;
  canvas.pendingMove = redone;
  canvas.flushPointerMove();
  return true;
}

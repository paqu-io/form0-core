/**
 * The select tool's cursors on the plan canvas (step 3, 3-H3). Resize arrows follow the element:
 * the nearest of the four to its direction. `move` on corners, ends, split points and four-way
 * grips; `grab`, then `grabbing`, on bodies and opening grips; the arrow over faded elements. The
 * drawing tools keep their crosshair (the canvas sets it).
 */

const RESIZE = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];

/**
 * The resize cursor nearest to a direction, on screen axes (y down): a door on a vertical wall
 * gets `ns-resize`, a beam rising at 25° `nesw-resize`.
 * @param {{ x: number, y: number } | null | undefined} direction any length
 * @returns {string}
 */
export function resizeCursor(direction) {
  if (!direction || (!direction.x && !direction.y)) return RESIZE[0];
  const angle = ((Math.atan2(direction.y, direction.x) * 180) / Math.PI + 180) % 180;
  return RESIZE[Math.round(angle / 45) % 4];
}

/**
 * A rectangular room's corner handle (today's engine only): the diagonal through it.
 * @param {string} handle top-left, top-right, bottom-right or bottom-left
 */
function roomHandleCursor(handle) {
  if (handle === 'top-left' || handle === 'bottom-right') return 'nwse-resize';
  if (handle === 'top-right' || handle === 'bottom-left') return 'nesw-resize';
  return 'default';
}

/**
 * What a canvas lets you drag (its toolbar state): a cursor promises only what a press does.
 * @typedef {{ canMove?: boolean, canMoveRoom?: boolean, canMoveStructural?: boolean,
 *   canResize?: boolean }} CanvasCapabilities
 */

/**
 * The cursor for what the pointer is over, with no gesture running (C1, decided 2026-11-26: one
 * meaning each): `grab`, `move` or a resize arrow where a press drags; the pointing hand where a
 * press only selects and a double-click opens (`opens`: a Floor canvas or the plan page, which
 * open the room of anything inside it); the arrow where a press does nothing (the ground, faded
 * elements, a room's floor in its own entry, where a click marks a place).
 * @param {{ type: string, handle?: string, direction?: { x: number, y: number },
 *   free?: boolean } | null} hover the canvas's hover state; `direction` is the element's (an
 *   opening's wall, a beam) or, for a room wall's grip, its normal
 * @param {CanvasCapabilities} can
 * @param {{ opens?: boolean }} [options]
 * @returns {string}
 */
export function hoverCursor(hover, can, { opens = false } = {}) {
  const structure = Boolean(can.canMoveStructural);
  const resize = Boolean(can.canResize);
  const still = opens ? 'pointer' : 'default';
  switch (hover?.type) {
    // A length you can type, and while it is typed the arrow that keeps its other end (step 4).
    case 'length':
      return 'text';
    case 'length-end':
      return 'pointer';
    case 'corner':
      return 'move';
    case 'wall-grip':
      return hover.free ? 'move' : resizeCursor(hover.direction);
    case 'wall-handle':
      return resize && structure ? 'move' : still;
    case 'column':
      return structure ? 'move' : still;
    // A selected column's corner (4f): the diagonal through it.
    case 'column-corner':
      return resize && structure ? roomHandleCursor(hover.handle) : still;
    case 'beam-handle':
      return resize && structure ? resizeCursor(hover.direction) : still;
    case 'beam':
    case 'wall':
    case 'pin':
      return structure ? 'grab' : still;
    case 'opening-handle':
      // An end that can't resize the opening moves it, as its body does.
      if (hover.handle !== 'center' && resize) return resizeCursor(hover.direction);
      return can.canMove ? 'grab' : still;
    case 'opening':
      return can.canMove ? 'grab' : still;
    case 'room':
      return can.canMoveRoom ? 'grab' : still;
    case 'room-handle':
      return resize ? roomHandleCursor(hover.handle) : still;
    default:
      // Faded elements and the ground.
      return 'default';
  }
}

/**
 * The cursor while a gesture runs: the one it started on, with a grab turned into grabbing.
 * @param {string | null | undefined} pressCursor
 */
export function dragCursor(pressCursor) {
  return !pressCursor || pressCursor === 'grab' ? 'grabbing' : pressCursor;
}

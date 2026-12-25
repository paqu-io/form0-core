import { HANDLE_RADIUS } from './draw/handles.js';
import { columnResizeLengths } from './element-lengths.js';

/**
 * A selected column's corner handles (step 4, 4f, T7, C1 to C6; 2026-12-01): one at each corner,
 * in the plan's handle style, while the column is at least 40 px on screen each way; not on a
 * turned column (its lengths can't be typed either), and only where the canvas resizes structural
 * elements (an entry's canvas that edits, the Select tool). A drag keeps the corner across: core
 * places the dragged corner (`getColumnCornerPlacement`: whole centimetres of size, a face it comes
 * near, where the column would stop, a step at least), the column previews its new size, and the
 * release applies `resize_column`, one undo step. The legacy canvas holds `columnCornerState` and
 * wires these in; mobile follows in step 5.
 */

/** Under this on screen, either way, a column shows no corner handles (T7). */
export const COLUMN_CORNER_MIN_PX = 40;
// A press this far round a handle takes it, and a press that moves less is a click (screen px).
const HIT_PAD = 2;
const CLICK_PX = 3;

const CORNERS = [
  { x: 'left', y: 'top' },
  { x: 'right', y: 'top' },
  { x: 'right', y: 'bottom' },
  { x: 'left', y: 'bottom' },
];
const across = ({ x, y }) => ({
  x: x === 'left' ? 'right' : 'left',
  y: y === 'top' ? 'bottom' : 'top',
});
const columnOf = (canvas, id) => (canvas.columns || []).find((entry) => entry.id === id) || null;

/**
 * The selected column's corner handles, as drawn: its id, the corner (`handle`, "bottom-right"),
 * the corner a drag keeps, the point and the key that marks it hot.
 * @param {object} canvas the plan canvas
 */
export function columnCornerHandles(canvas) {
  const column = canvas.selectedColumnId && columnOf(canvas, canvas.selectedColumnId);
  const rect = column?._renderRect;
  if (!rect || column.rotation || column.isDimmed) return [];
  if (typeof canvas.controller?.getColumnCornerPlacement !== 'function') return [];
  if (!canvas.showsHandles('canResize', 'canMoveStructural')) return [];
  const pixel = canvas.px(1);
  if (Math.min(rect.width, rect.height) / pixel < COLUMN_CORNER_MIN_PX) return [];
  return CORNERS.map((corner) => ({
    columnId: column.id,
    handle: `${corner.y}-${corner.x}`,
    keep: across(corner),
    point: {
      x: corner.x === 'left' ? rect.x : rect.x + rect.width,
      y: corner.y === 'top' ? rect.y : rect.y + rect.height,
    },
    key: `column-corner:${column.id}:${corner.y}-${corner.x}`,
  }));
}

/** The corner handle under `point` (canvas units), or null. */
export function columnCornerAt(canvas, point) {
  const reach = canvas.px(HANDLE_RADIUS + HIT_PAD);
  return (
    columnCornerHandles(canvas).find(
      (handle) => Math.hypot(point.x - handle.point.x, point.y - handle.point.y) <= reach
    ) || null
  );
}

/** A press on a corner handle: the drag starts there, the corner keeping its offset from the pointer. */
export function startColumnCorner(canvas, handle, point) {
  canvas.columnCornerState = {
    columnId: handle.columnId,
    keep: handle.keep,
    from: handle.point,
    offset: { x: handle.point.x - point.x, y: handle.point.y - point.y },
    pointerStart: point,
    placement: null,
    moved: false,
  };
}

/**
 * The pointer moved during a corner drag: core places the corner, the column previews its size.
 * `bypass` (Alt): no pulls; `oneWay` (Shift, 4f-2): only the way the pointer has moved more
 * since the press, the other side as it was.
 * @returns {boolean} whether the drag has moved (a wobble under 3 px is still a click)
 */
export function dragColumnCorner(canvas, point, { bypass = false, oneWay = false } = {}) {
  const state = canvas.columnCornerState;
  const column = state && columnOf(canvas, state.columnId);
  if (!column) return false;
  const pressed = state.pointerStart;
  const moved = { x: point.x - pressed.x, y: point.y - pressed.y };
  if (!state.moved && Math.hypot(moved.x, moved.y) <= canvas.px(CLICK_PX)) return false;
  state.moved = true;
  state.lastPoint = point;
  const placement = canvas.controller.getColumnCornerPlacement(column.id, {
    keep: state.keep,
    point: { x: point.x + state.offset.x, y: point.y + state.offset.y },
    from: state.from,
    zoom: canvas.zoomLevel,
    bypass,
    only: oneWay ? (Math.abs(moved.x) >= Math.abs(moved.y) ? 'x' : 'y') : null,
  });
  const room = canvas.getRoomRect(column.roomId);
  if (!placement || !room?.width || !room?.height) return true;
  state.from = placement.corner;
  state.placement = placement;
  const { rect } = placement;
  column.preview = {
    centerU: (rect.x + rect.width / 2 - room.x) / room.width,
    centerV: (rect.y + rect.height / 2 - room.y) / room.height,
    width: placement.width,
    height: placement.height,
  };
  return true;
}

/**
 * Shift or Alt pressed or released during a corner drag (4f-2): the drag redone where the pointer
 * is, without waiting for it to move.
 * @returns {boolean} whether the column changed
 */
export function columnCornerKeys(canvas, keys) {
  const state = canvas.columnCornerState;
  return Boolean(
    state?.moved && state.lastPoint && dragColumnCorner(canvas, state.lastPoint, keys)
  );
}

/** The release: the column resized as previewed (`resize_column`), or nothing for a click. */
export async function endColumnCorner(canvas) {
  const state = canvas.columnCornerState;
  canvas.columnCornerState = null;
  const column = state && columnOf(canvas, state.columnId);
  if (!column) return;
  if (state.moved && state.placement)
    await canvas.controller.resizeColumn({
      roomId: column.roomId,
      columnId: column.id,
      keep: state.keep,
      width: state.placement.width,
      height: state.placement.height,
    });
  delete column.preview;
}

/** Esc, the pointer lost, the tool changed: the drag ends, nothing changed. */
export function cancelColumnCorner(canvas) {
  const state = canvas.columnCornerState;
  if (!state) return;
  canvas.columnCornerState = null;
  const column = columnOf(canvas, state.columnId);
  if (column) delete column.preview;
}

/** A corner drag's lengths (C5), or null when none is moving. */
export function columnCornerLengths(canvas, { minLength }) {
  const state = canvas.columnCornerState;
  const column = state?.moved && state.placement && columnOf(canvas, state.columnId);
  if (!column) return null;
  const room = (canvas.rooms || []).find((entry) => entry.id === column.roomId);
  return columnResizeLengths(room, state.placement.rect, state.keep, { minLength });
}

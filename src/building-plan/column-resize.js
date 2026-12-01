import { planIssue } from './model.js';
import { columnCorners } from './free-wall-targets.js';
import { columnTargets } from './column-targets.js';
import { snapColumnCorner } from './column-corner-snapping.js';

/**
 * A column resized by a corner (step 4, 4f, T7, C1 to C5; 2026-12-01).
 *
 * - `resize_column`, a command by ids that a host, an AI or a laser meter's app can run without a
 *   canvas:
 *     { type: 'resize_column', floorId, roomId, columnId,
 *       keep: { x: 'left' | 'right', y: 'top' | 'bottom' }, width, height }
 *   The corner `keep` names stays (sides named as drawn: left the least x, top the least y); the
 *   column takes `width` and `height` (its depth), in metres. It runs as an `update_element`, so it
 *   is one undo step, and core's placement rules refuse a column that would leave its room or
 *   overlap (`room-contents.js`). A turned column has no corners to drag (nor typed lengths).
 * - Where a dragged corner lands on the canvas (`buildingPlanColumnCornerPlacement`): through
 *   `column-corner-snapping.js`, with the column's new rect and size for the drawing and the
 *   command.
 */

const KEEP = { x: ['left', 'right'], y: ['top', 'bottom'] };
// The command's own keys; the rest (pins, the thickness anchor) go on with the edit.
const KEYS = ['type', 'columnId', 'keep', 'width', 'height'];

const micron = (value) => Math.round(value * 1e6) / 1e6;
const refuse = (code, message) => {
  throw Object.assign(new Error(message), { issues: [planIssue(code, message)] });
};
const named = (keep) => KEEP.x.includes(keep?.x) && KEEP.y.includes(keep?.y);
// Which way the column runs from its kept corner, on each axis.
const awayFrom = (keep) => ({ x: keep.x === 'left' ? 1 : -1, y: keep.y === 'top' ? 1 : -1 });

/**
 * The operation a `resize_column` command stands for, on the plan as it is.
 * @param {object} plan the session's snapshot
 * @param {object} command
 * @returns {object} an `update_element` of the column, with the command's other keys
 * @throws {Error} with `issues`: `invalid_length`, `column_not_found`, `column_turned`
 */
export function resolveBuildingPlanColumnResize(plan, command) {
  const { floorId, roomId, columnId, keep, width, height } = command;
  if (!named(keep) || !(width > 0) || !(height > 0))
    refuse('invalid_length', 'Give the column a width and a depth, and say which corner stays.');
  const floor = plan.floors?.find((entry) => entry.id === floorId);
  const room = floor?.rooms.find((entry) => entry.id === roomId);
  const column = room?.columns?.find((entry) => entry.id === columnId);
  if (!column?.position) refuse('column_not_found', 'That column is not in this room.');
  if (column.rotation) refuse('column_turned', "A turned column can't be resized by its corners.");
  const away = awayFrom(keep);
  const kept = {
    x: column.position.x - (away.x * column.width) / 2,
    y: column.position.y - (away.y * column.height) / 2,
  };
  const rest = Object.fromEntries(Object.entries(command).filter(([key]) => !KEYS.includes(key)));
  return {
    ...rest,
    type: 'update_element',
    floorId,
    roomId,
    collection: 'columns',
    elementId: column.id,
    element: {
      position: {
        x: micron(kept.x + (away.x * width) / 2),
        y: micron(kept.y + (away.y * height) / 2),
      },
      width: micron(width),
      height: micron(height),
    },
  };
}

/**
 * Where a column's dragged corner lands, the corner `keep` names staying.
 * @param {object} view the canvas snapshot, with `gridSize` (and `lengthStep` in imperial)
 * @param {{ columnId: string, keep: { x: string, y: string }, point: { x: number, y: number },
 *   from?: { x: number, y: number } | null, zoom?: number, bypass?: boolean,
 *   snapping?: boolean, only?: 'x' | 'y' | null }} options canvas units; `from`: where the corner
 *   last landed (the column's own corner when the drag starts); `only` (Shift, 4f-2): the one
 *   axis the corner moves on, the other side keeping its size exactly
 * @returns {{ corner: object, rect: { x: number, y: number, width: number, height: number },
 *   keep: object, width: number, height: number } | null} `width` and `height` in metres; null
 *   for a column it doesn't know, a turned one, or no place that fits
 */
export function buildingPlanColumnCornerPlacement(
  view,
  { columnId, keep, point, from = null, zoom = 1, bypass = false, snapping = true, only = null }
) {
  const gridSize = view.gridSize || 20;
  const column = (view.columns || []).find((entry) => entry.id === columnId);
  if (!column || column.rotation || !named(keep) || !point) return null;
  const room = (view.rooms || []).find((entry) => entry.id === column.roomId);
  const [a, , c] = columnCorners(column, room, gridSize);
  if (!a) return null;
  const away = awayFrom(keep);
  const kept = { x: away.x > 0 ? a.x : c.x, y: away.y > 0 ? a.y : c.y };
  const dragged = { x: away.x > 0 ? c.x : a.x, y: away.y > 0 ? c.y : a.y };
  const other = { x: 'y', y: 'x' }[only];
  const { corner, fits } = snapColumnCorner(point, {
    kept,
    away,
    from: from || dragged,
    held: other ? { [other]: dragged[other] } : {},
    targets: columnTargets(view, { roomId: column.roomId, columnId }),
    gridSize,
    tolerance: () => 8 / zoom,
    free: bypass || !snapping,
    stepM: view.lengthStep || undefined,
  });
  if (!fits) return null;
  const rect = {
    x: Math.min(kept.x, corner.x),
    y: Math.min(kept.y, corner.y),
    width: Math.abs(corner.x - kept.x),
    height: Math.abs(corner.y - kept.y),
  };
  return {
    corner,
    rect,
    keep,
    width: micron(rect.width / gridSize),
    height: micron(rect.height / gridSize),
  };
}

/**
 * A column or one of its corners pressed, dragged and released, and a column placed with its tool.
 */
import { columnCornerAt, startColumnCorner } from '../column-corners.js';
import { columnRatios } from '../column-placement.js';
import { movePoint } from '../move-one-way.js';
import { distance } from './shapes.js';
import {
  DEFAULT_COLUMN_HEIGHT_M,
  DEFAULT_COLUMN_VERTICAL_HEIGHT_M,
  DEFAULT_COLUMN_WIDTH_M,
} from './sizes.js';

export const COLUMN_GESTURES_METHODS = {
  /** A press on a selected column's corner: it resizes. True when it took the press. */
  pressColumnCorner(point) {
    // A selected column's corner (4f): resized, the corner across kept.
    const columnCorner = columnCornerAt(this, point);
    if (columnCorner) {
      startColumnCorner(this, columnCorner, point);
      this.pendingFocus = () => this.controller?.focusColumn?.(columnCorner.columnId);
      this.render();
      return true;
    }
    return false;
  },

  /** A press on a column: its drag starts. True when it took the press. */
  pressColumn(point, caps) {
    const columnHit = this.findColumnHit(point);
    if (columnHit) {
      this.pendingFocus = () => this.controller?.focusColumn?.(columnHit.column.id);
      if (!caps.canMoveStructural) {
        this.selectRoomOf(columnHit.column.roomId);
        return true;
      }
      const { column } = columnHit;
      this.selectedColumnId = column.id;
      this.selectedBeamId = null;
      this.selectedWallId = null;
      this.selectedDoorId = null;
      this.selectedWindowId = null;
      const center = column._renderCenter || { x: point.x, y: point.y };
      this.columnDragState = {
        columnId: column.id,
        pointerStart: point,
        offsetX: center.x - point.x,
        offsetY: center.y - point.y,
        lastCenter: { x: center.x, y: center.y },
        moved: false,
      };
      this.setHoverState(null);
      this.updateCursor();
      this.render();
      return true;
    }
    return false;
  },

  /** The column's step. */
  dragColumn(point, event) {
    const state = this.columnDragState;
    const column = this.columns.find((c) => c.id === state.columnId);
    if (!column) return;
    const roomRect = this.getRoomRect(column.roomId);
    if (!roomRect) return;

    // A click that wobbles a little is still a click: it doesn't move the column.
    if (!state.moved && distance(point, state.pointerStart) <= this.px(3)) return;
    // Shift: one direction (SM1).
    const { point: to, only } = movePoint(state.pointerStart, point, event.shiftKey);
    const snapped = this.snapColumnPoint(
      { x: to.x + state.offsetX, y: to.y + state.offsetY },
      {
        roomId: column.roomId,
        columnId: column.id,
        width: column.width || DEFAULT_COLUMN_WIDTH_M,
        height: column.height || DEFAULT_COLUMN_HEIGHT_M,
        from: state.lastCenter,
        only,
      }
    );
    if (!snapped) return;
    state.lastCenter = snapped.point;
    const ratios = columnRatios(snapped.point, roomRect);
    column.preview = {
      centerU: ratios.u,
      centerV: ratios.v,
    };
    state.moved = true;
    this.render();
  },

  /** The column moved to where its drag left it. */
  async releaseColumn() {
    const state = this.columnDragState;
    const column = this.columns.find((c) => c.id === state.columnId);
    if (column) {
      const preview = column.preview;
      if (preview && state.moved) {
        await this.controller?.updateColumn?.(column.id, {
          centerU: preview.centerU,
          centerV: preview.centerV,
        });
      }
      if (column.preview) {
        delete column.preview;
      }
    }
    this.columnDragState = null;
    this.updateCursor();
    this.render();
  },

  /** The column tool's press: a column placed there. */
  async placeColumn(point, caps) {
    if (!caps.canDrawColumn) return;
    const room = this.findRoomAtPoint(point);
    if (!room) {
      return;
    }
    const roomRect = this.getRoomRect(room.id);
    if (!roomRect) {
      return;
    }
    const placed = this.snapColumnPoint(point, {
      roomId: room.id,
      width: DEFAULT_COLUMN_WIDTH_M,
      height: DEFAULT_COLUMN_HEIGHT_M,
    });
    if (!placed) return;
    const ratios = columnRatios(placed.point, roomRect);
    const created = await this.controller?.createColumn?.(room.id, {
      centerU: ratios.u,
      centerV: ratios.v,
      width: DEFAULT_COLUMN_WIDTH_M,
      height: DEFAULT_COLUMN_HEIGHT_M,
      vertical: DEFAULT_COLUMN_VERTICAL_HEIGHT_M,
    });
    if (created) {
      this.selectedColumnId = created.id;
      this.selectedBeamId = null;
      this.selectedWallId = null;
      this.selectedDoorId = null;
      this.selectedWindowId = null;
    }
    this.render();
  },
};

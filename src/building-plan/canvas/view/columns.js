/**
 * Columns: found under a point, snapped, and drawn.
 */
import { columnCornerHandles } from '../column-corners.js';
import { snapColumnCentre } from '../column-placement.js';
import { COLUMN_GRIP_RADIUS, drawGrip, drawHandle } from '../draw/handles.js';
import { levelTheme } from '../draw/scope-levels.js';
import { drawColumnSymbol } from '../draw/symbols.js';
import { inflateRect, metersToLength, pointInRect } from './shapes.js';
import { DEFAULT_COLUMN_HEIGHT_M, DEFAULT_COLUMN_WIDTH_M, OPENING_HIT_TOLERANCE } from './sizes.js';
import { selectedId } from '../selected.js';

export const COLUMNS_METHODS = {
  /** The column at `point`, up to `reach` screen pixels from it, or a mouse's few. */
  findColumnHit(point, reach = 0) {
    const around = this.px(Math.max(OPENING_HIT_TOLERANCE / 2, reach));
    for (let i = this.columns.length - 1; i >= 0; i -= 1) {
      const column = this.columns[i];
      if (!column) continue;
      if (column.isDimmed) continue;
      const rect = column._renderRect ? inflateRect(column._renderRect, around) : null;
      const labelRect = column._labelRect;
      if (labelRect && pointInRect(point, labelRect)) {
        return { type: 'label', column };
      }
      if (rect && pointInRect(point, rect)) {
        return { type: 'body', column };
      }
    }
    return null;
  },

  /**
   * A column's centre through core's column snapping (`column-placement.js`); null when it fits
   * nowhere near.
   * @param {{ x: number, y: number }} center
   * @param {{ roomId: string, columnId?: string, width: number, height: number, from?: object }} column
   * @returns {{ point: { x: number, y: number } } | null}
   */
  snapColumnPoint(center, column) {
    const snapped = snapColumnCentre(this, center, column);
    return snapped ? { point: { x: snapped.x, y: snapped.y } } : null;
  },

  getColumnRenderInfo(column) {
    const roomRect = this.getRoomRect(column.roomId);
    if (!roomRect || roomRect.width === 0 || roomRect.height === 0) {
      return null;
    }
    const preview = column.preview || null;
    const centerU = preview ? preview.centerU : column.centerU;
    const centerV = preview ? preview.centerV : column.centerV;
    const widthMeters = preview && preview.width != null ? preview.width : column.width;
    const heightMeters = preview && preview.height != null ? preview.height : column.height;

    const center = {
      x: roomRect.x + centerU * roomRect.width,
      y: roomRect.y + centerV * roomRect.height,
    };
    const widthPx = Math.max(
      10,
      metersToLength(widthMeters || DEFAULT_COLUMN_WIDTH_M, this.gridSize)
    );
    const heightPx = Math.max(
      10,
      metersToLength(heightMeters || DEFAULT_COLUMN_HEIGHT_M, this.gridSize)
    );
    const rect = {
      x: center.x - widthPx / 2,
      y: center.y - heightPx / 2,
      width: widthPx,
      height: heightPx,
    };
    // Its short name, from core's snapshot (3b, 2026-12-11).
    const label = column.displayLabel || column.label;
    const labelAnchor = { x: center.x, y: rect.y - 6 };

    column._renderRect = rect;
    column._renderCenter = center;

    return { center, rect, label, labelAnchor, widthPx, heightPx };
  },

  drawColumn(column) {
    column._renderRect = null;
    column._labelRect = null;
    const info = this.getColumnRenderInfo(column);
    if (!info) return;
    const ctx = this.ctx;
    const isSelected = selectedId(this, 'columns') === column.id;
    const tones = levelTheme(this.planTheme, this.levelOf('columns', column));
    ctx.save();
    drawColumnSymbol(ctx, info.rect, {
      theme: tones,
      selected: isSelected,
      pixel: 1 / this.zoomLevel,
    });
    ctx.restore();
    if (isSelected && this.showsHandles('canMoveStructural')) {
      const { x, y, width, height } = info.rect;
      drawGrip(
        ctx,
        { x: x + width / 2, y: y + height / 2 },
        [
          { x: 1, y: 0 },
          { x: 0, y: 1 },
        ],
        {
          theme: this.planTheme,
          pixel: this.px(1),
          radius: COLUMN_GRIP_RADIUS,
          hot: this.isHot(`column:${column.id}`),
        }
      );
      // Its corners, to resize it (4f).
      for (const handle of columnCornerHandles(this))
        drawHandle(ctx, handle.point, {
          theme: this.planTheme,
          pixel: this.px(1),
          hot: this.isHot(handle.key),
        });
    }

    if ((this.shouldShowLabel('columns') || isSelected) && info.label) {
      const labelRect = this.drawLabelBadge(info.label, info.labelAnchor, {
        position: 'top',
        theme: tones,
        color: isSelected ? this.planTheme.accent : null,
      });
      if (labelRect) {
        column._labelRect = labelRect;
      }
    } else {
      column._labelRect = null;
    }
  },
};

/**
 * Doors and windows as drawn: where each stands on its wall, its symbol, name and handles.
 */
import { drawCapsule, drawHandle } from '../draw/handles.js';
import { levelTheme } from '../draw/scope-levels.js';
import { drawDoorSymbol, drawWindowSymbol } from '../draw/symbols.js';
import { clamp, distance, getSegmentPoints, lengthToMeters } from './shapes.js';

const DOOR_LINE_WIDTH = 6;
const WINDOW_LINE_WIDTH = 6;

export const OPENINGS_METHODS = {
  getOpeningCollection(type) {
    if (type === 'door') return Array.isArray(this.doors) ? this.doors : [];
    if (type === 'window') return Array.isArray(this.windows) ? this.windows : [];
    return [];
  },

  getOpeningById(type, id) {
    if (!id) return null;
    const collection = this.getOpeningCollection(type);
    return collection.find((entry) => entry && entry.id === id) || null;
  },

  getOpeningGeometry(opening, overrides = {}) {
    if (!opening) return null;
    const wall = this.walls.find((entry) => entry.id === opening.wallId);
    if (!wall) return null;

    const wallPoints =
      opening.physical && wall.axisPoints ? wall.axisPoints : this.getRenderedWallPoints(wall);
    if (!Array.isArray(wallPoints) || wallPoints.length < 2) {
      return null;
    }

    const segmentIndexRaw =
      overrides.segmentIndex !== undefined ? overrides.segmentIndex : opening.segmentIndex || 0;
    const segment = getSegmentPoints(wallPoints, segmentIndexRaw);
    if (!segment) {
      return null;
    }

    const startRatioRaw =
      overrides.startRatio !== undefined ? overrides.startRatio : opening.startRatio || 0;
    const endRatioRaw =
      overrides.endRatio !== undefined ? overrides.endRatio : opening.endRatio || 0;

    const startRatio = clamp(startRatioRaw, 0, 1);
    const endRatio = clamp(Math.max(endRatioRaw, startRatio), 0, 1);
    const spanRatio = clamp(endRatio - startRatio, 0, 1);

    const segmentLength = distance(segment.start, segment.end);
    const widthPixels = segmentLength * spanRatio;
    const computedWidthMeters = lengthToMeters(widthPixels, this.gridSize);
    const widthMeters = Number.isFinite(opening.width) ? opening.width : computedWidthMeters;

    const startPoint = {
      x: segment.start.x + (segment.end.x - segment.start.x) * startRatio,
      y: segment.start.y + (segment.end.y - segment.start.y) * startRatio,
    };
    const endPoint = {
      x: segment.start.x + (segment.end.x - segment.start.x) * endRatio,
      y: segment.start.y + (segment.end.y - segment.start.y) * endRatio,
    };
    const centerPoint = {
      x: (startPoint.x + endPoint.x) / 2,
      y: (startPoint.y + endPoint.y) / 2,
    };

    const unit =
      segmentLength === 0
        ? { x: 0, y: 0 }
        : {
            x: (segment.end.x - segment.start.x) / segmentLength,
            y: (segment.end.y - segment.start.y) / segmentLength,
          };
    const perpendicular = { x: -unit.y, y: unit.x };

    return {
      opening,
      wall,
      segmentIndex: clamp(segmentIndexRaw, 0, wallPoints.length - 2),
      startRatio,
      endRatio,
      spanRatio,
      segmentLength,
      widthPixels,
      widthMeters,
      computedWidthMeters,
      startPoint,
      endPoint,
      centerPoint,
      unit,
      perpendicular,
    };
  },

  drawOpenings() {
    for (const [type, collection] of [
      ['door', this.doors],
      ['window', this.windows],
    ]) {
      for (const opening of collection) opening._labelRect = null;
      const chosen = new Map();
      for (const opening of collection) {
        const key = opening.subjectId || opening.id;
        const previous = chosen.get(key);
        const selected = type === 'door' ? this.selectedDoorId : this.selectedWindowId;
        if (
          !previous ||
          opening.id === selected ||
          (previous.id !== selected &&
            (previous.isDimmed ||
              opening.roomId === (this.controller?.getActiveRoomId?.() || this.selectedRoomId)))
        )
          chosen.set(key, opening);
      }
      for (const opening of chosen.values()) this.drawOpening(opening, type);
    }
  },

  drawOpening(opening, type) {
    opening._labelRect = null;
    let overrides;
    if (
      this.openingDragState &&
      this.openingDragState.type === type &&
      this.openingDragState.openingId === opening.id &&
      this.openingDragState.preview
    ) {
      overrides = this.openingDragState.preview;
    }
    const geometry = this.getOpeningGeometry(opening, overrides);
    if (!geometry) return;

    const ctx = this.ctx;
    const isDoor = type === 'door';
    const isSelected = isDoor
      ? this.selectedDoorId === opening.id
      : this.selectedWindowId === opening.id;
    const lineWidth = isDoor ? DOOR_LINE_WIDTH : WINDOW_LINE_WIDTH;
    const isDimmed = Boolean(opening.isDimmed);

    ctx.save();
    // The opening occupies its host's full band when the wall is physical.
    const thickness =
      opening.physical?.thickness > 0 ? opening.physical.thickness * this.gridSize : lineWidth;
    (isDoor ? drawDoorSymbol : drawWindowSymbol)(ctx, geometry, {
      thickness,
      theme: levelTheme(this.planTheme, this.levelOf(isDoor ? 'doors' : 'windows', opening)),
      selected: isSelected,
      pixel: 1 / this.zoomLevel,
      // Its leaf or sashes and swing (door swing and windows, 2026-12-17): core's, in this
      // drawn opening's frame; a window's only with `windowSwing` (`FormRenderer`'s
      // `buildingPlanWindowSwing`, off by default), a double casement's middle line either way.
      swing: opening.swing || null,
      showSwing: isDoor || this.windowSwing === true,
    });
    ctx.restore();

    const labelType = isDoor ? 'doors' : 'windows';
    // While dragged, its chain of lengths takes the place beside it (3-L1), not its name.
    const chained = Boolean(
      this.openingDragState?.moved && this.openingDragState.openingId === opening.id
    );
    if ((this.shouldShowLabel(labelType) || isSelected) && !isDimmed && !chained) {
      // Its own short name, from core's snapshot (3b, 2026-12-11).
      const labelText = opening.displayLabel || opening.label;
      if (labelText && isSelected) {
        opening._labelRect = this.drawSelectedName(
          labelText,
          geometry.startPoint,
          geometry.endPoint,
          opening.roomId,
          opening.physical ? thickness / 2 : 0
        );
      } else if (labelText) {
        const labelOffset = lineWidth / 2 + 6;
        const labelAnchor = {
          x: geometry.centerPoint.x,
          y: geometry.centerPoint.y - labelOffset,
        };
        const labelRect = this.drawLabelBadge(labelText, labelAnchor, { position: 'top' });
        if (labelRect) {
          opening._labelRect = labelRect;
        }
      }
    } else {
      opening._labelRect = null;
    }

    if (isSelected) {
      this.drawOpeningHandles(geometry, opening.id);
    }
  },

  /**
   * A selected door's or window's handles, where the canvas allows them: its two ends (resize)
   * and the capsule that slides it (move).
   */
  drawOpeningHandles(geometry, openingId) {
    const style = { theme: this.planTheme, pixel: this.px(1) };
    const key = (handle) => `opening:${openingId}:${handle}`;
    if (this.showsHandles('canResize')) {
      drawHandle(this.ctx, geometry.startPoint, { ...style, hot: this.isHot(key('start')) });
      drawHandle(this.ctx, geometry.endPoint, { ...style, hot: this.isHot(key('end')) });
    }
    if (!this.showsHandles('canMove')) return;
    const direction = {
      x: geometry.endPoint.x - geometry.startPoint.x,
      y: geometry.endPoint.y - geometry.startPoint.y,
    };
    drawCapsule(this.ctx, geometry.centerPoint, direction, {
      ...style,
      hot: this.isHot(key('center')),
    });
  },
};

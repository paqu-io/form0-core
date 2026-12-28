/**
 * Walls as drawn: their material, the selected one's line and name, and the one being drawn.
 */
import { formatLength } from '../draw/dimensions.js';
import { drawHandle } from '../draw/handles.js';
import { clipInside } from '../draw/plaster-bands.js';
import { levelTheme } from '../draw/scope-levels.js';
import { bandAlong, markWidth, tracePolygon } from '../draw/selection-band.js';
import { nameBeside } from '../draw/selection-name.js';
import { wallBeamLines } from '../draw/wall-beams.js';
import { drawWallFootprints } from '../draw/walls.js';
import { freeWallSide } from '../free-wall-side.js';
import { planText } from '../plan-text.js';
import { plasterLabel } from '../plaster-values.js';
import { litWallPoints } from '../wall-pick.js';
import { pointInRoom } from './shapes.js';
import { litWallId, selectedId } from '../selected.js';

// How wide the side of a free wall in its own entry is marked, in screen pixels.
const SIDE_WIDTH = 4;

export const WALLS_METHODS = {
  drawPhysicalWalls() {
    drawWallFootprints(this.ctx, this.wallFootprints, {
      theme: this.planTheme,
      levelOf: (wall) => this.levelOf('footprints', wall),
      zoom: this.zoomLevel,
    });
  },

  drawWall(wall) {
    const ctx = this.ctx;
    const points = this.getRenderedWallPoints(wall);
    if (!Array.isArray(points) || points.length < 2) return;
    const tones = levelTheme(this.planTheme, this.levelOf('walls', wall));
    const start = points[0];
    const end = points[points.length - 1] || points[0];
    // A free wall comes by its centreline (4a-3); its own side, the row's face, is drawn and named.
    const line = freeWallSide(wall, points);
    const [lineStart, lineEnd] = [line[0], line[line.length - 1] || line[0]];

    wall._renderStart = start ? { ...start } : null;
    wall._renderEnd = end ? { ...end } : null;
    wall._labelRect = null;

    ctx.save();
    // A free wall (its Split portions too) is drawn as a whole when selected (4a-3c): its body
    // outlined, no heavier side, but in its own entry, where its row's side shows, "This side".
    const freeWall = Boolean(wall.sidePoints);
    const selected = litWallId(this) === wall.id;
    const ownEntry = freeWall && this.focus?.collection === 'walls' && this.focus.id === wall.id;
    const heavy = (selected && !freeWall) || ownEntry;
    // A selected room wall runs on over the caps next to it, up to the room's corner (core's
    // `extentPoints`; not while it is previewed).
    const extent = heavy && !freeWall ? litWallPoints(this, wall) : line;
    ctx.strokeStyle = heavy ? this.planTheme.accent : tones.wall;
    const mark = markWidth('wall', this.px(1));
    ctx.lineWidth = heavy ? (freeWall ? this.px(SIDE_WIDTH) : mark) : 3;
    // A selected room wall's mark keeps to the wall's side of its face, so the plaster in the room
    // shows (2b hand test).
    const wallRoom = heavy && !freeWall && (this.rooms || []).find((r) => r.id === wall.roomId);
    const beside = Boolean(wallRoom?.vertices?.length && !wallRoom.previewRect);
    // In its own entry a free wall's "This side" line keeps inside its body too.
    const body =
      heavy && freeWall && (this.wallFootprints || []).find((f) => f.id === wall.physicalWallId);
    if (body?.polygons?.length) {
      clipInside(ctx, body.polygons);
      ctx.lineWidth = this.px(2 * SIDE_WIDTH);
    }
    ctx.beginPath();
    if (beside) {
      const inRoom = (point) => pointInRoom(point, wallRoom);
      for (const strip of bandAlong(extent, mark, inRoom)) tracePolygon(ctx, strip);
      ctx.fillStyle = this.planTheme.accent;
      ctx.fill();
    } else {
      ctx.moveTo(extent[0].x, extent[0].y);
      for (const point of extent.slice(1)) ctx.lineTo(point.x, point.y);
      if (!this.wallFootprints || heavy) ctx.stroke();
    }
    ctx.restore();
    if (selected && freeWall) this.drawFreeWallOutline(wall);
    const sideMiddle = ownEntry ? this.drawFreeWallSideLabel(wall, line, start, end) : null;

    if (selected && this.showsHandles('canResize', 'canMoveStructural')) {
      const style = { theme: this.planTheme, pixel: this.px(1) };
      const ends = extent === line ? [start, end] : [extent[0], extent[extent.length - 1]];
      ends.forEach((point, index) =>
        drawHandle(ctx, point, {
          ...style,
          hot: this.isHot(`wall:${wall.id}:${index === 0 ? 'start' : 'end'}`),
        })
      );
    }

    // A selected wall is named, unless one of its openings is the selection.
    const named = selectedId(this, 'walls') === wall.id;
    if (this.shouldShowLabel('walls') || named) {
      const labelText = wall.displayLabel || wall.label;
      if (labelText && lineStart && lineEnd && named) {
        // With its plaster while the plaster shows (step 2, S6).
        const plaster =
          this.layers?.plaster !== false &&
          plasterLabel(wall.plaster, {
            freeWall,
            presentation: this.presentation,
          });
        const nameText = plaster ? `${labelText} · ${plaster}` : labelText;
        // Its bands and beams, top to bottom by height (D1b).
        const lines = wallBeamLines(wall, this.wallBeams, (metres) =>
          formatLength(metres, this.presentation)
        );
        // A free wall's name beside its body (off "This side" in its own entry).
        wall._labelRect = freeWall
          ? this.drawSelectedName(
              nameText,
              start,
              end,
              wall.roomId,
              ((wall.thickness ?? 0) * this.gridSize) / 2,
              sideMiddle,
              lines
            )
          : this.drawSelectedName(nameText, lineStart, lineEnd, wall.roomId, 0, null, lines);
      } else if (labelText && lineStart && lineEnd) {
        const anchor = {
          x: (lineStart.x + lineEnd.x) / 2,
          y: (lineStart.y + lineEnd.y) / 2,
        };
        const offset = ctx.lineWidth / 2 + 6;
        const labelRect = this.drawLabelBadge(
          labelText,
          { x: anchor.x, y: anchor.y - offset },
          { position: 'top', theme: tones }
        );
        if (labelRect) {
          wall._labelRect = labelRect;
        }
      }
    } else {
      wall._labelRect = null;
    }
  },

  /**
   * A selected (or list-hovered) free wall shows as a whole (after the V1 hand test; 4a-3c): its
   * body outlined, about as heavy as a selected room wall's mark. Returns the body's centre.
   */
  drawFreeWallOutline(wall) {
    const footprint = (this.wallFootprints || []).find((entry) => entry.id === wall.physicalWallId);
    const corners = (footprint?.polygons || []).flat();
    if (!corners.length) return null;
    const ctx = this.ctx;
    ctx.save();
    // Inside the body, so both faces' plaster shows (2b hand test).
    clipInside(ctx, footprint.polygons);
    ctx.strokeStyle = this.planTheme.accent;
    ctx.lineWidth = 2 * markWidth('freeWall', this.px(1));
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const polygon of footprint.polygons) tracePolygon(ctx, polygon);
    ctx.stroke();
    ctx.restore();
    return {
      x: corners.reduce((sum, point) => sum + point.x, 0) / corners.length,
      y: corners.reduce((sum, point) => sum + point.y, 0) / corners.length,
    };
  },

  /**
   * In a free wall's own entry, its row's side (the face its fields tag "This side", 4a-3c) is
   * named off its body. Returns the side's middle, for the wall's name to keep away from.
   */
  drawFreeWallSideLabel(wall, line, start, end) {
    const room = (this.rooms || []).find((entry) => entry.id === wall.roomId);
    const [a, b] = [line[0], line[line.length - 1]];
    const text = planText('plan.side.this');
    const size = this.computeLabelRect(text, { x: 0, y: 0 }, { position: 'center' });
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (!size || !a || !b) return middle;
    // Off the body: across the centreline, beyond the row's face.
    const offsetOf = (point) =>
      (end.x - start.x) * (point.y - start.y) - (end.y - start.y) * (point.x - start.x);
    const beyond = (point) =>
      Math.sign(offsetOf(point)) === Math.sign(offsetOf(middle)) &&
      Math.abs(offsetOf(point)) > Math.abs(offsetOf(middle));
    const centre = nameBeside(a, b, {
      size,
      clearance: this.px(4),
      isInside: (point) => Boolean(room && pointInRoom(point, room)) && beyond(point),
    });
    this.drawLabelBadge(text, centre, { position: 'center', color: this.planTheme.accent });
    return middle;
  },

  drawDraftWall(start, end) {
    const ctx = this.ctx;
    ctx.save();
    ctx.setLineDash([this.px(6), this.px(4)]);
    ctx.strokeStyle = this.planTheme.accent;
    ctx.lineWidth = this.px(2);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    ctx.restore();
  },
};

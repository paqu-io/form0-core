/**
 * Rooms on the plan: found under a point, moved, drawn, and the one being drawn.
 */
import { buildingPlanFittedLabel } from '../../label-placement.js';
import { clipOutside } from '../draw/plaster-bands.js';
import { levelTheme, OUT } from '../draw/scope-levels.js';
import { OPENING_STEP_M } from '../opening-snap.js';
import { pointInRect, pointInRoom, roundPoints, roundRectValues } from './shapes.js';

export const ROOMS_METHODS = {
  findRoomAtPoint(point) {
    for (let i = this.rooms.length - 1; i >= 0; i -= 1) {
      const room = this.rooms[i];
      if (room && room.isDimmed) continue;
      if (room._labelRect && pointInRect(point, room._labelRect)) {
        return room;
      }
      const rect = room.previewRect || room.rect;
      if (!rect) continue;
      if (pointInRoom(point, room)) {
        return room;
      }
    }
    return null;
  },

  snapRoomOrigin(room, origin, only = null) {
    const initial = this.gestureRooms?.get(room.id);
    if (!initial?.vertices?.length) return origin;
    const points = initial.vertices.map((point) => ({
      x: point.x + origin.x - initial.rect.x,
      y: point.y + origin.y - initial.rect.y,
    }));
    const snapped = this.controller.interaction.snapTranslation(points, {
      roomId: room.id,
      zoom: this.zoomLevel,
      originalPoints: initial.vertices,
      bypass: Boolean(this.lastPointerEvent?.altKey),
      only,
    });
    return { x: origin.x + snapped[0].x - points[0].x, y: origin.y + snapped[0].y - points[0].y };
  },

  previewRoomMovement(roomId, newRect) {
    const roundedRect = newRect ? roundRectValues(newRect) : null;
    let targetRoom = null;
    this.rooms.forEach((room) => {
      if (room.id === roomId && roundedRect) {
        room.previewRect = roundedRect;
        targetRoom = room;
      } else {
        delete room.previewRect;
      }
    });

    const targetRect = roundedRect || newRect;

    this.walls.forEach((wall) => {
      if (!targetRoom || !targetRect || wall.roomId !== roomId) {
        delete wall.previewPoints;
        return;
      }

      const fromRect = targetRoom.rect;
      const toRect = targetRect;
      const fromWidth = fromRect.width || 1;
      const fromHeight = fromRect.height || 1;

      const previewPoints = (wall.points || []).map((point) => {
        const relativeX = fromWidth === 0 ? 0 : (point.x - fromRect.x) / fromWidth;
        const relativeY = fromHeight === 0 ? 0 : (point.y - fromRect.y) / fromHeight;
        return {
          x: toRect.x + relativeX * toRect.width,
          y: toRect.y + relativeY * toRect.height,
        };
      });
      wall.previewPoints = roundPoints(previewPoints);
    });
  },

  normalizeRectangle(start, end) {
    const x1 = start.x;
    const y1 = start.y;
    const x2 = end.x;
    const y2 = end.y;
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      width: Math.abs(x2 - x1),
      height: Math.abs(y2 - y1),
    };
  },

  /**
   * A corner of a room being drawn (3c-2b): pulled into line with other rooms' corners, as a
   * corner drag is (Alt: no pull), and otherwise on whole centimetres, so the room created is
   * the one its lengths showed (core may still attach it to a room within 25 cm).
   */
  snapDraftCorner(point) {
    const { interaction } = this.controller;
    const pulled = interaction.snapPoint(point, {
      zoom: this.zoomLevel,
      bypass: Boolean(this.lastPointerEvent?.altKey),
    });
    const step = this.gridSize * (this.lengthStep || OPENING_STEP_M);
    const onStep = (axis) =>
      pulled[axis] !== point[axis] ? pulled[axis] : Math.round(point[axis] / step) * step;
    return { x: onStep('x'), y: onStep('y') };
  },

  /** The room being drawn, snapped as it will be created (3c-2b), or null. */
  draftRoomRect() {
    if (!this.roomDraft) return null;
    const rect = this.normalizeRectangle(this.roomDraft.start, this.roomDraft.current);
    return {
      x: rect.x,
      y: rect.y,
      width: Math.max(0.001, rect.width),
      height: Math.max(0.001, rect.height),
    };
  },

  drawRoom(room) {
    const ctx = this.ctx;
    const rect = room.previewRect || room.rect;
    if (!rect) return;

    room._labelRect = null;

    // While another element is marked (a wall, a door…), its room doesn't draw as selected, so
    // the mark stands out.
    const marksElement = Boolean(this.highlight && this.highlight.collection !== 'rooms');
    const isSelected = this.selectedRoomId === room.id && !marksElement;
    const level = this.levelOf('rooms', room);
    const faded = level === OUT;

    const theme = this.planTheme;
    ctx.save();
    const vertices = room.previewRect ? null : room.vertices;
    ctx.beginPath();
    if (vertices?.length) {
      ctx.moveTo(vertices[0].x, vertices[0].y);
      for (const vertex of vertices.slice(1)) ctx.lineTo(vertex.x, vertex.y);
      ctx.closePath();
    } else ctx.rect(rect.x, rect.y, rect.width, rect.height);
    // A room outside the scope has no surface: the ground shows through (1e, V1).
    if (!faded) {
      ctx.fillStyle = theme.room;
      ctx.fill();
    }
    if (isSelected) {
      ctx.fillStyle = theme.accent;
      ctx.globalAlpha = 0.1;
      ctx.fill();
    } else if (room.color && !faded) {
      ctx.fillStyle = room.color;
      ctx.globalAlpha = 0.06;
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    // The selected room's outline is drawn over the walls, on their side (2b hand test); not in a
    // room's or an element's entry, where the room is the scope (2b round 2).
    if (isSelected && !this.controller?.scope?.roomId)
      this.selectedOutline = vertices?.length
        ? vertices
        : [
            { x: rect.x, y: rect.y },
            { x: rect.x + rect.width, y: rect.y },
            { x: rect.x + rect.width, y: rect.y + rect.height },
            { x: rect.x, y: rect.y + rect.height },
          ];
    else {
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = levelTheme(theme, level).wall;
      ctx.stroke();
    }

    ctx.restore();

    if (this.shouldShowLabel('rooms')) {
      // Its full name, from core's snapshot (3b, 2026-12-11).
      const labelText = room.displayLabel || '';
      if (labelText) {
        // Inside the room, clear of its walls, shrunk when the room is small (form0-core).
        const outline = vertices?.length
          ? vertices
          : [
              { x: rect.x, y: rect.y },
              { x: rect.x + rect.width, y: rect.y },
              { x: rect.x + rect.width, y: rect.y + rect.height },
              { x: rect.x, y: rect.y + rect.height },
            ];
        // Cut with "…" when it doesn't fit even at the smallest size (3b).
        const badgeOf = (text) =>
          this.computeLabelRect(text, { x: 0, y: 0 }, { position: 'center', strong: true });
        const placement = buildingPlanFittedLabel(outline, labelText, badgeOf) || {
          text: labelText,
          x: rect.x + rect.width / 2,
          y: rect.y + rect.height / 2,
          scale: 1,
        };
        const labelRect = this.drawLabelBadge(placement.text, placement, {
          position: 'center',
          scale: placement.scale,
          strong: true,
          theme: levelTheme(theme, level),
        });
        if (labelRect) {
          room._labelRect = labelRect;
        }
      }
    } else {
      room._labelRect = null;
    }
  },

  /** The selected room's outline (from `drawRoom`), on the walls' side of its faces. */
  drawSelectedOutline() {
    const vertices = this.selectedOutline;
    if (!vertices?.length) return;
    const ctx = this.ctx;
    ctx.save();
    clipOutside(ctx, vertices);
    ctx.beginPath();
    ctx.moveTo(vertices[0].x, vertices[0].y);
    for (const point of vertices.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.closePath();
    ctx.lineWidth = 6;
    ctx.strokeStyle = this.planTheme.accent;
    ctx.stroke();
    ctx.restore();
  },

  drawDraftRoom(rect) {
    const ctx = this.ctx;
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = this.planTheme.symbol;
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
    ctx.restore();
  },
};

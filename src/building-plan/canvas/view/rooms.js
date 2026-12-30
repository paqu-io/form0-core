/**
 * Rooms on the plan: found under a point and drawn, the one being drawn too.
 */
import { buildingPlanFittedLabel } from '../../label-placement.js';
import { levelTheme, OUT } from '../draw/scope-levels.js';
import { markWidth, outlineAround, tracePolygon } from '../draw/selection-band.js';
import { clearOfLengths } from '../room-name.js';
import { pointInRect, pointInRoom } from './shapes.js';
import { selectedRoomId } from '../selected.js';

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
    // the mark stands out; nor while one of its corners is dragged (`corner-mark.js`).
    const marksElement = Boolean(this.highlight && this.highlight.collection !== 'rooms');
    const isSelected = selectedRoomId(this) === room.id && !marksElement && !this.cornerDragState;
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

    // With the other names, over the elements, once the lengths have their places (`paintNames`).
    if (this.waitingNames) this.waitingNames.push(() => this.drawRoomName(room));
    else this.drawRoomName(room);
  },

  /** A room's full name, from core's snapshot (3b, 2026-12-11). */
  drawRoomName(room) {
    const text = this.shouldShowLabel('rooms') ? room.displayLabel : '';
    if (!text) return;
    const rect = room.previewRect || room.rect;
    // Inside the room, clear of its walls, shrunk when the room is small (form0-core).
    const outline =
      !room.previewRect && room.vertices?.length
        ? room.vertices
        : [
            { x: rect.x, y: rect.y },
            { x: rect.x + rect.width, y: rect.y },
            { x: rect.x + rect.width, y: rect.y + rect.height },
            { x: rect.x, y: rect.y + rect.height },
          ];
    // Cut with "…" when it doesn't fit even at the smallest size (3b).
    const badgeOf = (name) =>
      this.computeLabelRect(name, { x: 0, y: 0 }, { position: 'center', strong: true });
    const fitted = buildingPlanFittedLabel(outline, text, badgeOf);
    const placement = fitted
      ? clearOfLengths(this, room, { outline, placement: fitted, badge: badgeOf(fitted.text) })
      : { text, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, scale: 1 };
    room._labelRect = this.drawLabelBadge(placement.text, placement, {
      position: 'center',
      scale: placement.scale,
      strong: true,
      theme: levelTheme(this.planTheme, this.levelOf('rooms', room)),
    });
  },

  /** The selected room's outline (from `drawRoom`), on the walls' side of its faces. */
  drawSelectedOutline() {
    const vertices = this.selectedOutline;
    if (!vertices?.length) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    tracePolygon(ctx, outlineAround(vertices, markWidth('room', this.px(1))));
    tracePolygon(ctx, vertices);
    ctx.fillStyle = this.planTheme.accent;
    ctx.fill('evenodd');
    ctx.restore();
  },

  drawDraftRoom(rect) {
    const ctx = this.ctx;
    ctx.save();
    ctx.setLineDash([this.px(6), this.px(4)]);
    ctx.strokeStyle = this.planTheme.symbol;
    ctx.lineWidth = this.px(1);
    ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
    ctx.restore();
  },
};

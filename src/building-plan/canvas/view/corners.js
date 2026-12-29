/**
 * Room corners' handles, the pinned walls' badges, and the split and rejoin marks.
 */
import { heldCorner } from '../corner-mark.js';
import { drawHandle, drawHeldRing, drawPinBadge, quarterAlong } from '../draw/handles.js';
import { bandAlong, markWidth, tracePolygon } from '../draw/selection-band.js';
import { drawSplitMark } from '../draw/split-mark.js';
import { MODE_SELECT } from './modes.js';
import { selectedId, selectedRoomId } from '../selected.js';
import { pointInRoom } from './shapes.js';

/** A corner's key among the hot handles (3-H1): its room and its vertex. */
export function cornerKey(corner) {
  return `corner:${corner.roomId}:${corner.id}`;
}

export const CORNERS_METHODS = {
  cornerAt(point) {
    if (!this.controller?.getCornerPlacement || !this.cutAllowed()) return null;
    return this.controller.getCornerPlacement(point, {
      roomId: this.controller.scope?.roomId || this.controller.getActiveRoomId?.(),
      preferredRoomId:
        this.controller.getActiveRoomId?.() ||
        this.controller.preferredRoomId ||
        selectedRoomId(this),
      zoom: this.zoomLevel,
    });
  },

  /** The corners drawn, which can be dragged: those of the room open, or else selected. */
  shownCorners() {
    if (!this.controller?.getCornerPlacement || !this.cutAllowed() || this.mode !== MODE_SELECT)
      return [];
    const roomId =
      this.controller.scope?.roomId ||
      this.controller.getActiveRoomId?.() ||
      this.controller.preferredRoomId ||
      selectedRoomId(this);
    return (this.corners || []).filter((corner) => corner.roomId === roomId);
  },

  /** The walls a dragged corner moves, lit as a selected wall is (`corner-mark.js`). */
  drawHeldCornerWalls() {
    const held = heldCorner(this);
    if (!held) return;
    for (const wall of this.walls)
      if (held.wallIds.includes(wall.id)) this.drawFreeWallOutline(wall);
    const { ctx } = this;
    const inRoom = (point) => pointInRoom(point, held.room);
    ctx.save();
    ctx.beginPath();
    for (const side of held.sides)
      for (const strip of bandAlong(side, markWidth('wall', this.px(1)), inRoom))
        tracePolygon(ctx, strip);
    ctx.fillStyle = this.planTheme.accent;
    ctx.fill();
    ctx.restore();
  },

  drawCornerControls() {
    if (!this.controller?.getCornerPlacement) return;
    const ctx = this.ctx;
    const style = { theme: this.planTheme, pixel: this.px(1) };
    const held = heldCorner(this);
    if (held) drawHeldRing(ctx, held.point, { ...style, radius: held.radius });
    // Corners and a free wall's split points take the handle every dragged point has (3-H1).
    for (const corner of this.shownCorners())
      drawHandle(ctx, corner.point, { ...style, hot: this.isHot(cornerKey(corner)) });
    // A pinned wall's badge, a quarter along its axis (3-P); its tooltip comes from the hover.
    this.pinBadges = [];
    for (const wall of this.walls.filter((wall) => wall.pinned)) {
      const point = quarterAlong(wall.axisPoints?.length >= 2 ? wall.axisPoints : wall.points);
      if (!point) continue;
      drawPinBadge(ctx, point, style);
      this.pinBadges.push({ wallId: wall.id, point });
    }
  },

  /** The split being placed or typed: its cut, its pieces, the 0 its length is measured from. */
  drawSplitCut() {
    const { cutDraft: mark, splitEdit } = this;
    const from = splitEdit?.from || 'start';
    const room = (this.rooms || []).find((entry) => entry.id === mark.roomId);
    const wall = (this.walls || []).find((entry) => entry.id === mark.wallId);
    drawSplitMark(this.ctx, mark, {
      from,
      thickness: (wall?.thickness ?? 0.2) * this.gridSize,
      centred: Boolean(wall?.sidePoints),
      band: markWidth('wall', this.px(1)),
      isInside: (point) => Boolean(room && pointInRoom(point, room)),
      style: { theme: this.planTheme, pixel: this.px(1) },
    });
  },

  drawEditingCuts() {
    const roomId = this.controller?.scope?.roomId;
    const nodes = (this.editingCuts || []).filter((cut) => !roomId || cut.roomId === roomId);
    const splits = this.mode === 'split' && Boolean(this.cutDraft?.start && this.cutDraft.end);
    if (this.cutDraft && !splits) nodes.push(this.cutDraft);
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = this.planTheme.handle;
    ctx.strokeStyle = this.planTheme.accent;
    ctx.lineWidth = 1.5 / this.zoomLevel;
    for (const node of nodes) {
      const marked = node === this.cutDraft || node.id === selectedId(this, 'cuts');
      ctx.beginPath();
      ctx.arc(node.point.x, node.point.y, (marked ? 5 : 3) / this.zoomLevel, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (this.cutDraft?.guide) {
      ctx.setLineDash([4 / this.zoomLevel, 4 / this.zoomLevel]);
      ctx.beginPath();
      ctx.moveTo(this.cutDraft.guide.from.x, this.cutDraft.guide.from.y);
      ctx.lineTo(this.cutDraft.guide.to.x, this.cutDraft.guide.to.y);
      ctx.stroke();
    }
    ctx.restore();
    if (splits) this.drawSplitCut();
  },
};

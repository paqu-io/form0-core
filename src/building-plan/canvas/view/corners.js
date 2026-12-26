/**
 * Room corners' handles, the pinned walls' badges, and the split and rejoin marks.
 */
import { drawHandle, drawPinBadge, quarterAlong } from '../draw/handles.js';
import { MODE_SELECT } from './modes.js';
import { selectedRoomId } from '../selected.js';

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

  drawCornerControls() {
    if (!this.controller?.getCornerPlacement) return;
    const view = this.controller.getSnapshot();
    const roomId =
      this.controller.scope?.roomId ||
      this.controller.getActiveRoomId?.() ||
      this.controller.preferredRoomId ||
      selectedRoomId(this);
    const ctx = this.ctx;
    const style = { theme: this.planTheme, pixel: this.px(1) };
    // Corners and a free wall's split points take the handle every dragged point has (3-H1).
    if (this.cutAllowed() && this.mode === MODE_SELECT)
      for (const corner of view.corners || []) {
        if (corner.roomId !== roomId) continue;
        drawHandle(ctx, corner.point, { ...style, hot: this.isHot(cornerKey(corner)) });
      }
    // A pinned wall's badge, a quarter along its axis (3-P); its tooltip comes from the hover.
    this.pinBadges = [];
    for (const wall of view.walls.filter((wall) => wall.pinned)) {
      const point = quarterAlong(wall.axisPoints?.length >= 2 ? wall.axisPoints : wall.points);
      if (!point) continue;
      drawPinBadge(ctx, point, style);
      this.pinBadges.push({ wallId: wall.id, point });
    }
  },

  drawEditingCuts() {
    const roomId = this.controller?.scope?.roomId;
    const nodes = (this.editingCuts || []).filter((cut) => !roomId || cut.roomId === roomId);
    if (this.cutDraft) nodes.push(this.cutDraft);
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = this.planTheme.handle;
    ctx.strokeStyle = this.planTheme.accent;
    ctx.lineWidth = 1.5 / this.zoomLevel;
    for (const node of nodes) {
      ctx.beginPath();
      ctx.arc(
        node.point.x,
        node.point.y,
        (node === this.cutDraft ? 5 : 3) / this.zoomLevel,
        0,
        Math.PI * 2
      );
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
    if (this.mode === 'split' && this.cutTarget?.start) {
      const origin = this.cutTarget.start;
      ctx.setLineDash([]);
      ctx.font = `${11 / this.zoomLevel}px sans-serif`;
      ctx.fillStyle = this.planTheme.accent;
      ctx.fillText('0', origin.x + 6 / this.zoomLevel, origin.y - 6 / this.zoomLevel);
    }
    ctx.restore();
  },
};

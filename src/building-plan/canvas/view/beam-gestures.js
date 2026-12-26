/**
 * A room's beam pressed, moved or dragged by an end, released, and a beam drawn with its tool.
 */
import { beamPreview, snapBeamEnd, snapBeamMove } from '../beam-placement.js';
import { releasedAsClick, startLineDraw } from '../draw-typing.js';
import { movePoint } from '../move-one-way.js';
import { distance } from './shapes.js';
import { DEFAULT_BEAM_HEIGHT_M, DEFAULT_BEAM_WIDTH_M } from './sizes.js';

export const BEAM_GESTURES_METHODS = {
  /**
   * A press on a beam, its ends first (`selectedEnd`: the selected beam's, already found): its drag
   * starts. True when it took the press.
   */
  pressBeam(point, caps, selectedEnd) {
    const beamHandleHit = selectedEnd || this.findBeamHandle(point);
    if (beamHandleHit) {
      this.pendingFocus = () => this.controller?.focusBeam?.(beamHandleHit.beam.id);
      if (!caps.canResize || !caps.canMoveStructural) {
        this.selectRoomOf(beamHandleHit.beam.roomId);
        return true;
      }
      const { beam, handle } = beamHandleHit;
      this.selectedBeamId = beam.id;
      this.selectedColumnId = null;
      this.selectedWallId = null;
      this.selectedDoorId = null;
      this.selectedWindowId = null;
      this.beamDragState = {
        beamId: beam.id,
        mode: handle === 'start' ? 'resize-start' : 'resize-end',
        handle,
        pointerStart: point,
        roomId: beam.roomId,
        original: {
          startPoint: beam._renderStart ? { ...beam._renderStart } : null,
          endPoint: beam._renderEnd ? { ...beam._renderEnd } : null,
          startU: beam.startU,
          startV: beam.startV,
          endU: beam.endU,
          endV: beam.endV,
          width: beam.width,
          height: beam.height,
        },
      };
      this.setHoverState(null);
      this.updateCursor();
      this.render();
      return true;
    }

    const beamHit = this.findBeamHit(point);
    if (beamHit) {
      this.pendingFocus = () => this.controller?.focusBeam?.(beamHit.beam.id);
      if (!caps.canMoveStructural) {
        this.selectRoomOf(beamHit.beam.roomId);
        return true;
      }
      const { beam } = beamHit;
      this.selectedBeamId = beam.id;
      this.selectedColumnId = null;
      this.selectedWallId = null;
      this.selectedDoorId = null;
      this.selectedWindowId = null;
      const roomRect = this.getRoomRect(beam.roomId);
      const startPoint = beam._renderStart;
      const endPoint = beam._renderEnd;
      this.beamDragState = {
        beamId: beam.id,
        mode: 'move',
        pointerStart: point,
        roomId: beam.roomId,
        original: {
          startPoint: startPoint ? { ...startPoint } : null,
          endPoint: endPoint ? { ...endPoint } : null,
          startU: beam.startU,
          startV: beam.startV,
          endU: beam.endU,
          endV: beam.endV,
          width: beam.width,
          height: beam.height,
        },
        roomRect,
      };
      this.setHoverState(null);
      this.updateCursor();
      this.render();
      return true;
    }
    return false;
  },

  /** The beam's step. */
  dragBeam(point, event) {
    const state = this.beamDragState;
    const beam = this.beams.find((b) => b.id === state.beamId);
    if (!beam) return;
    const roomId = state.roomId || beam.roomId;
    const roomRect = this.getRoomRect(roomId);
    if (!roomRect) return;
    // A click that wobbles a little is still a click: it doesn't move the beam.
    if (!state.moved && distance(point, state.pointerStart) <= this.px(3)) return;

    // Through core's beam snapping (3a, `beam-placement.js`).
    const at = (u, v) => ({
      x: roomRect.x + u * roomRect.width,
      y: roomRect.y + v * roomRect.height,
    });
    const originalStart =
      state.original.startPoint || at(state.original.startU, state.original.startV);
    const originalEnd = state.original.endPoint || at(state.original.endU, state.original.endV);
    const beamOptions = {
      roomId,
      beamId: beam.id,
      width: state.original.width || DEFAULT_BEAM_WIDTH_M,
    };
    let startPoint = originalStart;
    let endPoint = originalEnd;
    if (state.mode === 'move') {
      // Shift: one direction (SM1).
      const { point: to, only } = movePoint(state.pointerStart, point, event.shiftKey);
      const delta = { x: to.x - state.pointerStart.x, y: to.y - state.pointerStart.y };
      [startPoint, endPoint] = snapBeamMove(
        this,
        [originalStart, originalEnd].map((p) => ({ x: p.x + delta.x, y: p.y + delta.y })),
        { ...beamOptions, originalPoints: [originalStart, originalEnd], only }
      );
    } else if (state.mode === 'resize-start') {
      startPoint = snapBeamEnd(this, point, { ...beamOptions, from: originalEnd });
    } else if (state.mode === 'resize-end') {
      endPoint = snapBeamEnd(this, point, { ...beamOptions, from: originalStart });
    } else {
      return;
    }

    const preview = beamPreview(this, roomId, startPoint, endPoint);
    if (preview) {
      beam.preview = preview;
      if (!state.moved) {
        const diff =
          Math.abs(preview.startU - beam.startU) +
          Math.abs(preview.startV - beam.startV) +
          Math.abs(preview.endU - beam.endU) +
          Math.abs(preview.endV - beam.endV);
        if (diff > 0.0005) {
          state.moved = true;
        }
      }
    }
    this.render();
  },

  /** The beam moved to where its drag left it. */
  async releaseBeam() {
    const state = this.beamDragState;
    const beam = this.beams.find((b) => b.id === state.beamId);
    if (beam) {
      const preview = beam.preview;
      if (preview && state.moved) {
        await this.controller?.updateBeam?.(beam.id, {
          startU: preview.startU,
          startV: preview.startV,
          endU: preview.endU,
          endV: preview.endV,
        });
      }
      if (beam.preview) {
        delete beam.preview;
      }
    }
    this.beamDragState = null;
    this.updateCursor();
    this.render();
  },

  /** The beam tool's press: the first end. */
  startBeamDraft(point, caps) {
    if (!caps.canDrawBeam) return;
    const room = this.findRoomAtPoint(point);
    if (!room) {
      return;
    }
    const roomRect = this.getRoomRect(room.id);
    if (!roomRect) {
      return;
    }
    // Its first end pulled too (3a, `beam-placement.js`).
    const startPoint = snapBeamEnd(this, point, { roomId: room.id, width: DEFAULT_BEAM_WIDTH_M });
    this.beamDraft = {
      roomId: room.id,
      start: startPoint,
      current: startPoint,
      preview: beamPreview(this, room.id, startPoint, startPoint),
    };
    this.render();
  },

  updateBeamDraft(point) {
    if (!this.beamDraft) return;
    const { roomId, start } = this.beamDraft;
    if (!this.getRoomRect(roomId)) return;
    const current = snapBeamEnd(this, point, { roomId, from: start, width: DEFAULT_BEAM_WIDTH_M });
    this.beamDraft.current = current;
    this.beamDraft.preview = beamPreview(this, roomId, start, current);
  },

  /** The beam tool's release: the beam drawn, or its length typed after a click. */
  async finishBeamDraft(point) {
    const draft = this.beamDraft;
    // A click, not a drag: the first end placed, its length typed (4g-2, TD2).
    if (releasedAsClick(this, point))
      return void startLineDraw(this, {
        kind: 'beam',
        roomId: draft.roomId,
        start: draft.start,
        pointer: draft.current,
        width: DEFAULT_BEAM_WIDTH_M,
        height: DEFAULT_BEAM_HEIGHT_M,
      });
    if (draft.preview) {
      const preview = draft.preview;
      const startPoint = preview.startPoint;
      const endPoint = preview.endPoint;
      const length = startPoint && endPoint ? distance(startPoint, endPoint) : 0;
      if (length > 5) {
        const created = await this.controller?.createBeam?.(draft.roomId, {
          startU: preview.startU,
          startV: preview.startV,
          endU: preview.endU,
          endV: preview.endV,
          width: DEFAULT_BEAM_WIDTH_M,
          height: DEFAULT_BEAM_HEIGHT_M,
        });
        if (created) {
          this.selectedBeamId = created.id;
          this.selectedColumnId = null;
          this.selectedDoorId = null;
          this.selectedWindowId = null;
          this.selectedWallId = null;
        }
      }
    }
    this.beamDraft = null;
    this.render();
    this.updateCursor();
  },
};

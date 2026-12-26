/**
 * The release: what was drawn is made, what was dragged is given to core; and a drag given up.
 */
import { releaseLockedPress } from '../canvas-selection.js';
import { cancelColumnCorner, endColumnCorner } from '../column-corners.js';
import { releasedAsClick, startLineDraw, startRoomDraw } from '../draw-typing.js';
import { updateLengthTip } from '../length-tip.js';
import { placeSplit } from '../split-typing.js';
import {
  DRAW_TYPED_MODES,
  MODE_DRAW_BEAM,
  MODE_DRAW_ROOM,
  MODE_DRAW_WALL,
  MODE_SELECT,
} from './modes.js';
import { distance, roundPoints } from './shapes.js';
import { DEFAULT_BEAM_HEIGHT_M, DEFAULT_BEAM_WIDTH_M } from './sizes.js';

export const RELEASE_METHODS = {
  async handleMouseUp(event) {
    // Stop panning (always allowed)
    if (this.isPanning) {
      this.isPanning = false;
      this.panStartPoint = null;
      this.panStartOffset = null;
      this.updateCursor();
      return;
    }

    // A locked canvas: a click picks what it pressed.
    if (this.readOnly) return releaseLockedPress(this, this.getCanvasPoint(event));

    const point = this.getCanvasPoint(event);
    if (['split', 'rejoin'].includes(this.mode)) {
      const target = this.cutDraft;
      const allowed = this.cutGesture && this.cutAllowed();
      this.cutGesture = false;
      // Split places its mark, a distance typed then (4e, T8); Rejoin rejoins at once.
      if (this.mode === 'split') {
        if (allowed) placeSplit(this, target);
        return;
      }
      if (allowed && target) await this.controller.rejoinCut(target.id);
      this.cutDraft = this.cutTarget = null;
      this.render();
      return;
    }

    // Drawn by typing (4g): its second click drew it on the press.
    if (this.drawEdit && DRAW_TYPED_MODES.includes(this.mode)) return;
    if (this.mode === MODE_DRAW_ROOM && this.roomDraft) {
      // A click, not a drag: the first corner placed, its width and depth typed (4g-1, TD2).
      if (releasedAsClick(this, point))
        return void startRoomDraw(this, this.roomDraft.start, this.snapDraftCorner(point));
      const rect = this.normalizeRectangle(this.roomDraft.start, this.snapDraftCorner(point));
      this.roomDraft = null;

      if (rect.width >= 5 && rect.height >= 5) {
        const snapped = {
          x: rect.x,
          y: rect.y,
          width: Math.max(0.001, rect.width),
          height: Math.max(0.001, rect.height),
        };
        const created = await this.controller?.createRoom(snapped);
        if (created) this.selectedRoomId = created.id;
      }

      this.updateCursor();
      this.render();
      return;
    }

    if (this.mode === MODE_DRAW_WALL && this.wallDraft) {
      const room = this.rooms.find((r) => r.id === this.wallDraft.roomId);
      if (room) {
        const endPoint = this.snapFreeWallPoint(point, room, { from: this.wallDraft.start });
        // A click, not a drag: the first end placed, its length typed (4g-2, TD2).
        if (releasedAsClick(this, point)) {
          const { start } = this.wallDraft;
          return void startLineDraw(this, {
            kind: 'wall',
            roomId: room.id,
            start,
            pointer: endPoint,
          });
        }
        if (distance(this.wallDraft.start, endPoint) > 3) {
          const wallPoints = roundPoints([this.wallDraft.start, endPoint]);
          const created = await this.controller?.createWall(room.id, wallPoints);
          if (created) this.selectedWallId = created.id;
        }
      }
      this.wallDraft = null;
      this.updateCursor();
      this.render();
      return;
    }

    if (this.mode === MODE_DRAW_BEAM && this.beamDraft) {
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
      return;
    }

    if (this.mode === MODE_SELECT && this.dragState) {
      const state = this.dragState;
      const room = this.rooms.find((r) => r.id === state.roomId);
      if (room) {
        const commitRect = room.previewRect || room.rect;
        if (commitRect && state.moved) {
          await this.controller?.updateRoom(room.id, commitRect);
        }
      }
      this.dragState = null;
      this.rooms.forEach((r) => delete r.previewRect);
      this.updateCursor();
      this.render();
      return;
    }

    if (this.mode === MODE_SELECT && this.cornerDragState) {
      const state = this.cornerDragState;
      this.cornerDragState = null;
      if (state.moved && state.previewPoint)
        await this.controller.updateCorner(state.roomId, state.id, state.previewPoint);
      this.render();
      return;
    }

    if (this.mode === MODE_SELECT && this.wallDragState) {
      const state = this.wallDragState;
      this.wallDragState = null;
      try {
        if (state.previewPoints && state.moved)
          await this.controller?.updateWall(state.wallId, state.previewPoints);
      } finally {
        for (const wall of this.walls) delete wall.previewPoints;
        this.updateCursor();
        this.render();
      }
      return;
    }

    if (this.mode === MODE_SELECT && this.openingDragState) {
      const state = this.openingDragState;
      const updates = state.moved ? this.openingDragUpdates(state) : null;
      if (updates) {
        if (state.type === 'door') await this.controller?.updateDoor?.(state.openingId, updates);
        else await this.controller?.updateWindow?.(state.openingId, updates);
      }
      this.openingDragState = null;
      this.updateCursor();
      this.render();
      return;
    }

    if (this.mode === MODE_SELECT && this.columnCornerState) {
      await endColumnCorner(this);
      this.updateCursor();
      this.render();
      return;
    }

    if (this.mode === MODE_SELECT && this.columnDragState) {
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
      return;
    }

    if (this.mode === MODE_SELECT && this.beamDragState) {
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
      return;
    }
  },

  handleMouseLeave() {
    updateLengthTip(this, null);
    this.cutGesture = false;
    if (!this.splitEdit) this.cutDraft = null;
    // What is drawn by typing stays when the pointer leaves (onto its field, too; 4g).
    if (this.mode === MODE_DRAW_ROOM && !this.drawEdit) {
      this.roomDraft = null;
      if (this.draftStart) this.controller?.interaction?.reset?.();
      this.draftStart = null;
    }
    if (this.mode === MODE_DRAW_WALL && !this.drawEdit) {
      this.wallDraft = null;
    }
    if (this.mode === MODE_DRAW_BEAM && !this.drawEdit) {
      this.beamDraft = null;
    }
    if (this.mode === MODE_SELECT) {
      this.rooms.forEach((r) => delete r.previewRect);
      this.dragState = null;
      if (this.wallDragState) {
        const wall = this.walls.find((w) => w.id === this.wallDragState.wallId);
        if (wall) {
          delete wall.previewPoints;
        }
        this.wallDragState = null;
      }
      if (this.columnDragState) {
        const column = this.columns.find((c) => c.id === this.columnDragState.columnId);
        if (column && column.preview) {
          delete column.preview;
        }
        this.columnDragState = null;
      }
      cancelColumnCorner(this);
      if (this.beamDragState) {
        const beam = this.beams.find((b) => b.id === this.beamDragState.beamId);
        if (beam && beam.preview) {
          delete beam.preview;
        }
        this.beamDragState = null;
      }
      this.openingDragState = null;
      this.setHoverState(null);
    }
    this.updateCursor();
    this.render();
  },
};

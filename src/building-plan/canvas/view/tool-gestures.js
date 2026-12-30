/**
 * Who takes a press, a move and a release, by the tool and what is held: a room, a wall, a door or
 * window, a column or a beam (`room-gestures.js` and the others). In the select tool handles come
 * first, then elements, then walls, then the room.
 */
import { lockedCursor, lockedPress, releaseLockedPress } from '../canvas-selection.js';
import { cancelColumnCorner, dragColumnCorner, endColumnCorner } from '../column-corners.js';
import { drawPointer } from '../draw-targets.js';
import { finishDraw, pointDraw } from '../draw-typing.js';
import { updateLengthTip } from '../length-tip.js';
import { placeSplit } from '../split-typing.js';
import { openingWallAt, pickWall } from '../wall-pick.js';
import {
  DRAW_TYPED_MODES,
  FADED_HOVER,
  getCapabilities,
  MODE_DRAW_BEAM,
  MODE_DRAW_COLUMN,
  MODE_DRAW_DOOR,
  MODE_DRAW_ROOM,
  MODE_DRAW_WALL,
  MODE_DRAW_WINDOW,
  MODE_SELECT,
} from './modes.js';
import { selectedId, selectedRoom } from '../selected.js';

export const TOOL_GESTURES_METHODS = {
  async handleMouseDown(event) {
    // Panning with middle mouse button or space+left click (always allowed)
    if (event.button === 1 || (event.button === 0 && event.shiftKey)) {
      this.isPanning = true;
      this.panStartPoint = { x: event.x, y: event.y };
      this.panStartOffset = { ...this.panOffset };
      this.setCursor('grabbing');
      return;
    }

    // Block all other interactions in read-only mode
    // A locked canvas (a view-only entry, a read-only record): what a double-click opens, and
    // what a click picks when released (`canvas-selection.js`, 2026-11-26).
    if (this.readOnly) {
      const press = lockedPress(this, this.getCanvasPoint(event));
      this.pendingFocus = press.open;
      this.lockedTarget = press.target;
      return;
    }

    const caps = getCapabilities(this.controller);
    const point = this.getCanvasPoint(event);
    // A wall beam selected from a problem stays until the next press (D1c).
    if (selectedId(this, 'wallBeams')) this.selection = selectedRoom(this);
    if (this.mode === 'pin') {
      this.pendingFocus = null;
      this.pinTarget = this.cutAllowed()
        ? pickWall(this, point, this.controller.scope?.roomId)?.wall.id
        : null;
      return;
    }
    // Drawing by typing (4g): a second click draws what is shown.
    if (this.drawEdit && DRAW_TYPED_MODES.includes(this.mode))
      return void finishDraw(this, drawPointer(this, point));
    if (['split', 'rejoin'].includes(this.mode)) {
      this.pendingFocus = null;
      this.cutGesture = this.cutAllowed();
      if (this.cutGesture) this.updateCutPlacement(point, event);
      return;
    }

    if (this.mode === MODE_DRAW_COLUMN) return this.placeColumn(point, caps);

    if (this.mode === MODE_DRAW_BEAM) return this.startBeamDraft(point, caps);

    if (this.mode === MODE_DRAW_DOOR || this.mode === MODE_DRAW_WINDOW) {
      if (this.mode === MODE_DRAW_DOOR && !caps.canDrawDoor) return;
      if (this.mode === MODE_DRAW_WINDOW && !caps.canDrawWindow) return;
      const wallHit = openingWallAt(this, point);
      if (wallHit && wallHit.wall) {
        await this.placeOpening(this.mode === MODE_DRAW_DOOR ? 'door' : 'window', wallHit);
        this.updateCursor();
        this.render();
      }
      return;
    }

    if (this.mode === MODE_SELECT) {
      if (this.pressColumnCorner(point) || this.pressRoomCorner(point)) return;
      if (this.pressWallHandle(point, caps) || this.pressWallGrip(point)) return;
      // The selected beam's ends come before columns (3a): an end resting on a column's centre.
      const beamId = selectedId(this, 'beams');
      const selectedEnd = beamId && this.findBeamHandle(point, beamId);
      if (!selectedEnd && this.pressColumn(point, caps)) return;
      if (this.pressBeam(point, caps, selectedEnd) || this.pressOpening(point, caps)) return;
    }

    if (this.mode === MODE_DRAW_ROOM) return this.startRoomDraft(point, caps);

    if (this.mode === MODE_DRAW_WALL) return this.startWallDraft(point, caps);

    const wall = pickWall(this, point)?.wall || null;
    const room = this.findRoomAtPoint(point);

    if (this.mode === MODE_SELECT && wall) return this.pressWall(wall, point, caps);

    if (room) return this.pressRoom(room, point, caps);

    this.clearSelection();
  },

  handleMouseMove(event) {
    // Handle panning (always allowed)
    if (this.isPanning && this.panStartPoint && this.panStartOffset) {
      this.panOffset = {
        x: this.panStartOffset.x + (event.x - this.panStartPoint.x),
        y: this.panStartOffset.y + (event.y - this.panStartPoint.y),
      };
      this.render();
      return;
    }

    // Block edits while retaining the existing pan gesture in every tool.
    if (this.readOnly || this.mode === 'pin') {
      if (this.mode === MODE_SELECT) {
        const point = this.getCanvasPoint(event);
        // What a double-click there does, for the cursor (`canvas-selection.js`, C1).
        this.lockedHover = lockedCursor(this, point);
        this.setHoverState(this.isFadedAt(point) ? FADED_HOVER : null);
        this.updateCursor();
      }
      return;
    }

    const point = this.getCanvasPoint(event);
    if (['split', 'rejoin'].includes(this.mode)) {
      this.updateCutPlacement(point, event);
      return;
    }

    if (
      this.mode === MODE_SELECT &&
      !this.dragState &&
      !this.cornerDragState &&
      !this.wallDragState &&
      !this.openingDragState &&
      !this.roomDraft &&
      !this.wallDraft
    ) {
      this.setHoverState(this.hoverAt(point));
      // A read-only length's value says why in the plan's tooltip (4d-4).
      updateLengthTip(this, point);
    }

    // The room tool before its press: the corner a press would start at, pulled as the press
    // pulls it (into line with rooms and the floor below), with its guides (2026-11-22).
    // Drawn by typing (4g): it follows the pointer as far as its typed lengths let it.
    if (this.drawEdit && DRAW_TYPED_MODES.includes(this.mode)) {
      pointDraw(this, drawPointer(this, point));
      return;
    }
    if (this.mode === MODE_DRAW_ROOM && !this.roomDraft) {
      this.draftStart = this.hasFloors ? this.snapDraftCorner(point) : null;
      this.render();
      return;
    }

    if (this.mode === MODE_DRAW_ROOM && this.roomDraft) {
      this.roomDraft.current = this.snapDraftCorner(point);
      this.render();
      return;
    }

    if (this.mode === MODE_DRAW_WALL && this.wallDraft) {
      const room = this.rooms.find((r) => r.id === this.wallDraft.roomId);
      if (!room) return;
      this.wallDraft.end = this.snapFreeWallPoint(point, room, {
        from: this.wallDraft.start,
        level: event.shiftKey,
      });
      this.render();
      return;
    }

    if (this.mode === MODE_DRAW_BEAM && this.beamDraft) {
      this.updateBeamDraft(point, event);
      this.render();
      return;
    }

    if (this.mode === MODE_SELECT && this.dragState) return this.dragRoom(point, event);

    if (this.mode === MODE_SELECT && this.cornerDragState) return this.dragRoomCorner(point, event);

    if (this.mode === MODE_SELECT && this.wallDragState) return this.dragWall(point, event);

    if (this.mode === MODE_SELECT && this.openingDragState) return this.dragOpening(point);

    if (this.mode === MODE_SELECT && this.columnCornerState) {
      const keys = { bypass: Boolean(event.altKey), oneWay: Boolean(event.shiftKey) };
      if (dragColumnCorner(this, point, keys)) this.render();
      return;
    }

    if (this.mode === MODE_SELECT && this.columnDragState) return this.dragColumn(point, event);

    if (this.mode === MODE_SELECT && this.beamDragState) return this.dragBeam(point, event);
  },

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
    if (this.mode === MODE_DRAW_ROOM && this.roomDraft) return this.finishRoomDraft(point);

    if (this.mode === MODE_DRAW_WALL && this.wallDraft) return this.finishWallDraft(point, event);

    if (this.mode === MODE_DRAW_BEAM && this.beamDraft) return this.finishBeamDraft(point);

    if (this.mode === MODE_SELECT && this.dragState) return this.releaseRoom();

    if (this.mode === MODE_SELECT && this.cornerDragState) return this.releaseRoomCorner();

    if (this.mode === MODE_SELECT && this.wallDragState) return this.releaseWall();

    if (this.mode === MODE_SELECT && this.openingDragState) return this.releaseOpening();

    if (this.mode === MODE_SELECT && this.columnCornerState) {
      await endColumnCorner(this);
      this.updateCursor();
      this.render();
      return;
    }

    if (this.mode === MODE_SELECT && this.columnDragState) return this.releaseColumn();

    if (this.mode === MODE_SELECT && this.beamDragState) return this.releaseBeam();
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

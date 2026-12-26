/**
 * What a press does, by the tool: draws, starts a drag, or picks what is under it. In the select tool
 * handles come first, then elements, then walls, then the room.
 */
import { beamPreview, snapBeamEnd } from '../beam-placement.js';
import { lockedPress } from '../canvas-selection.js';
import { columnCornerAt, startColumnCorner } from '../column-corners.js';
import { columnRatios } from '../column-placement.js';
import { drawPointer } from '../draw-targets.js';
import { finishDraw } from '../draw-typing.js';
import { openingWallAt, pickWall } from '../wall-pick.js';
import {
  DRAW_TYPED_MODES,
  getCapabilities,
  MODE_DRAW_BEAM,
  MODE_DRAW_COLUMN,
  MODE_DRAW_DOOR,
  MODE_DRAW_ROOM,
  MODE_DRAW_WALL,
  MODE_DRAW_WINDOW,
  MODE_SELECT,
} from './modes.js';
import { clonePoints } from './shapes.js';
import {
  DEFAULT_BEAM_WIDTH_M,
  DEFAULT_COLUMN_HEIGHT_M,
  DEFAULT_COLUMN_VERTICAL_HEIGHT_M,
  DEFAULT_COLUMN_WIDTH_M,
} from './sizes.js';

export const PRESS_METHODS = {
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
    this.selectedWallBeamId = null;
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

    if (this.mode === MODE_DRAW_COLUMN) {
      if (!caps.canDrawColumn) return;
      const room = this.findRoomAtPoint(point);
      if (!room) {
        return;
      }
      const roomRect = this.getRoomRect(room.id);
      if (!roomRect) {
        return;
      }
      const placed = this.snapColumnPoint(point, {
        roomId: room.id,
        width: DEFAULT_COLUMN_WIDTH_M,
        height: DEFAULT_COLUMN_HEIGHT_M,
      });
      if (!placed) return;
      const ratios = columnRatios(placed.point, roomRect);
      const created = await this.controller?.createColumn?.(room.id, {
        centerU: ratios.u,
        centerV: ratios.v,
        width: DEFAULT_COLUMN_WIDTH_M,
        height: DEFAULT_COLUMN_HEIGHT_M,
        vertical: DEFAULT_COLUMN_VERTICAL_HEIGHT_M,
      });
      if (created) {
        this.selectedColumnId = created.id;
        this.selectedBeamId = null;
        this.selectedWallId = null;
        this.selectedDoorId = null;
        this.selectedWindowId = null;
      }
      this.render();
      return;
    }

    if (this.mode === MODE_DRAW_BEAM) {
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
      return;
    }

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
      // A selected column's corner (4f): resized, the corner across kept.
      const columnCorner = columnCornerAt(this, point);
      if (columnCorner) {
        startColumnCorner(this, columnCorner, point);
        this.pendingFocus = () => this.controller?.focusColumn?.(columnCorner.columnId);
        this.render();
        return;
      }
      const corner = this.cornerAt(point);
      if (corner) {
        this.cornerDragState = { ...corner, pointerStart: point, moved: false };
        this.selectedRoomId = corner.roomId;
        this.selectedWallId = null;
        this.pendingFocus = () => this.controller.focusRoom(corner.roomId);
        this.render();
        return;
      }
      const wallHandleHit = this.findWallHandle(point);
      if (wallHandleHit && wallHandleHit.wall) {
        this.pendingFocus = () => this.controller?.focusWall(wallHandleHit.wall.id);
        if (!caps.canResize || !caps.canMoveStructural) return;
        const { wall, index } = wallHandleHit;
        const basePoints =
          wall.previewPoints && wall.previewPoints.length > 0
            ? clonePoints(wall.previewPoints)
            : clonePoints(wall.points);
        this.selectedRoomId = wall.roomId;
        this.selectedWallId = wall.id;
        this.selectedDoorId = null;
        this.selectedWindowId = null;
        this.wallDragState = {
          type: 'resize',
          wallId: wall.id,
          physicalWallId: wall.physicalWallId,
          handleIndex: index,
          originalPoints: basePoints,
          pointerStart: point,
          moved: false,
        };
        this.setHoverState(null);
        this.updateCursor();
        this.render();
        return;
      }

      // The selected wall's grip sits over whatever is under it (an opening in the middle).
      const gripWall = this.findWallGrip(point);
      if (gripWall) {
        this.startWallMove(gripWall, point);
        return;
      }

      // The selected beam's ends come before columns (3a): an end resting on a column's centre.
      const selectedEnd = this.selectedBeamId && this.findBeamHandle(point, this.selectedBeamId);
      const columnHit = selectedEnd ? null : this.findColumnHit(point);
      if (columnHit) {
        this.pendingFocus = () => this.controller?.focusColumn?.(columnHit.column.id);
        if (!caps.canMoveStructural) return this.selectRoomOf(columnHit.column.roomId);
        const { column } = columnHit;
        this.selectedColumnId = column.id;
        this.selectedBeamId = null;
        this.selectedWallId = null;
        this.selectedDoorId = null;
        this.selectedWindowId = null;
        const center = column._renderCenter || { x: point.x, y: point.y };
        this.columnDragState = {
          columnId: column.id,
          pointerStart: point,
          offsetX: center.x - point.x,
          offsetY: center.y - point.y,
          lastCenter: { x: center.x, y: center.y },
          moved: false,
        };
        this.setHoverState(null);
        this.updateCursor();
        this.render();
        return;
      }

      const beamHandleHit = selectedEnd || this.findBeamHandle(point);
      if (beamHandleHit) {
        this.pendingFocus = () => this.controller?.focusBeam?.(beamHandleHit.beam.id);
        if (!caps.canResize || !caps.canMoveStructural)
          return this.selectRoomOf(beamHandleHit.beam.roomId);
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
        return;
      }

      const beamHit = this.findBeamHit(point);
      if (beamHit) {
        this.pendingFocus = () => this.controller?.focusBeam?.(beamHit.beam.id);
        if (!caps.canMoveStructural) return this.selectRoomOf(beamHit.beam.roomId);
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
        return;
      }

      // The capsule moves the opening where openings move (a Floor canvas too); an end that
      // can't resize it falls through to its body, which moves it.
      const openingHandleHit = this.findOpeningHandle(point);
      const handle = openingHandleHit?.handle;
      if (openingHandleHit && (handle === 'center' ? caps.canMove : caps.canResize)) {
        this.grabOpening(openingHandleHit, handle === 'center' ? 'move' : handle, point);
        return;
      }

      // Anywhere else on an opening selects it and moves it, as its centre handle does (before,
      // only the centre selected an opening that wasn't selected yet).
      const openingHit = this.findOpeningNearPoint(point);
      if (openingHit) {
        // The plan page can't move it; a double-click there still opens its room (2026-11-22).
        const focus = openingHit.type === 'door' ? 'focusDoor' : 'focusWindow';
        this.pendingFocus = () => this.controller?.[focus]?.(openingHit.openingId);
        if (!caps.canMove) return this.selectRoomOf(openingHit.geometry?.wall?.roomId);
        this.grabOpening(openingHit, 'move', point);
        return;
      }
    }

    if (this.mode === MODE_DRAW_ROOM) {
      if (!caps.canDrawRoom) return;
      if (!this.hasFloors) {
        return;
      }
      const corner = this.snapDraftCorner(point);
      this.draftStart = null;
      this.roomDraft = { start: corner, current: corner };
      this.render();
      return;
    }

    if (this.mode === MODE_DRAW_WALL) {
      if (!caps.canDrawWall) return;
      if (!this.selectedRoomId) {
        const hitRoom = this.findRoomAtPoint(point);
        if (hitRoom) {
          this.selectedRoomId = hitRoom.id;
        } else {
          return;
        }
      }
      const room = this.findRoomAtPoint(point);
      if (!room || room.id !== this.selectedRoomId) {
        this.wallDraft = null;
        return;
      }

      const snapStart = this.snapFreeWallPoint(point, room);
      this.wallDraft = { roomId: room.id, start: snapStart, end: snapStart };
      this.render();
      return;
    }

    const wall = pickWall(this, point)?.wall || null;
    const room = this.findRoomAtPoint(point);

    if (this.mode === MODE_SELECT && wall) {
      if (!caps.canMoveStructural) {
        this.pendingFocus = () => this.controller?.focusWall?.(wall.id);
        this.selectRoomOf(wall.roomId);
        return;
      }
      this.startWallMove(wall, point);
      return;
    }

    if (room) {
      // Openings follow `canMove`; the whole room moves only where `canMoveRoom` (a floor canvas).
      if (!caps.canMoveRoom) {
        this.pendingFocus = () => this.controller?.focusRoom(room.id);
        this.selectRoomOf(room.id);
        // In the room's own entry, a click on its floor puts the insertion mark there (3b), so
        // an element selected before (a wall a door would go in) is no longer.
        if (this.controller?.scope?.roomId === room.id) {
          this.selectedWallId = this.selectedDoorId = this.selectedWindowId = null;
          this.selectedColumnId = this.selectedBeamId = null;
          this.render();
        }
        return;
      }
      this.selectedRoomId = room.id;
      this.selectedWallId = null;
      this.selectedDoorId = null;
      this.selectedWindowId = null;
      this.dragState = {
        type: 'move',
        roomId: room.id,
        pointerStart: point,
        moved: false,
        offsetX: point.x - room.rect.x,
        offsetY: point.y - room.rect.y,
      };
      this.setHoverState(null);
      this.pendingFocus = () => this.controller?.focusRoom(room.id);
      this.updateCursor();
      this.render();
      return;
    }

    this.clearSelection();
  },
};

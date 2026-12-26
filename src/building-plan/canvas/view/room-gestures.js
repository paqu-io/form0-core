/**
 * A room, or one of its corners, pressed, dragged and released, and a room drawn with its tool.
 */
import { releasedAsClick, startRoomDraw } from '../draw-typing.js';
import { movePoint } from '../move-one-way.js';
import { OPENING_STEP_M } from '../opening-snap.js';
import { roundPoints, roundRectValues } from './shapes.js';

export const ROOM_GESTURES_METHODS = {
  /** A press on a corner of the room: its drag starts. True when it took the press. */
  pressRoomCorner(point) {
    const corner = this.cornerAt(point);
    if (corner) {
      this.cornerDragState = { ...corner, pointerStart: point, moved: false };
      this.selectedRoomId = corner.roomId;
      this.selectedWallId = null;
      this.pendingFocus = () => this.controller.focusRoom(corner.roomId);
      this.render();
      return true;
    }
    return false;
  },

  /** A press inside a room: it is selected and, where rooms move, its drag starts. */
  pressRoom(room, point, caps) {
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
  },

  /** The room's step: where it goes for the pointer, in line with what core pulls it to. */
  dragRoom(point, event) {
    const state = this.dragState;
    const room = this.rooms.find((r) => r.id === state.roomId);
    if (!room) return;

    if (state.type === 'move') {
      state.moved =
        state.moved ||
        Math.hypot(point.x - state.pointerStart.x, point.y - state.pointerStart.y) > 3;
      const width = room.rect.width;
      const height = room.rect.height;
      // Shift: one direction (SM1).
      const { point: to, only } = movePoint(state.pointerStart, point, event.shiftKey);
      const snappedOrigin = this.snapRoomOrigin(
        room,
        { x: to.x - state.offsetX, y: to.y - state.offsetY },
        only
      );
      const newRect = roundRectValues({
        x: snappedOrigin.x,
        y: snappedOrigin.y,
        width,
        height,
      });

      this.previewRoomMovement(room.id, newRect);
    }

    this.render();
  },

  /** The corner's step. */
  dragRoomCorner(point, event) {
    const state = this.cornerDragState;
    const delta = { x: point.x - state.pointerStart.x, y: point.y - state.pointerStart.y };
    state.moved ||= Math.hypot(delta.x, delta.y) * this.zoomLevel > 3;
    if (state.moved)
      state.previewPoint = this.controller.interaction.snapCorner(
        {
          x: state.point.x + delta.x,
          y: state.point.y + delta.y,
        },
        {
          originalPoint: state.point,
          roomId: state.roomId,
          vertexId: state.id,
          zoom: this.zoomLevel,
          bypass: Boolean(event.altKey),
        }
      );
  },

  /** The room moved to where its drag left it. */
  async releaseRoom() {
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
  },

  /** The corner moved to where its drag left it. */
  async releaseRoomCorner() {
    const state = this.cornerDragState;
    this.cornerDragState = null;
    if (state.moved && state.previewPoint)
      await this.controller.updateCorner(state.roomId, state.id, state.previewPoint);
    this.render();
  },

  /** The room tool's press: the first corner. */
  startRoomDraft(point, caps) {
    if (!caps.canDrawRoom) return;
    if (!this.hasFloors) {
      return;
    }
    const corner = this.snapDraftCorner(point);
    this.draftStart = null;
    this.roomDraft = { start: corner, current: corner };
    this.render();
  },

  /** The room tool's release: the room drawn, or its lengths typed after a click. */
  async finishRoomDraft(point) {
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
};

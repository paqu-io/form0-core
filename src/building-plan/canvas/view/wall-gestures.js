/**
 * A wall, its end or its grip pressed, dragged and released, and a free wall drawn with its tool.
 */
import { releasedAsClick, startLineDraw } from '../draw-typing.js';
import { movePoint } from '../move-one-way.js';
import { clonePoints, distance, roundPoints, roundPointValues } from './shapes.js';
import { selectedRoom, selectedRoomId } from '../selected.js';

export const WALL_GESTURES_METHODS = {
  /** A press on a selected wall's end: its drag starts. True when it took the press. */
  pressWallHandle(point, caps) {
    const wallHandleHit = this.findWallHandle(point);
    if (wallHandleHit && wallHandleHit.wall) {
      this.pendingFocus = () => this.controller?.focusWall(wallHandleHit.wall.id);
      if (!caps.canResize || !caps.canMoveStructural) return true;
      const { wall, index } = wallHandleHit;
      const basePoints =
        wall.previewPoints && wall.previewPoints.length > 0
          ? clonePoints(wall.previewPoints)
          : clonePoints(wall.points);
      this.selection = { collection: 'walls', id: wall.id };
      this.wallDragState = {
        type: 'resize',
        wallId: wall.id,
        physicalWallId: wall.physicalWallId,
        handleIndex: index,
        originalPoints: basePoints,
        pointerStart: point,
        // A free wall's end goes anywhere, Shift keeping it level (`move-one-way.js`).
        freeEnd: !wall.isBoundary && !wall.isCutPortion,
        moved: false,
      };
      this.setHoverState(null);
      this.updateCursor();
      this.render();
      return true;
    }
    return false;
  },

  /** A press on the selected wall's grip: the wall's move starts. True when it took the press. */
  pressWallGrip(point) {
    // The selected wall's grip sits over whatever is under it (an opening in the middle).
    const gripWall = this.findWallGrip(point);
    if (gripWall) {
      this.startWallMove(gripWall, point);
      return true;
    }
    return false;
  },

  /** A press on a wall: selected and, where walls move, its move starts. */
  pressWall(wall, point, caps) {
    if (!caps.canMoveStructural) {
      this.pendingFocus = () => this.controller?.focusWall?.(wall.id);
      this.selectRoomOf(wall.roomId);
      return;
    }
    this.startWallMove(wall, point);
  },

  startWallMove(wall, point) {
    const basePoints =
      wall.previewPoints && wall.previewPoints.length > 0
        ? clonePoints(wall.previewPoints)
        : clonePoints(wall.points);
    this.selection = { collection: 'walls', id: wall.id };
    this.wallDragState = {
      type: 'move',
      wallId: wall.id,
      physicalWallId: wall.physicalWallId,
      // Its room and kind, for the lengths it changes (a preview may replace the row's id).
      roomId: wall.roomId,
      freeWall: Boolean(wall.sidePoints),
      pointerStart: point,
      originalPoints: basePoints,
      moved: false,
    };
    this.setHoverState(null);
    this.pendingFocus = () => this.controller?.focusWall(wall.id);
    this.updateCursor();
    this.render();
  },

  /** The wall's step, moved whole or by an end. */
  dragWall(point, event) {
    const state = this.wallDragState;
    const previewWall = this.walls.find((w) => w.id === state.wallId);
    // Candidate topology can replace this facing row during the gesture.
    // Read stable metadata from the accepted scene; write previews only to the view.
    const wall = this.controller?.walls?.get?.(state.wallId) || previewWall;
    if (!wall) return;
    const room = this.rooms.find((r) => r.id === wall.roomId);
    if (!room || !room.rect) return;

    if (state.type === 'move') {
      // Shift keeps a free wall to one direction (SM1); a room wall moves one way already.
      const freeMove = !wall.isBoundary && !wall.isCutPortion;
      const { point: to, only } = movePoint(state.pointerStart, point, freeMove && event.shiftKey);
      const deltaX = to.x - state.pointerStart.x;
      const deltaY = to.y - state.pointerStart.y;

      if (!state.moved && Math.abs(deltaX) + Math.abs(deltaY) > 1) {
        state.moved = true;
      }

      const newPoints = state.originalPoints.map((pt) => {
        const translated = {
          x: pt.x + deltaX,
          y: pt.y + deltaY,
        };
        return translated;
      });

      const freeWall = !wall.isBoundary && !wall.isCutPortion;
      const snappedPoints = freeWall
        ? this.controller.interaction.snapFreeWallTranslation(newPoints, {
            roomId: room.id,
            wallId: wall.id,
            zoom: this.zoomLevel,
            originalPoints: state.originalPoints,
            bypass: Boolean(this.lastPointerEvent?.altKey),
            only,
          })
        : this.controller.interaction.snapWallTranslation(newPoints, {
            perpendicular: wall.isCutPortion && !wall.isBoundary,
            roomId: room.id,
            physicalWallId: state.physicalWallId,
            editingGroupId: wall.isCutPortion ? wall.editingGroupId : null,
            faceId: wall.id,
            zoom: this.zoomLevel,
            originalPoints: state.originalPoints,
            bypass: Boolean(this.lastPointerEvent?.altKey),
            heading: state.heading,
          });
      const roundedPoints = roundPoints(snappedPoints);
      if (previewWall) previewWall.previewPoints = roundedPoints;
      state.previewPoints = roundedPoints;
    } else if (state.type === 'resize') {
      // A click within a handle's tolerance is still a click, even off its exact centre.
      if (!state.moved && distance(point, state.pointerStart) <= 1) return;
      state.moved = true;
      const snappedPoint = wall.isBoundary
        ? {
            x: Math.round(point.x / (this.gridSize / 10)) * (this.gridSize / 10),
            y: Math.round(point.y / (this.gridSize / 10)) * (this.gridSize / 10),
          }
        : this.snapFreeWallPoint(point, room, {
            from: state.originalPoints[
              state.handleIndex === 0 ? state.originalPoints.length - 1 : 0
            ],
            wallId: wall.id,
            level: event.shiftKey,
          });
      let newPoints = state.originalPoints.map((pt, idx) =>
        idx === state.handleIndex ? { ...snappedPoint } : { ...pt }
      );
      if (wall.isBoundary || wall.isCutPortion) {
        const a = state.originalPoints[0],
          b = state.originalPoints.at(-1);
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
        const base = state.originalPoints[state.handleIndex];
        const amount = (point.x - base.x) * normal.x + (point.y - base.y) * normal.y;
        newPoints = this.controller.interaction.snapTranslation(
          state.originalPoints.map((pt) => ({
            x: pt.x + normal.x * amount,
            y: pt.y + normal.y * amount,
          })),
          {
            roomId: room.id,
            physicalWallId: state.physicalWallId,
            editingGroupId: wall.isCutPortion ? wall.editingGroupId : null,
            faceId: wall.id,
            zoom: this.zoomLevel,
            originalPoints: state.originalPoints,
            bypass: Boolean(this.lastPointerEvent?.altKey),
          }
        );
      }

      const roundedPoints = roundPoints(newPoints);
      if (previewWall) previewWall.previewPoints = roundedPoints;
      state.previewPoints = roundedPoints;
    }

    this.render();
  },

  /** The wall moved to where its drag left it. */
  async releaseWall() {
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
  },

  /** The wall tool's press: the first end. */
  startWallDraft(point, caps) {
    if (!caps.canDrawWall) return;
    const room = this.findRoomAtPoint(point);
    if (!selectedRoom(this)) {
      if (!room) return;
      this.selection = { collection: 'rooms', id: room.id };
    }
    if (!room || room.id !== selectedRoomId(this)) {
      this.wallDraft = null;
      return;
    }

    const snapStart = this.snapFreeWallPoint(point, room);
    this.wallDraft = { roomId: room.id, start: snapStart, end: snapStart };
    this.render();
  },

  /** The wall tool's release: the wall drawn, or its length typed after a click. */
  async finishWallDraft(point, event = {}) {
    const room = this.rooms.find((r) => r.id === this.wallDraft.roomId);
    if (room) {
      const endPoint = this.snapFreeWallPoint(point, room, {
        from: this.wallDraft.start,
        level: event.shiftKey,
      });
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
        if (created) this.selectDrawn('walls', created.id);
      }
    }
    this.wallDraft = null;
    this.updateCursor();
    this.render();
  },

  /**
   * An end of a free wall being drawn or dragged, through core's free wall snapping: horizontal or
   * vertical with `from` (always, with Shift: `level`), pulls, lining up, the 1 cm step, and never
   * outside the room.
   */
  snapFreeWallPoint(point, room, { from = null, wallId = null, level = false } = {}) {
    const { interaction } = this.controller;
    return roundPointValues(
      interaction.snapFreeWallEnd(point, {
        roomId: room.id,
        wallId,
        from,
        zoom: this.zoomLevel,
        bypass: Boolean(this.lastPointerEvent?.altKey),
        level: Boolean(level),
      })
    );
  },
};

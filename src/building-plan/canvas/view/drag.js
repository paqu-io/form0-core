/**
 * A drag's step: where what is held goes for the pointer, pulled by core's snapping, kept as a preview
 * until the release.
 */
import { beamPreview, snapBeamEnd, snapBeamMove } from '../beam-placement.js';
import { lockedCursor } from '../canvas-selection.js';
import { dragColumnCorner } from '../column-corners.js';
import { columnRatios } from '../column-placement.js';
import { drawPointer } from '../draw-targets.js';
import { pointDraw } from '../draw-typing.js';
import { updateLengthTip } from '../length-tip.js';
import { movePoint } from '../move-one-way.js';
import { columnStretch, keepInStretch } from '../opening-clear.js';
import { snapOpeningRatios } from '../opening-snap.js';
import {
  DRAW_TYPED_MODES,
  FADED_HOVER,
  MODE_DRAW_BEAM,
  MODE_DRAW_ROOM,
  MODE_DRAW_WALL,
  MODE_SELECT,
} from './modes.js';
import {
  clamp,
  distance,
  getSegmentPoints,
  projectScalarToSegment,
  roundPoints,
  roundRectValues,
} from './shapes.js';
import {
  DEFAULT_BEAM_WIDTH_M,
  DEFAULT_COLUMN_HEIGHT_M,
  DEFAULT_COLUMN_WIDTH_M,
  MIN_OPENING_RATIO,
} from './sizes.js';

export const DRAG_METHODS = {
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
      this.wallDraft.end = this.snapFreeWallPoint(point, room, { from: this.wallDraft.start });
      this.render();
      return;
    }

    if (this.mode === MODE_DRAW_BEAM && this.beamDraft) {
      this.updateBeamDraft(point);
      this.render();
      return;
    }

    if (this.mode === MODE_SELECT && this.dragState) {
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
      return;
    }

    if (this.mode === MODE_SELECT && this.cornerDragState) {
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
      return;
    }

    if (this.mode === MODE_SELECT && this.wallDragState) {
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
        const { point: to, only } = movePoint(
          state.pointerStart,
          point,
          freeMove && event.shiftKey
        );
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
      return;
    }

    if (this.mode === MODE_SELECT && this.openingDragState) {
      const state = this.openingDragState;
      const opening = this.getOpeningById(state.type, state.openingId);
      if (!opening) return;
      const wall = this.walls.find((w) => w.id === opening.wallId);
      if (!wall) return;

      const renderedPoints = this.getRenderedWallPoints(wall);
      if (!Array.isArray(renderedPoints) || renderedPoints.length < 2) return;

      if (state.handle === 'move') {
        // A click doesn't move the opening; a drag keeps the point where it was grabbed under
        // the pointer (it can be grabbed anywhere on its band, not only at its centre).
        if (!state.moved && distance(point, state.pointerStart) < this.px(3)) return;
        let segmentIndex = state.originalSegmentIndex;
        let centerRatio;
        const wallHit = this.findWallNearPoint(point);
        if (wallHit && wallHit.wall && wallHit.wall.id === wall.id) {
          segmentIndex = wallHit.segmentIndex;
          centerRatio = clamp(wallHit.ratio, 0, 1);
        } else {
          const segment = getSegmentPoints(renderedPoints, segmentIndex);
          if (!segment) return;
          centerRatio = clamp(projectScalarToSegment(point, segment.start, segment.end), 0, 1);
        }
        if (state.grabOffset === undefined) {
          const segment = getSegmentPoints(renderedPoints, state.originalSegmentIndex);
          state.grabOffset =
            segment && state.grabCenter
              ? projectScalarToSegment(state.pointerStart, segment.start, segment.end) -
                projectScalarToSegment(state.grabCenter, segment.start, segment.end)
              : 0;
        }
        centerRatio -= state.grabOffset;
        // Between the columns against the wall (3b), when the opening fits there.
        const between =
          segmentIndex === state.originalSegmentIndex
            ? columnStretch(this, wall, segmentIndex, state.originalStart, state.originalEnd)
            : null;
        const stretch = between && between[1] - between[0] >= state.spanRatio ? between : [0, 1];
        const minCenter = stretch[0] + state.spanRatio / 2;
        const maxCenter = stretch[1] - state.spanRatio / 2;
        const clampedCenter = clamp(centerRatio, minCenter, maxCenter);
        const startRatio = clamp(clampedCenter - state.spanRatio / 2, 0, 1 - state.spanRatio);
        const endRatio = clamp(startRatio + state.spanRatio, 0, 1);
        // Whole centimetres from the wall start, the width kept.
        const snapped = keepInStretch(
          snapOpeningRatios(wall.bindings?.[segmentIndex], startRatio, endRatio, {
            keepWidth: true,
            step: this.lengthStep,
          }),
          between && stretch,
          wall.bindings?.[segmentIndex],
          true,
          this.lengthStep
        );
        state.preview = {
          startRatio: snapped.startRatio,
          endRatio: snapped.endRatio,
          segmentIndex,
        };
        state.moved = true;
      } else {
        // As a whole opening: a click doesn't resize it, and the edge moves as far as the pointer
        // from where it was grabbed, not to the pointer (2026-12-14: a click by a door's edge
        // made it 8 cm narrower).
        if (!state.moved && distance(point, state.pointerStart) < this.px(3)) return;
        const segment = getSegmentPoints(renderedPoints, state.originalSegmentIndex);
        if (!segment) return;
        const along = (at) => projectScalarToSegment(at, segment.start, segment.end);
        const grabbed = state.handle === 'start' ? state.originalStart : state.originalEnd;
        const ratio = clamp(grabbed + along(point) - along(state.pointerStart), 0, 1);
        let startRatio = state.originalStart;
        let endRatio = state.originalEnd;
        // Not past the columns against the wall (3b).
        const stretch = columnStretch(
          this,
          wall,
          state.originalSegmentIndex,
          state.originalStart,
          state.originalEnd
        ) || [0, 1];
        if (state.handle === 'start') {
          const maxStart = Math.max(0, endRatio - MIN_OPENING_RATIO);
          startRatio = clamp(ratio, Math.min(stretch[0], maxStart), maxStart);
          if (endRatio - startRatio < MIN_OPENING_RATIO) {
            startRatio = Math.max(0, endRatio - MIN_OPENING_RATIO);
          }
        } else {
          endRatio = clamp(
            ratio,
            Math.max(startRatio + MIN_OPENING_RATIO, 0),
            Math.max(stretch[1], startRatio + MIN_OPENING_RATIO)
          );
          if (endRatio - startRatio < MIN_OPENING_RATIO) {
            endRatio = Math.min(1, startRatio + MIN_OPENING_RATIO);
          }
        }
        const spanRatio = clamp(endRatio - startRatio, MIN_OPENING_RATIO, 1);
        // Both ends on whole centimetres.
        const snapped = keepInStretch(
          snapOpeningRatios(wall.bindings?.[state.originalSegmentIndex], startRatio, endRatio, {
            step: this.lengthStep,
          }),
          stretch,
          wall.bindings?.[state.originalSegmentIndex],
          false,
          this.lengthStep
        );
        state.preview = {
          startRatio: snapped.startRatio,
          endRatio: snapped.endRatio,
          segmentIndex: state.originalSegmentIndex,
        };
        state.spanRatio = spanRatio;
        state.moved =
          state.moved ||
          Math.abs(startRatio - state.originalStart) > 0.0005 ||
          Math.abs(endRatio - state.originalEnd) > 0.0005;
      }

      this.render();
      return;
    }

    if (this.mode === MODE_SELECT && this.columnCornerState) {
      const keys = { bypass: Boolean(event.altKey), oneWay: Boolean(event.shiftKey) };
      if (dragColumnCorner(this, point, keys)) this.render();
      return;
    }

    if (this.mode === MODE_SELECT && this.columnDragState) {
      const state = this.columnDragState;
      const column = this.columns.find((c) => c.id === state.columnId);
      if (!column) return;
      const roomRect = this.getRoomRect(column.roomId);
      if (!roomRect) return;

      // A click that wobbles a little is still a click: it doesn't move the column.
      if (!state.moved && distance(point, state.pointerStart) <= this.px(3)) return;
      // Shift: one direction (SM1).
      const { point: to, only } = movePoint(state.pointerStart, point, event.shiftKey);
      const snapped = this.snapColumnPoint(
        { x: to.x + state.offsetX, y: to.y + state.offsetY },
        {
          roomId: column.roomId,
          columnId: column.id,
          width: column.width || DEFAULT_COLUMN_WIDTH_M,
          height: column.height || DEFAULT_COLUMN_HEIGHT_M,
          from: state.lastCenter,
          only,
        }
      );
      if (!snapped) return;
      state.lastCenter = snapped.point;
      const ratios = columnRatios(snapped.point, roomRect);
      column.preview = {
        centerU: ratios.u,
        centerV: ratios.v,
      };
      state.moved = true;
      this.render();
      return;
    }

    if (this.mode === MODE_SELECT && this.beamDragState) {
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
      return;
    }
  },
};

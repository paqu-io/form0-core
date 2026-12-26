/**
 * Walls found under a point: the nearest one, its ends' handles, and the grip that moves it.
 */
import { drawGrip, WALL_GRIP_RADIUS } from '../draw/handles.js';
import { handleWalls, litWallPoints } from '../wall-pick.js';
import { getCapabilities, MODE_SELECT } from './modes.js';
import {
  clamp,
  clonePoints,
  distance,
  pointInRect,
  pointInRoom,
  pointToSegmentDistance,
  projectScalarToSegment,
  roundPointValues,
} from './shapes.js';

// Handle sizes and hit distances are screen pixels: `px()` turns them into canvas units, so they
// keep their size at any zoom.
const WALL_HIT_TOLERANCE = 6;
const WALL_HANDLE_HIT_RADIUS = 8;

export const WALL_PICKING_METHODS = {
  getRenderedWallPoints(wall) {
    if (!wall) return [];

    if (Array.isArray(wall.previewPoints) && wall.previewPoints.length > 0) {
      return clonePoints(wall.previewPoints);
    }

    const basePoints = Array.isArray(wall.points) ? wall.points : [];
    const room = this.rooms.find((r) => r.id === wall.roomId);
    if (!room || !room.previewRect || !room.rect) {
      return basePoints;
    }

    const deltaX = room.previewRect.x - room.rect.x;
    const deltaY = room.previewRect.y - room.rect.y;
    return basePoints.map((point) => ({ x: point.x + deltaX, y: point.y + deltaY }));
  },

  /**
   * The nearest wall to `point`, along its row; `lineOf` gives another line for each wall (a press
   * picks along the line it lights up over, `wall-pick.js`).
   */
  findWallNearPoint(point, roomId = null, lineOf = (wall) => this.getRenderedWallPoints(wall)) {
    let bestMatch = null;
    let bestDistance = this.px(WALL_HIT_TOLERANCE);

    this.walls.forEach((wall) => {
      if (wall && wall.isDimmed) return;
      if (roomId && wall.roomId !== roomId) {
        return;
      }
      const renderedPoints = lineOf(wall);
      if (!Array.isArray(renderedPoints) || renderedPoints.length < 2) {
        return;
      }

      if (wall._labelRect && pointInRect(point, wall._labelRect)) {
        const start = renderedPoints[0];
        const end = renderedPoints[renderedPoints.length - 1] || start;
        bestDistance = 0;
        bestMatch = {
          wall,
          onName: true,
          segmentIndex: 0,
          distance: 0,
          ratio: 0.5,
          closestPoint:
            start && end
              ? {
                  x: (start.x + end.x) / 2,
                  y: (start.y + end.y) / 2,
                }
              : { x: point.x, y: point.y },
        };
        return;
      }

      const inMaterial = this.wallFootprints
        ?.find((entry) => entry.id === wall.physicalWallId)
        ?.polygons.some((vertices) => pointInRoom(point, { vertices }));
      for (let index = 0; index < renderedPoints.length - 1; index += 1) {
        const start = renderedPoints[index];
        const end = renderedPoints[index + 1];
        const distanceToSegment = pointToSegmentDistance(point, start, end);
        const along = projectScalarToSegment(point, start, end);
        if (
          distanceToSegment < bestDistance ||
          (inMaterial && !bestMatch && along >= 0 && along <= 1)
        ) {
          const ratio = clamp(projectScalarToSegment(point, start, end), 0, 1);
          bestDistance = distanceToSegment;
          bestMatch = {
            wall,
            segmentIndex: index,
            distance: distanceToSegment,
            ratio,
            closestPoint: {
              x: start.x + (end.x - start.x) * ratio,
              y: start.y + (end.y - start.y) * ratio,
            },
          };
        }
      }
    });

    return bestMatch;
  },

  findWallHandle(point) {
    if (!point) return null;
    const testWalls = handleWalls(this, point);

    for (let i = 0; i < testWalls.length; i += 1) {
      const wall = testWalls[i];
      if (wall && wall.isDimmed) continue;
      // Where a selected wall's end marks are drawn.
      const points = litWallPoints(this, wall);
      if (!Array.isArray(points) || points.length < 2) continue;
      for (let index = 0; index < 2; index += 1) {
        const handlePoint = points[index];
        const dist = distance(point, handlePoint);
        if (dist <= this.px(WALL_HANDLE_HIT_RADIUS)) {
          return { wall, index, handlePoint };
        }
      }
    }
    return null;
  },

  /**
   * The grip on the selected wall's middle, where the wall can move: core moves a room wall at
   * right angles to its first segment (the grip's arrows), a partition drawn with the wall tool
   * any way (four arrows).
   */
  wallGrip() {
    if (this.mode !== MODE_SELECT || this.readOnly || !this.selectedWallId) return null;
    // Only for the wall itself: an opening, column or beam selected on it keeps its own handles.
    if (
      this.selectedDoorId ||
      this.selectedWindowId ||
      this.selectedColumnId ||
      this.selectedBeamId
    )
      return null;
    if (!getCapabilities(this.controller).canMoveStructural) return null;
    const wall = this.walls.find((entry) => entry.id === this.selectedWallId);
    if (!wall || wall.isDimmed) return null;
    const points =
      wall.axisPoints?.length >= 2 ? wall.axisPoints : this.getRenderedWallPoints(wall);
    if (!Array.isArray(points) || points.length < 2) return null;
    const lengths = points.slice(1).map((point, index) => distance(points[index], point));
    let rest = lengths.reduce((sum, length) => sum + length, 0) / 2;
    let index = 0;
    while (index < lengths.length - 1 && rest > lengths[index]) {
      rest -= lengths[index];
      index += 1;
    }
    const t = lengths[index] ? rest / lengths[index] : 0.5;
    const from = points[index];
    const to = points[index + 1];
    const [a, b] = points;
    const length = distance(a, b) || 1;
    return {
      wall,
      center: { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t },
      normal: { x: -(b.y - a.y) / length, y: (b.x - a.x) / length },
      free: !wall.isBoundary,
    };
  },

  findWallGrip(point) {
    const grip = point && this.wallGrip();
    return grip && distance(point, grip.center) <= this.px(WALL_GRIP_RADIUS + 2) ? grip.wall : null;
  },

  drawWallGrip() {
    const grip = this.wallGrip();
    if (!grip) return;
    const n = grip.normal;
    // Double arrows: along the wall's normal; a free partition also along the wall.
    drawGrip(this.ctx, grip.center, grip.free ? [n, { x: -n.y, y: n.x }] : [n], {
      theme: this.planTheme,
      pixel: this.px(1),
      radius: WALL_GRIP_RADIUS,
      hot: this.isHot(`grip:${grip.wall.id}`),
    });
  },

  startWallMove(wall, point) {
    const basePoints =
      wall.previewPoints && wall.previewPoints.length > 0
        ? clonePoints(wall.previewPoints)
        : clonePoints(wall.points);
    this.selectedRoomId = wall.roomId;
    this.selectedWallId = wall.id;
    // The wall becomes the selection (an opening, column or beam selected before is not).
    this.selectedDoorId = null;
    this.selectedWindowId = null;
    this.selectedColumnId = null;
    this.selectedBeamId = null;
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

  /**
   * An end of a free wall being drawn or dragged, through core's free wall snapping: horizontal or
   * vertical with `from`, pulls, lining up, the 1 cm step, and never outside the room.
   */
  snapFreeWallPoint(point, room, { from = null, wallId = null } = {}) {
    const { interaction } = this.controller;
    return roundPointValues(
      interaction.snapFreeWallEnd(point, {
        roomId: room.id,
        wallId,
        from,
        zoom: this.zoomLevel,
        bypass: Boolean(this.lastPointerEvent?.altKey),
      })
    );
  },
};

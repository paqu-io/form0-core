/**
 * The lengths a drag shows: an opening's chain, a column's or beam's clearances, a room's sides.
 */
import { beamDragLengths } from '../beam-placement.js';
import { columnCornerLengths } from '../column-corners.js';
import { freeWallHalfWidth, runLength, splitPointLengths } from '../content-lengths.js';
import { changedSides, openingChain } from '../drag-lengths.js';
import { wallDraftLengths } from '../draw-targets.js';
import {
  columnDragClearances,
  freeWallOpeningDragChain,
  linearDragClearances,
} from '../element-lengths.js';
import { splitLengths } from '../split-typing.js';
import { pointInRoom } from './shapes.js';
import { DEFAULT_BEAM_WIDTH_M } from './sizes.js';

export const DRAG_LENGTHS_METHODS = {
  /**
   * A drag of the room's contents (3c-4), from what the canvas draws: a free wall's end, its
   * run's length; a free wall's split point, both runs; a free wall or a column moved, its
   * clearances to the room's inside face; a beam the same (3a). Null for any other gesture.
   * @returns {Array<object> | null}
   */
  contentDragLengths() {
    const limits = { minLength: this.gridSize / 200, pixel: this.px(1) };
    // A beam drawn or dragged (3a): its length, or its clearances.
    const beam = beamDragLengths(this, { ...limits, newWidth: DEFAULT_BEAM_WIDTH_M });
    if (beam) return beam;
    // A free wall drawn (4g-2): its length, as a beam's.
    const drawn = wallDraftLengths(this, limits);
    if (drawn) return drawn;
    const roomOf = (roomId) => (this.rooms || []).find((room) => room.id === roomId);
    // A column resized by a corner (4f): its sizes and clearances.
    const resized = columnCornerLengths(this, limits);
    if (resized) return resized;
    const column = this.columnDragState;
    if (column) {
      const entry = column.moved && this.columns.find((c) => c.id === column.columnId);
      const info = entry && this.getColumnRenderInfo(entry);
      return info ? columnDragClearances(roomOf(entry.roomId), info.rect, limits) : [];
    }
    const corner = this.cornerDragState;
    if (corner?.freeWall) {
      if (!corner.moved || !corner.previewPoint) return [];
      const runs = this.walls.filter((wall) => corner.freeWall.faceIds?.includes(wall.id));
      return splitPointLengths(
        runs.map((wall) => this.getRenderedWallPoints(wall)),
        corner.previewPoint,
        { ...limits, halfWidth: freeWallHalfWidth(runs[0]) }
      );
    }
    const drag = this.wallDragState;
    const wall = drag && this.walls.find((entry) => entry.id === drag.wallId);
    if (!drag || !(drag.freeWall || wall?.sidePoints)) return null;
    if (!drag.moved) return [];
    const points = wall ? this.getRenderedWallPoints(wall) : drag.previewPoints;
    const halfWidth = freeWallHalfWidth(wall);
    if (drag.type === 'move')
      return linearDragClearances(
        roomOf(wall?.roomId ?? drag.roomId),
        { start: points[0], end: points.at(-1), half: halfWidth },
        limits
      );
    // On the side its length stood at rest (4d-3, F4: away from the nearer face).
    const away = wall?.lengths?.find((entry) => entry.kind === 'length')?.normal || null;
    return [runLength(points, { ...limits, halfWidth, away })].filter(Boolean);
  },

  /**
   * A room wall or corner drag (3c-3): the sides of the room in scope it changes, compared with
   * the room when the drag started (`gestureRooms`); the preview keeps its last valid shape when
   * core refuses, so the lengths do too (3-L5).
   */
  roomDragLengths() {
    const wallDrag = this.wallDragState;
    const cornerDrag = this.cornerDragState;
    let roomId = null;
    if (wallDrag?.moved && wallDrag.type === 'move' && !wallDrag.freeWall) roomId = wallDrag.roomId;
    else if (cornerDrag?.moved && !cornerDrag.freeWall) roomId = cornerDrag.roomId;
    if (!roomId) return [];
    roomId = this.controller?.scope?.roomId || roomId;
    return changedSides(
      this.gestureRooms?.get(roomId)?.vertices,
      (this.rooms || []).find((room) => room.id === roomId)?.vertices,
      { minChange: this.gridSize / 1000, minLength: this.gridSize / 200 }
    );
  },

  /**
   * A dragged door's or window's chain along the inside face, measured in the room in scope
   * (either face of a shared wall finds that room's side), or in its own room on a Floor canvas.
   */
  openingDragLengths() {
    const state = this.openingDragState;
    if (!state?.moved) return [];
    const opening = this.getOpeningById(state.type, state.openingId);
    const geometry = opening && this.getOpeningGeometry(opening, state.preview);
    if (!geometry) return [];
    const roomId = this.controller?.scope?.roomId || geometry.wall?.roomId;
    const room = (this.rooms || []).find((entry) => entry.id === roomId);
    // The other doors and windows break the chain where they stand on the same side (3c-2b).
    const subject = opening.subjectId || opening.id;
    // Along a free wall: its chain, from core (4d-3, F7).
    const wall = geometry.wall;
    if (wall?.sidePoints)
      return freeWallOpeningDragChain(
        (this.rooms || []).find((entry) => entry.id === wall.roomId),
        { id: wall.id, points: wall.points, half: freeWallHalfWidth(wall) },
        [...(this.doors || []), ...(this.windows || [])]
          .filter((entry) => entry.wallId === wall.id)
          .map((entry) => {
            const id = entry.subjectId || entry.id;
            const drawn = id === subject ? geometry : this.getOpeningGeometry(entry);
            return drawn && { id, start: drawn.startPoint, end: drawn.endPoint };
          })
          .filter(Boolean),
        { id: subject, handle: state.handle },
        { pixel: this.px(1), minLength: this.gridSize / 200 }
      );
    const others = [...(this.doors || []), ...(this.windows || [])]
      .filter((entry) => (entry.subjectId || entry.id) !== subject)
      .map((entry) => this.getOpeningGeometry(entry))
      .filter(Boolean)
      .map((other) => ({ start: other.startPoint, end: other.endPoint }));
    return openingChain(
      room?.vertices,
      { start: geometry.startPoint, end: geometry.endPoint },
      state.handle,
      { reach: this.gridSize, minLength: this.gridSize / 200, others }
    );
  },

  /** Split's mark's two distances to its row's ends (4e), in the row's room. */
  splitMarkLengths() {
    const room = (this.rooms || []).find((entry) => entry.id === this.cutDraft?.roomId);
    return splitLengths(this, { isInside: (point) => Boolean(room && pointInRoom(point, room)) });
  },
};

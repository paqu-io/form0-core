/**
 * A door or a window pressed, moved along its wall or resized by an end, and released.
 */
import { columnStretch, keepInStretch } from '../opening-clear.js';
import { snapOpeningRatios } from '../opening-snap.js';
import {
  clamp,
  distance,
  getSegmentPoints,
  projectScalarToSegment,
  roundCoordinate,
} from './shapes.js';
import { MIN_OPENING_RATIO } from './sizes.js';

export const OPENING_GESTURES_METHODS = {
  /** A press on a door or window, handles first: its drag starts. True when it took the press. */
  pressOpening(point, caps) {
    // The capsule moves the opening where openings move (a Floor canvas too); an end that
    // can't resize it falls through to its body, which moves it.
    const openingHandleHit = this.findOpeningHandle(point);
    const handle = openingHandleHit?.handle;
    if (openingHandleHit && (handle === 'center' ? caps.canMove : caps.canResize)) {
      this.grabOpening(openingHandleHit, handle === 'center' ? 'move' : handle, point);
      return true;
    }

    // Anywhere else on an opening selects it and moves it, as its centre handle does (before,
    // only the centre selected an opening that wasn't selected yet).
    const openingHit = this.findOpeningNearPoint(point);
    if (openingHit) this.pressOpeningBody(openingHit, point, caps);
    return Boolean(openingHit);
  },

  /** A press on the opening `hit`, off its handles: selected and, where openings move, its drag. */
  pressOpeningBody(hit, point, caps) {
    // The plan page can't move it; a double-click there still opens its room (2026-11-22).
    const focus = hit.type === 'door' ? 'focusDoor' : 'focusWindow';
    this.pendingFocus = () => this.controller?.[focus]?.(hit.openingId);
    if (caps.canMove) this.grabOpening(hit, 'move', point);
    else this.selectRoomOf(hit.geometry?.wall?.roomId);
  },

  /** Selects an opening and starts dragging it: `handle` is move, start or end. */
  grabOpening({ type, openingId, geometry }, handle, point) {
    this.selection = { collection: type === 'door' ? 'doors' : 'windows', id: openingId };
    this.openingDragState = {
      type,
      handle,
      openingId,
      pointerStart: point,
      originalStart: geometry.startRatio,
      originalEnd: geometry.endRatio,
      originalSegmentIndex: geometry.segmentIndex,
      spanRatio: geometry.spanRatio,
      grabCenter: geometry.centerPoint,
      moved: false,
    };
    this.setHoverState(null);
    const focusFn = type === 'door' ? this.controller?.focusDoor : this.controller?.focusWindow;
    if (typeof focusFn === 'function') {
      this.pendingFocus = () => focusFn.call(this.controller, openingId);
    }
    this.updateCursor();
    this.render();
  },

  /** The door's or window's step along its wall, moved or resized. */
  dragOpening(point) {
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
  },

  /** What a dragged opening's row becomes: the live preview and the drop send the same. */
  openingDragUpdates(state) {
    const opening = this.getOpeningById(state.type, state.openingId);
    if (!opening || !state.preview) return null;
    const geometry = this.getOpeningGeometry(opening, state.preview);
    if (!geometry) return null;
    const updates = {
      segmentIndex: geometry.segmentIndex,
      startRatio: geometry.startRatio,
      endRatio: geometry.endRatio,
      width: roundCoordinate(geometry.computedWidthMeters),
      height: opening.height,
    };
    if (state.type === 'window') updates.distanceFromFloor = opening.distanceFromFloor;
    return updates;
  },

  /** The door or window left where its drag ended. */
  async releaseOpening() {
    const state = this.openingDragState;
    const updates = state.moved ? this.openingDragUpdates(state) : null;
    if (updates) {
      if (state.type === 'door') await this.controller?.updateDoor?.(state.openingId, updates);
      else await this.controller?.updateWindow?.(state.openingId, updates);
    }
    this.openingDragState = null;
    this.updateCursor();
    this.render();
  },
};

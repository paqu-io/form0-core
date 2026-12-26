/**
 * Doors and windows found under a point, dragged, and placed with their tools.
 */
import { snapOpeningRatios } from '../opening-snap.js';
import {
  clamp,
  distance,
  getSegmentPoints,
  lengthToMeters,
  metersToLength,
  pointInRect,
  pointToSegmentDistance,
  roundCoordinate,
} from './shapes.js';
import {
  DEFAULT_DOOR_WIDTH_M,
  DEFAULT_WINDOW_WIDTH_M,
  MIN_OPENING_RATIO,
  OPENING_HANDLE_RADIUS,
} from './sizes.js';

// An opening is hit anywhere on its band through the wall, or this close to it.
const OPENING_REACH = 6;

export const OPENING_EDITS_METHODS = {
  findOpeningHandle(point) {
    const priority = [];
    if (this.selectedDoorId) {
      const door = this.getOpeningById('door', this.selectedDoorId);
      if (door && !door.isDimmed) priority.push({ type: 'door', opening: door });
    }
    if (this.selectedWindowId) {
      const window = this.getOpeningById('window', this.selectedWindowId);
      if (window && !window.isDimmed) priority.push({ type: 'window', opening: window });
    }
    this.doors.forEach((door) => {
      if (door?.isDimmed) return;
      if (!priority.find((entry) => entry.opening.id === door.id)) {
        priority.push({ type: 'door', opening: door });
      }
    });
    this.windows.forEach((window) => {
      if (window?.isDimmed) return;
      if (!priority.find((entry) => entry.opening.id === window.id)) {
        priority.push({ type: 'window', opening: window });
      }
    });

    for (let i = 0; i < priority.length; i += 1) {
      const { type, opening } = priority[i];
      if (opening?.isDimmed) continue;
      const geometry = this.getOpeningGeometry(opening);
      if (!geometry) continue;
      // The nearest of the three in reach (2026-12-17): where they overlap (a narrow opening,
      // zoomed out) its middle moves it rather than resizing it from its start.
      const reach = this.px(OPENING_HANDLE_RADIUS);
      const nearest = [
        ['center', geometry.centerPoint],
        ['start', geometry.startPoint],
        ['end', geometry.endPoint],
      ]
        .map(([handle, at]) => ({ handle, gap: distance(point, at) }))
        .filter(({ gap }) => gap <= reach)
        .sort((a, b) => a.gap - b.gap)[0];
      if (nearest) {
        return { type, openingId: opening.id, handle: nearest.handle, geometry };
      }
    }

    return null;
  },

  findOpeningNearPoint(point) {
    const candidates = [];
    if (this.selectedDoorId) {
      const door = this.getOpeningById('door', this.selectedDoorId);
      if (door && !door.isDimmed) candidates.push({ type: 'door', opening: door });
    }
    if (this.selectedWindowId) {
      const window = this.getOpeningById('window', this.selectedWindowId);
      if (window && !window.isDimmed) candidates.push({ type: 'window', opening: window });
    }
    this.doors.forEach((door) => {
      if (door?.isDimmed) return;
      if (!candidates.find((entry) => entry.opening.id === door.id)) {
        candidates.push({ type: 'door', opening: door });
      }
    });
    this.windows.forEach((window) => {
      if (window?.isDimmed) return;
      if (!candidates.find((entry) => entry.opening.id === window.id)) {
        candidates.push({ type: 'window', opening: window });
      }
    });

    let bestMatch = null;
    let bestDistance = Infinity;
    const reach = this.px(OPENING_REACH);

    candidates.forEach(({ type, opening }) => {
      if (opening?.isDimmed) return;
      const geometry = this.getOpeningGeometry(opening);
      if (!geometry || geometry.segmentLength === 0) return;
      if (opening._labelRect && pointInRect(point, opening._labelRect)) {
        bestDistance = -Infinity;
        bestMatch = { type, openingId: opening.id, geometry };
        return;
      }
      // The opening's band runs along its axis, as thick as the wall (drawOpening): anywhere on
      // it, or a few pixels around it, is a hit; inside, the nearest axis wins.
      const halfBand =
        opening.physical?.thickness > 0 ? (opening.physical.thickness * this.gridSize) / 2 : 0;
      const dist = pointToSegmentDistance(point, geometry.startPoint, geometry.endPoint) - halfBand;
      if (dist <= reach && dist < bestDistance) {
        bestDistance = dist;
        bestMatch = { type, openingId: opening.id, geometry };
      }
    });

    return bestMatch;
  },

  /** Selects an opening and starts dragging it: `handle` is move, start or end. */
  grabOpening({ type, openingId, geometry }, handle, point) {
    this.selectedDoorId = type === 'door' ? openingId : null;
    this.selectedWindowId = type === 'door' ? null : openingId;
    this.selectedWallId = geometry.wall?.id || null;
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

  async placeOpening(type, wallHit) {
    const wall = wallHit?.wall;
    if (!wall) return null;

    const renderedPoints = this.getRenderedWallPoints(wall);
    const segment = getSegmentPoints(renderedPoints, wallHit.segmentIndex || 0);
    if (!segment) return null;

    const segmentLength = distance(segment.start, segment.end);
    if (segmentLength === 0) return null;

    const defaultWidthMeters = type === 'door' ? DEFAULT_DOOR_WIDTH_M : DEFAULT_WINDOW_WIDTH_M;

    const desiredSpanPixels = metersToLength(defaultWidthMeters, this.gridSize);
    let spanRatio = desiredSpanPixels / segmentLength;
    if (!Number.isFinite(spanRatio) || spanRatio <= 0) {
      spanRatio = MIN_OPENING_RATIO;
    }
    spanRatio = clamp(spanRatio, MIN_OPENING_RATIO, 0.9);
    const appliedWidthMeters = lengthToMeters(segmentLength * spanRatio, this.gridSize);

    const rawCenter = wallHit.ratio || 0.5;
    const minCenter = spanRatio / 2;
    const maxCenter = 1 - spanRatio / 2;
    const centerRatio = clamp(rawCenter, minCenter, maxCenter);
    // Whole centimetres from the wall start, and the default width.
    const placed = snapOpeningRatios(
      wall.bindings?.[wallHit.segmentIndex || 0],
      clamp(centerRatio - spanRatio / 2, 0, 1 - spanRatio),
      clamp(centerRatio + spanRatio / 2, spanRatio, 1),
      { keepWidth: true, step: this.lengthStep }
    );
    const { startRatio, endRatio } = placed;
    const width = placed.width ?? appliedWidthMeters;

    if (type === 'door' && this.controller && typeof this.controller.createDoor === 'function') {
      const result = await this.controller.createDoor(wall.id, {
        segmentIndex: wallHit.segmentIndex || 0,
        startRatio,
        endRatio,
        width,
      });
      if (result) {
        this.selectedDoorId = result.id;
        this.selectedWindowId = null;
        this.selectedWallId = wall.id;
      }
      return result;
    }

    if (
      type === 'window' &&
      this.controller &&
      typeof this.controller.createWindow === 'function'
    ) {
      const result = await this.controller.createWindow(wall.id, {
        segmentIndex: wallHit.segmentIndex || 0,
        startRatio,
        endRatio,
        width,
      });
      if (result) {
        this.selectedWindowId = result.id;
        this.selectedDoorId = null;
        this.selectedWallId = wall.id;
      }
      return result;
    }

    return null;
  },
};

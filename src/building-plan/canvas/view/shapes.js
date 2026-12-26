/**
 * Small geometry the plan view's files share: points, segments, rectangles, a room's outline.
 */
import { DEFAULT_GRID_SIZE } from './sizes.js';

const ROUND_DECIMALS = 3;

export function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

export function clonePoints(points = []) {
  return Array.isArray(points) ? points.map((point) => ({ ...point })) : [];
}

export function pointToSegmentDistance(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return distance(point, a);

  const t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy);
  if (t < 0) return distance(point, a);
  if (t > 1) return distance(point, b);
  return distance(point, { x: a.x + t * dx, y: a.y + t * dy });
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function projectScalarToSegment(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return 0;
  return ((point.x - a.x) * dx + (point.y - a.y) * dy) / lenSq;
}

export function getSegmentPoints(points = [], segmentIndex = 0) {
  if (!Array.isArray(points) || points.length < 2) {
    return null;
  }
  const index = clamp(segmentIndex, 0, points.length - 2);
  const start = points[index];
  const end = points[index + 1];
  if (!start || !end) {
    return null;
  }
  return { start, end };
}

export function lengthToMeters(length, gridSize = DEFAULT_GRID_SIZE) {
  if (!Number.isFinite(length) || !Number.isFinite(gridSize) || gridSize === 0) {
    return 0;
  }
  return length / gridSize;
}

export function metersToLength(meters, gridSize = DEFAULT_GRID_SIZE) {
  if (!Number.isFinite(meters)) return 0;
  return meters * gridSize;
}

export function pointInRect(point, rect) {
  if (!rect) return false;
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

export function pointInRoom(point, room) {
  const vertices = room.previewRect ? null : room.vertices;
  if (!vertices?.length) return pointInRect(point, room.previewRect || room.rect);
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const a = vertices[i],
      b = vertices[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}

export function inflateRect(rect, amount) {
  return {
    x: rect.x - amount,
    y: rect.y - amount,
    width: rect.width + amount * 2,
    height: rect.height + amount * 2,
  };
}

export function roundCoordinate(value, decimals = ROUND_DECIMALS) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function roundPointValues(point, decimals = ROUND_DECIMALS) {
  if (!point) return { x: 0, y: 0 };
  return {
    x: roundCoordinate(point.x, decimals),
    y: roundCoordinate(point.y, decimals),
  };
}

export function roundRectValues(rect, decimals = ROUND_DECIMALS) {
  if (!rect) return null;
  return {
    x: roundCoordinate(rect.x, decimals),
    y: roundCoordinate(rect.y, decimals),
    width: roundCoordinate(rect.width, decimals),
    height: roundCoordinate(rect.height, decimals),
  };
}

export function roundPoints(points, decimals = ROUND_DECIMALS) {
  return Array.isArray(points) ? points.map((point) => roundPointValues(point, decimals)) : [];
}

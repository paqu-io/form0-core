import {
  GEOMETRY_EPSILON as EPS,
  cleanLength,
  cleanPoint,
  distance,
  pointInPolygon,
  pointOnSegment,
  project,
  segmentFrame,
} from './geometry.js';
import { junctionIntersection } from './junction-edits.js';

function describeFootprint(polygon) {
  const bounds = polygon.reduce(
    ({ left, right, top, bottom }, { x, y }) => ({
      left: Math.min(left, x),
      right: Math.max(right, x),
      top: Math.min(top, y),
      bottom: Math.max(bottom, y),
    }),
    { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  );
  const edges = polygon.flatMap((start, index) => {
    const end = polygon[(index + 1) % polygon.length];
    return distance(start, end) > EPS ? [segmentFrame(start, end)] : [];
  });
  return { polygon, bounds, edges };
}

/** The common points of two convex footprint pieces, including edge-only contacts. */
function contactPoints(a, b) {
  const aa = a.bounds;
  const bb = b.bounds;
  if (
    aa.right < bb.left - EPS ||
    bb.right < aa.left - EPS ||
    aa.bottom < bb.top - EPS ||
    bb.bottom < aa.top - EPS
  )
    return [];

  const points = [
    ...a.polygon.filter((point) => pointInPolygon(point, b.polygon)),
    ...b.polygon.filter((point) => pointInPolygon(point, a.polygon)),
  ];
  for (const edgeA of a.edges)
    for (const edgeB of b.edges) {
      const point = junctionIntersection(edgeA, edgeB);
      if (
        point &&
        pointOnSegment(point, edgeA.start, edgeA.end) &&
        pointOnSegment(point, edgeB.start, edgeB.end)
      )
        points.push(point);
    }
  return points.filter((point, i) => points.findIndex((p) => distance(p, point) <= EPS) === i);
}

function wallContact(a, b) {
  let best = [];
  let widest = -1;
  for (const pieceA of a.pieces)
    for (const pieceB of b.pieces) {
      const points = contactPoints(pieceA, pieceB);
      if (!points.length) continue;
      const width = Math.max(...points.flatMap((p) => points.map((q) => distance(p, q))));
      if (width <= widest) continue;
      best = points;
      widest = width;
    }
  if (!best.length) return null;

  // The mean lies within the common convex piece, including when it is only a line or point.
  const count = best.length;
  return cleanPoint({
    x: best.reduce((sum, p) => sum + p.x / count, 0),
    y: best.reduce((sum, p) => sum + p.y / count, 0),
  });
}

/** One derived contact per pair of known wall bodies. Stations are measured on the saved spans. */
export function exportWallJunctions(walls) {
  const spans = walls.map((wall) => {
    const [segment] = wall.segments;
    return {
      wallId: wall.id,
      segmentId: segment.id,
      axis: segmentFrame(segment.start, segment.end),
      pieces: wall.footprints.map(describeFootprint),
    };
  });
  const junctions = [];
  for (const [index, a] of spans.entries())
    for (let other = index + 1; other < spans.length; other++) {
      const b = spans[other];
      const contact = wallContact(a, b);
      if (!contact) continue;
      junctions.push({
        id: `junction-${junctions.length + 1}`,
        contact,
        axisIntersection: junctionIntersection(a.axis, b.axis),
        walls: [a, b].map(({ wallId, segmentId, axis }) => ({
          wallId,
          segmentId,
          station: cleanLength(project(axis, contact).along),
        })),
      });
    }
  return junctions;
}

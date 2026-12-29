import {
  GEOMETRY_EPSILON,
  at,
  boundsOf,
  cross,
  polygonArea,
  segmentFrame,
  subtract,
  distance,
  overlapsAny,
  junctionIntersection,
} from './geometry.js';
import { buildingPlanSegmentThickness, planIssue } from './model.js';
import { collinear, createBuildingPlanAxisNetwork } from './axis-network.js';
import { wallCornerPolygon } from './corner-profiles.js';
import { freeWallSegmentBodies } from './free-wall-body.js';
import { roomPart, said } from './refusal-words.js';
import { TOLERANCE } from './derive/grid.js';
import { thickEnds, trimBand } from './thick-ends.js';

const EPS = GEOMETRY_EPSILON;
/**
 * A row reaches its edge's end within this (a tenth of a millimetre, the derived grid): a row's
 * binding is clipped to its wall's segment, built from the wall's reference row, so on a face a
 * few micrometres longer than that row it ends that much short (2026-11-21: the corner of the
 * room on that side then went unfilled).
 */
const REACH_M = 1e-4;
const area = (points) => Math.abs(polygonArea(points));
const rect = (frame, from, to, half) => [
  at(frame, from, half),
  at(frame, to, half),
  at(frame, to, -half),
  at(frame, from, -half),
];

export function halfPlane(points, start, end, side) {
  const result = [];
  // Metres from the line, so that a short edge cuts as closely as a long one.
  const scale = 1 / (distance(start, end) || 1);
  const x = (end.x - start.x) * scale,
    y = (end.y - start.y) * scale;
  const signed = (p) => side * (x * (p.y - start.y) - y * (p.x - start.x));
  let da = points.length ? signed(points[0]) : 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    const db = signed(b);
    if (da >= -EPS) result.push(a);
    if ((da < -EPS && db > EPS) || (da > EPS && db < -EPS)) {
      const part = da / (da - db);
      result.push({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part });
    }
    da = db;
  }
  return result.length >= 3 && area(result) > EPS * EPS ? result : [];
}

/** Whether two boxes (`boundsOf`) have nothing in common but an edge. */
export const clear = (a, b) =>
  a.right <= b.left + EPS ||
  b.right <= a.left + EPS ||
  a.bottom <= b.top + EPS ||
  b.bottom <= a.top + EPS;

// The input and each result are convex. Keeping disjoint pieces avoids a renderer-specific
// boolean/path API, internal strokes, and a second persisted geometry representation.
export function subtractConvex(subject, clip) {
  if (clear(boundsOf(subject), boundsOf(clip))) return [subject];
  const side = Math.sign(polygonArea(clip));
  const result = [];
  let remaining = subject;
  for (let i = 0; i < clip.length && remaining.length; i++) {
    const start = clip[i],
      end = clip[(i + 1) % clip.length];
    const outside = halfPlane(remaining, start, end, -side);
    if (outside.length) result.push(outside);
    remaining = halfPlane(remaining, start, end, side);
  }
  return result;
}

/** Area coverage by derived convex material, allowing only boundary round-off. */
export function buildingPlanMaterialCovered(polygon, material) {
  let remaining = [polygon];
  for (const clip of material) {
    remaining = remaining.flatMap((piece) => subtractConvex(piece, clip));
    if (!remaining.length) return true;
  }
  const perimeter = polygon.reduce(
    (length, point, i) => length + distance(point, polygon[(i + 1) % polygon.length]),
    0
  );
  // Axes and projected polygon intersections round independently to nanometres.
  return remaining.reduce((total, piece) => total + area(piece), 0) <= 1e-9 * 16 * perimeter;
}

export function triangles(vertices) {
  const points = vertices.map(({ x, y }) => ({ x, y }));
  const side = Math.sign(polygonArea(points));
  const turn = (a, b, c) => side * cross(subtract(b, a), subtract(c, b));
  const tolerance = (a, b, c) => GEOMETRY_EPSILON * (distance(a, b) + distance(b, c));
  const result = [];
  while (points.length > 3) {
    const index = points.findIndex((b, i) => {
      const a = points[(i + points.length - 1) % points.length];
      const c = points[(i + 1) % points.length];
      if (Math.abs(turn(a, b, c)) <= tolerance(a, b, c)) return true;
      return (
        turn(a, b, c) > tolerance(a, b, c) &&
        !points.some(
          (p) =>
            p !== a &&
            p !== b &&
            p !== c &&
            turn(a, b, p) >= -tolerance(a, b, p) &&
            turn(b, c, p) >= -tolerance(b, c, p) &&
            turn(c, a, p) >= -tolerance(c, a, p)
        )
      );
    });
    if (index < 0) throw new Error('Cannot project an invalid room polygon.');
    const a = points[(index + points.length - 1) % points.length];
    const b = points[index],
      c = points[(index + 1) % points.length];
    if (Math.abs(turn(a, b, c)) > tolerance(a, b, c)) result.push([a, b, c]);
    points.splice(index, 1);
  }
  if (area(points) > EPS * EPS) result.push(points);
  return result;
}

function addWallCorner(walls, incoming, outgoing, point, a, b, side, register = () => {}) {
  const polygon = wallCornerPolygon(incoming, outgoing, point, a?.thickness, b?.thickness, side);
  if (!polygon) return;
  walls.get(a.wall.id).polygons.push(polygon);
  register(polygon);
}

/**
 * Derived metric wall material and canonical openings; never writes to the semantic model.
 * `inset`: metres each boundary wall's band is drawn in by on every side (the clearance check).
 */
export function buildingPlanFootprints(
  floor,
  gridSize,
  { boundaryOnly = false, cutOpenings = true, inset = 0 } = {}
) {
  const pixels = (p) => ({ x: p.x * gridSize, y: p.y * gridSize });
  const walls = new Map();
  // Which rooms may cut a polygon is worked out only where one's box reaches into it: next to each
  // other, as walls and rooms are, there is nothing to cut (faster drags, 2026-12-28).
  let network = null;
  const incidence = () => (network ??= createBuildingPlanAxisNetwork(floor));
  const clipsByPolygon = new WeakMap(),
    axesByPolygon = new WeakMap();
  const openings = [];
  const boundaryRooms = new Map(floor.walls.map((wall) => [wall.id, new Set()]));
  const boundarySegments = new Set();
  // Free walls' bodies, their ends cut along what they stop on (4a-3b).
  const freeBodies = freeWallSegmentBodies(floor);
  const trims = thickEnds(floor);
  for (const room of floor.rooms)
    for (const face of room.faces) {
      if (face.freePath) continue;
      boundaryRooms.get(face.wallId).add(room.id);
      for (const { segmentId } of face.bindings)
        boundarySegments.add(`${face.wallId}:${segmentId}`);
    }
  for (const wall of floor.walls) {
    const entry = {
      id: wall.id,
      polygons: [],
      schematicSegments: [],
      roomIds: [...boundaryRooms.get(wall.id)],
    };
    walls.set(wall.id, entry);
    for (const segment of wall.segments) {
      const key = `${wall.id}:${segment.id}`;
      if (boundaryOnly && !boundarySegments.has(key)) continue;
      const frame = segmentFrame(segment.start, segment.end);
      const thickness = buildingPlanSegmentThickness(wall, segment);
      if (inset && frame.length <= inset * 2) continue;
      if (thickness > 0) {
        const band =
          freeBodies.get(key) || rect(frame, inset, frame.length - inset, thickness / 2 - inset);
        for (const polygon of trimBand(band, trims.get(key), halfPlane, inset)) {
          entry.polygons.push(polygon);
          clipsByPolygon.set(polygon, () => incidence().roomsForSegment(wall, segment));
          axesByPolygon.set(polygon, [frame]);
        }
      } else
        entry.schematicSegments.push({
          id: segment.id,
          points: [pixels(segment.start), pixels(segment.end)],
          thicknessUnknown: true,
        });
      for (const kind of ['doors', 'windows'])
        for (const opening of wall[kind].filter((item) => item.segmentId === segment.id))
          openings.push({
            id: opening.id,
            wallId: wall.id,
            segmentId: segment.id,
            kind,
            thickness,
            points: [at(frame, opening.offset), at(frame, opening.offset + opening.width)],
            polygon:
              thickness > 0
                ? rect(frame, opening.offset, opening.offset + opening.width, thickness / 2)
                : [],
          });
    }
  }

  // Bound axes terminate at the room's corner projections. Fill the exterior corner up to
  // the two outer faces; concave corners are trimmed against their room interiors below.
  for (const room of boundaryOnly ? [] : floor.rooms) {
    const side = Math.sign(polygonArea(room.vertices));
    const edges = room.vertices.map((p, i) =>
      segmentFrame(p, room.vertices[(i + 1) % room.vertices.length])
    );
    const bound = (index, atEnd) => {
      const edge = room.edges.find((e) => e.startId === room.vertices[index].id);
      for (const face of room.faces.filter((f) => !f.freePath))
        for (const binding of face.bindings)
          if (
            binding.edgeId === edge.id &&
            Math.abs(binding.roomInterval[atEnd ? 1 : 0] - (atEnd ? edges[index].length : 0)) <
              REACH_M
          ) {
            const wall = floor.walls.find((w) => w.id === face.wallId);
            const segment = wall.segments.find((s) => s.id === binding.segmentId);
            return {
              wall,
              segment,
              axis: segmentFrame(segment.start, segment.end),
              thickness: buildingPlanSegmentThickness(wall, segment),
            };
          }
      // Derived end geometry still supplies incidence for the retained band's
      // corner. It has no independent wall row or longitudinal face binding.
      if (edge.profile) {
        const wall = floor.walls.find((wall) => wall.id === edge.profile.wallId);
        const segment = wall?.segments[0];
        if (segment)
          return {
            wall,
            segment,
            profile: edge.profile,
            axis: segmentFrame(segment.start, segment.end),
            thickness: buildingPlanSegmentThickness(wall, segment),
          };
      }
      return null;
    };
    // A cap (an edge with no row, rule F4) is part of its source wall, so its band is drawn with
    // that wall (2026-11-21): at a room's inner corner two caps can cover each other, and the
    // corner was left empty.
    for (let i = 0; i < edges.length; i++) {
      const edge = room.edges.find((e) => e.startId === room.vertices[i].id);
      const wall = edge?.profile && floor.walls.find((entry) => entry.id === edge.profile.wallId);
      const segment = wall?.segments[0];
      const thickness = segment ? buildingPlanSegmentThickness(wall, segment) : 0;
      if (!(thickness > 0) || !walls.has(wall.id)) continue;
      if (room.faces.some((face) => face.bindings?.some((binding) => binding.edgeId === edge.id)))
        continue;
      // On the face's outer side only. Both ways, with the room's clear space taking the inner
      // half away, left a piece where that space is shallower than the wall: a 16 cm strip of a
      // room above another room's pushed wall kept 4 cm of the cap past the strip, in the next
      // wall's band, drawn at the other room's level (2026-11-21).
      const out = -side * thickness;
      const polygon = [
        at(edges[i], 0),
        at(edges[i], edges[i].length),
        at(edges[i], edges[i].length, out),
        at(edges[i], 0, out),
      ];
      walls.get(wall.id).polygons.push(polygon);
      clipsByPolygon.set(polygon, () => [room.id]);
    }
    for (let i = 0; i < edges.length; i++) {
      const previous = (i + edges.length - 1) % edges.length;
      const a = bound(previous, true),
        b = bound(i, false);
      addWallCorner(walls, edges[previous], edges[i], room.vertices[i], a, b, side, (polygon) => {
        clipsByPolygon.set(polygon, () => {
          const joint = a?.axis && b?.axis && junctionIntersection(a.axis, b.axis);
          return new Set([
            room.id,
            ...(joint ? incidence().roomsAtJunction(a, b, joint) : []),
            ...[a, b]
              .filter((reference) => reference?.profile)
              .flatMap((reference) =>
                reference.wall.sides.map((side) => side.roomId).filter(Boolean)
              ),
          ]);
        });
        axesByPolygon.set(polygon, [a?.axis, b?.axis].filter(Boolean));
      });
    }
    // Explicit partition cuts connect their derived return to the same captured chain.
    const partitions = room.faces.filter(
      (face) => face.freePath?.length === 2 && face.lineage?.editingOriginFaceId
    );
    const construction = (face, binding) => {
      const wall = floor.walls.find((wall) => wall.id === face.wallId);
      return {
        wall,
        thickness: buildingPlanSegmentThickness(
          wall,
          wall.segments.find((segment) => segment.id === binding.segmentId)
        ),
      };
    };
    for (const incoming of partitions) {
      const point = incoming.freePath[1];
      if (!point.editingCutId) continue;
      for (const outgoing of partitions.filter(
        (face) =>
          face !== incoming &&
          face.lineage.editingOriginFaceId === incoming.lineage.editingOriginFaceId &&
          face.freePath[0].editingCutId === point.editingCutId &&
          Math.hypot(face.freePath[0].x - point.x, face.freePath[0].y - point.y) <= 1e-6
      )) {
        const incomingFrame = segmentFrame(...incoming.freePath),
          outgoingFrame = segmentFrame(...outgoing.freePath);
        const a = incoming.bindings.find(
          (binding) => Math.abs(binding.roomInterval[1] - incomingFrame.length) <= 1e-6
        );
        const b = outgoing.bindings.find((binding) => Math.abs(binding.roomInterval[0]) <= 1e-6);
        if (!a || !b || a.side * a.direction !== b.side * b.direction) continue;
        addWallCorner(
          walls,
          incomingFrame,
          outgoingFrame,
          point,
          construction(incoming, a),
          construction(outgoing, b),
          a.side * a.direction
        );
      }
    }
  }
  const rooms = new Map(
    floor.rooms.map(({ id, vertices }) => [
      id,
      { box: boundsOf(vertices), triangles: triangles(vertices) },
    ])
  );
  const cuts = openings
    .filter((opening) => cutOpenings && opening.polygon.length)
    .map((opening) => ({
      ...opening,
      box: boundsOf(opening.polygon),
      axis: segmentFrame(...opening.points),
    }));
  for (const entry of walls.values()) {
    entry.polygons = entry.polygons.flatMap((polygon) => {
      const box = boundsOf(polygon);
      const reaching = new Set();
      for (const [id, room] of rooms) if (!clear(box, room.box)) reaching.add(id);
      const cutting = reaching.size ? [...(clipsByPolygon.get(polygon)?.() || [])] : [];
      const axes = axesByPolygon.get(polygon) || [];
      const clips = [
        ...cutting.filter((id) => reaching.has(id)).flatMap((id) => rooms.get(id).triangles),
        ...cuts
          .filter(
            (cut) =>
              !clear(box, cut.box) &&
              (axes.length
                ? axes.some((axis) => collinear(axis, cut.axis))
                : cut.wallId === entry.id)
          )
          .map((cut) => cut.polygon),
      ];
      let pieces = [polygon];
      for (const clip of clips) pieces = pieces.flatMap((piece) => subtractConvex(piece, clip));
      return pieces;
    });
    entry.polygons = entry.polygons.map((polygon) =>
      (polygonArea(polygon) < 0 ? [...polygon].reverse() : polygon).map(pixels)
    );
  }

  return {
    wallFootprints: [...walls.values()],
    physicalOpenings: openings.map((o) => ({
      ...o,
      points: o.points.map(pixels),
      polygon: o.polygon.map(pixels),
    })),
  };
}

/** A face-oriented axis is used by opening gestures so row-relative ratios remain unchanged. */
export function buildingPlanFaceAxes(wall, portions, pixels) {
  return portions.flatMap((part, index) => {
    const segment = wall.segments.find((s) => s.id === part.segmentId);
    const frame = segmentFrame(segment.start, segment.end);
    const start = at(frame, part.interval[part.direction > 0 ? 0 : 1]);
    const end = at(frame, part.interval[part.direction > 0 ? 1 : 0]);
    return index ? [pixels(end)] : [pixels(start), pixels(end)];
  });
}

/** Perimeter bands cannot occupy a different room where no shared axis bounds them.
 * This is a metric clearance constraint, not a blanket renderer clip. Deliberately authored
 * internal partitions are excluded. Stationary lines and intentional cuts can make a drag
 * unsatisfiable even when the two clear-room polygons merely touch rather than overlap.
 * A band may reach into the room by what the derived grid can't tell apart (0.15 mm).
 */
export function buildingPlanBoundaryClearanceIssues(floor) {
  const { wallFootprints } = buildingPlanFootprints(floor, 1, {
    boundaryOnly: true,
    inset: TOLERANCE,
  });
  const against = overlapsAny(floor.rooms.map((room) => room.vertices));
  for (const wall of wallFootprints) {
    const polygons = wall.polygons
      .map((points) =>
        points.filter((p, i) => distance(p, points[(i + points.length - 1) % points.length]) > 1e-6)
      )
      .filter((points) => points.length >= 3)
      .map(against);
    for (const [index, room] of floor.rooms.entries()) {
      const overlap = polygons.some((overlaps) => overlaps(index));
      if (overlap)
        return [
          planIssue(
            'wall_clearance_conflict',
            said(
              'The wall would run into {room}. Try a smaller drag, or edit the portion next to it first.',
              { room: roomPart(room, floor.rooms) }
            ),
            { type: 'room', id: room.id },
            { wallId: wall.id }
          ),
        ];
    }
  }
  return [];
}

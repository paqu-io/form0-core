import { buildingPlanFootprints } from './footprints.js';
import { pointInPolygon } from './geometry.js';
import { buildingPlanSegmentThickness } from './model.js';

/**
 * What a plan question names, for the canvas to show while it is open (G34, 2026-12-15): each
 * wall or opening as the question writes it, kept by the edit (drawn blue, its outline from the
 * plan after the edit) or removed (dashed red, its outline from the plan before it). Outlines are
 * the material the canvas draws (`buildingPlanFootprints`), in metres; a label sits at `tag.at`,
 * on the outline's edge away from the rooms where there is one, `tag.normal` pointing outwards (an
 * element named with its wall: on the wall's other edge).
 *
 * @typedef {{ kind: 'wall' | 'door' | 'window' | 'beam', id: string, label: string,
 *   state: 'kept' | 'removed' }} NamedElement
 * @typedef {NamedElement & { floorId: string, polygons: Array<Array<{ x: number, y: number }>>,
 *   tag: { at: { x: number, y: number }, normal: { x: number, y: number } } }} QuestionMark
 */

/** How far past a wall's face to look for a room when choosing its label's side, in metres. */
const PROBE = 0.3;

function locate(plan, { kind, id }) {
  for (const floor of plan?.floors || [])
    for (const wall of floor.walls) {
      if (kind === 'wall' && wall.id === id) return { floor, wall };
      const list = { door: wall.doors, window: wall.windows, beam: wall.beams }[kind] || [];
      const opening = list.find((entry) => entry.id === id);
      if (opening) return { floor, wall, opening };
    }
  return null;
}

/**
 * A wall beam over its wall (G36: a beam added by hand asks as a door): its ends on the wall's
 * axis, its middle, and the wall's band between its ends.
 */
export function beamStretch(wall, beam) {
  const segment = wall.segments.find((entry) => entry.id === beam.segmentId) || wall.segments[0];
  const dx = segment ? segment.end.x - segment.start.x : 0;
  const dy = segment ? segment.end.y - segment.start.y : 0;
  const length = Math.hypot(dx, dy);
  if (!length) return null;
  const direction = { x: dx / length, y: dy / length };
  const at = (station, side = 0) => ({
    x: segment.start.x + direction.x * station - direction.y * side,
    y: segment.start.y + direction.y * station + direction.x * side,
  });
  const [from, to] = [beam.offset, beam.offset + beam.length];
  const half = (buildingPlanSegmentThickness(wall, segment) ?? 0) / 2;
  return {
    segment,
    direction,
    ends: [at(from), at(to)],
    middle: at((from + to) / 2),
    polygon: [at(from, half), at(to, half), at(to, -half), at(from, -half)],
  };
}

/** The point `along` metres down the wall's segments, the segment's direction there. */
function alongWall(wall, along) {
  let rest = along;
  for (const segment of wall.segments) {
    const dx = segment.end.x - segment.start.x;
    const dy = segment.end.y - segment.start.y;
    const length = Math.hypot(dx, dy);
    if (rest <= length || segment === wall.segments.at(-1)) {
      const t = length ? Math.min(rest, length) / length : 0;
      return {
        segment,
        point: { x: segment.start.x + dx * t, y: segment.start.y + dy * t },
        direction: length ? { x: dx / length, y: dy / length } : { x: 1, y: 0 },
      };
    }
    rest -= length;
  }
  return null;
}

const wallLength = (wall) =>
  wall.segments.reduce(
    (sum, { start, end }) => sum + Math.hypot(end.x - start.x, end.y - start.y),
    0
  );

/**
 * The label's place on the face at `point`: away from the floor's rooms where one side has none;
 * `other`, on the other face (an element named with its wall, whose label takes the first, G36).
 */
function tagAt(floor, wall, segment, point, direction, other = false) {
  const half = buildingPlanSegmentThickness(wall, segment) / 2;
  const inRoom = (normal) => {
    const probe = {
      x: point.x + normal.x * (half + PROBE),
      y: point.y + normal.y * (half + PROBE),
    };
    return floor.rooms.some((room) => pointInPolygon(probe, room.vertices));
  };
  const left = { x: -direction.y, y: direction.x };
  const right = { x: direction.y, y: -direction.x };
  const first = inRoom(left) && !inRoom(right) ? right : left;
  const normal = other ? { x: -first.x, y: -first.y } : first;
  return { at: { x: point.x + normal.x * half, y: point.y + normal.y * half }, normal };
}

/**
 * The marks of the elements a question names, in its order; one no longer found is left out.
 * `floorId`: the floor the question is about, for the host to ask on the canvas showing it: its
 * marks' floor, else the edit's (one naming nothing).
 * @param {{ current: object, candidate: object, named: NamedElement[], floorId?: string | null }}
 *   input `current`: the plan before the edit; `candidate`: the plan after it; `floorId`: the
 *   edit's floor
 * @returns {{ floorId: string | null, marks: QuestionMark[] }}
 */
export function buildingPlanQuestionFocus({ current, candidate, named = [], floorId = null }) {
  const footprints = new Map();
  const printsOf = (floor) => {
    if (!footprints.has(floor)) footprints.set(floor, buildingPlanFootprints(floor, 1));
    return footprints.get(floor);
  };
  const marks = [];
  const seen = new Set();
  // A door, window or beam named with its wall labels the wall's other face: a beam over the whole
  // wall, or a door at its middle, would otherwise take the same place (G36, 2026-12-16).
  const walls = new Set(named.filter((element) => element.kind === 'wall').map(({ id }) => id));
  for (const element of named) {
    if (seen.has(`${element.kind}:${element.id}`)) continue;
    seen.add(`${element.kind}:${element.id}`);
    const found = locate(element.state === 'removed' ? current : candidate, element);
    if (!found) continue;
    const { floor, wall, opening } = found;
    if (opening && element.kind === 'beam') {
      const stretch = beamStretch(wall, opening);
      if (!stretch) continue;
      marks.push({
        ...element,
        floorId: floor.id,
        polygons: [stretch.polygon],
        tag: tagAt(
          floor,
          wall,
          stretch.segment,
          stretch.middle,
          stretch.direction,
          walls.has(wall.id)
        ),
      });
      continue;
    }
    const prints = printsOf(floor);
    if (opening) {
      const print = prints.physicalOpenings.find((entry) => entry.id === opening.id);
      if (!print) continue;
      const [a, b] = print.points;
      const segment = wall.segments.find((entry) => entry.id === print.segmentId);
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      marks.push({
        ...element,
        floorId: floor.id,
        polygons: [print.polygon],
        tag: tagAt(
          floor,
          wall,
          segment,
          { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          { x: (b.x - a.x) / length, y: (b.y - a.y) / length },
          walls.has(wall.id)
        ),
      });
      continue;
    }
    const print = prints.wallFootprints.find((entry) => entry.id === wall.id);
    const middle = alongWall(wall, wallLength(wall) / 2);
    if (!print || !middle) continue;
    marks.push({
      ...element,
      floorId: floor.id,
      polygons: print.polygons,
      tag: tagAt(floor, wall, middle.segment, middle.point, middle.direction),
    });
  }
  return { floorId: marks[0]?.floorId ?? floorId ?? null, marks };
}

import { dot, subtract } from '../geometry.js';
import { beamBody, standsOut, without } from './floor-facts.js';
import { NEAR, along, wallStretches } from './wall-stretches.js';
import { wallFace } from './wall-faces.js';
import { openingShapes } from './openings.js';
import { solidShapes } from './structure.js';
import { flat } from './shapes.js';

/** Two millimetres: a footprint in a room's floor lies on it, not in it. */
const LIFT = 0.002;
/** Over this, two faces' normals run together (the cosine of 45 degrees). */
const ACROSS = Math.SQRT1_2;

/** The part of a stretch against another wall that one of that wall's doors or windows bares. */
function bared(stretch, { polygon, sill, head }) {
  const spots = polygon
    .map((point) => subtract(point, stretch.start))
    .filter((offset) => Math.abs(dot(offset, stretch.normal)) < NEAR)
    .map((offset) => dot(offset, stretch.tangent));
  const part = {
    ...stretch,
    from: Math.max(stretch.from, Math.min(...spots)),
    to: Math.min(stretch.to, Math.max(...spots)),
    bottom: Math.max(stretch.bottom, sill),
    top: Math.min(stretch.top, head),
  };
  return part.to - part.from > NEAR && part.top - part.bottom > NEAR ? part : null;
}

/**
 * The parts of the walls of the rooms shown (3D view): their faces towards those rooms, their ends
 * at an outer corner and where they touch another wall (for when that one is faded, or has a door
 * or window there), so a wall is a solid from wherever it is seen, their tops, their footprints for
 * when they are faded, the beams wider than them and their doors and windows. Not their other
 * outside faces, unless `closed`: nothing is seen of a room through those.
 * @param {{ walls: object[], openings: object[] }} facts `floorFacts`', the walls shown
 * @param {object} floor
 * @param {{ level: Map<string, number>, unknown: number }} levels each room shown's floor level,
 *   and what a wall of unknown height is drawn to
 * @param {(id: string) => boolean} own whether an element is the one the view is about
 * @param {boolean} [closed] with their other outside faces too
 * @returns {{ parts: object[], top: Map<string, number> }} `top`: the level each wall is drawn to
 */
export function wallParts({ walls, openings }, floor, { level, unknown }, own, closed = false) {
  const top = new Map(walls.map((wall) => [wall.id, wall.height ?? unknown]));
  const pieces = walls.flatMap((wall) =>
    [...wall.polygons, ...wall.sheets].map((points) => ({
      wallId: wall.id,
      top: top.get(wall.id),
      points,
    }))
  );
  const stretches = wallStretches(pieces, floor.rooms)
    .map((stretch) => ({
      ...stretch,
      step: stretch.bottom > 0,
      bottom: stretch.bottom > 0 ? stretch.bottom : (level.get(stretch.roomId) ?? 0),
    }))
    .filter((stretch) => stretch.top - stretch.bottom > NEAR);
  const inside = (stretch) => level.has(stretch.roomId);
  // An outside face across its wall, not along a face a room sees.
  const isEnd = ({ wallId, normal }) =>
    !stretches.some(
      (other) =>
        other.wallId === wallId && inside(other) && Math.abs(dot(other.normal, normal)) > ACROSS
    );
  const parts = [];
  for (const stretch of stretches) {
    const wall = walls.find((entry) => entry.id === stretch.wallId);
    const touches = stretch.against.length > 0;
    const withWall = !inside(stretch) && (touches || stretch.step || isEnd(stretch));
    if (!inside(stretch) && !withWall && !closed) continue;
    const add = (shown, when) => {
      const face = wallFace(shown, { wall, openings, stretches, own });
      parts.push({
        kind: 'wall',
        wallId: wall.id,
        roomId: stretch.roomId,
        openingIds: face.openingIds,
        width: shown.to - shown.from,
        shows: {
          when,
          point: along(shown, (shown.from + shown.to) / 2),
          normal: stretch.normal,
          ...(touches && { without: stretch.against }),
        },
        surfaces: face.surfaces,
        lines: [
          { tone: 'edge', own: own(wall.id), positions: face.edges },
          { tone: 'thin', own: false, positions: face.thin },
          ...face.outlines.map((entry) => ({
            tone: 'edge',
            ...entry,
            own: entry.own || own(wall.id),
          })),
        ],
      });
    };
    add(stretch, withWall ? 'step' : inside(stretch) ? 'facing' : 'always');
    for (const opening of openings) {
      if (!stretch.against.includes(opening.wallId) || opening.head === null) continue;
      const seen = bared(stretch, opening);
      if (seen) add(seen, 'through');
    }
  }
  for (const wall of walls) {
    const drawn = openings.filter((opening) => opening.head !== null && opening.polygon.length);
    const height = top.get(wall.id);
    const through = drawn.filter(({ sill, head }) => sill < height && head >= height - NEAR);
    const isOwn = own(wall.id);
    if (wall.height !== null && wall.polygons.length)
      parts.push({
        kind: 'wall_top',
        wallId: wall.id,
        shows: { when: 'wall' },
        surfaces: [
          {
            tone: 'wall_top',
            own: isOwn,
            shade: 0,
            positions: flat(
              without(
                wall.polygons,
                through.map(({ polygon }) => polygon)
              ),
              height
            ),
          },
        ],
        lines: [],
      });
    const beside = [...wall.roomIds].filter((id) => level.has(id)).map((id) => level.get(id));
    const ground = beside.length ? Math.min(...beside) : 0;
    if (wall.polygons.length)
      parts.push({
        kind: 'wall_footprint',
        wallId: wall.id,
        shows: { when: 'no_wall' },
        surfaces: [
          {
            tone: 'footprint',
            own: isOwn,
            shade: 0,
            positions: flat(
              without(
                wall.polygons,
                drawn.map(({ polygon }) => polygon)
              ),
              ground + LIFT
            ),
          },
        ],
        lines: [],
      });
    for (const beam of wall.beams)
      if (beam.bottom !== null && standsOut(beam))
        parts.push({
          kind: 'wall_beam',
          wallId: wall.id,
          elementId: beam.id,
          shows: { when: 'wall' },
          ...solidShapes({ ...beam, polygon: beamBody(beam) }, 'beam', own(beam.id)),
        });
  }
  for (const opening of openings) {
    const height = top.get(opening.wallId);
    if (opening.head === null || opening.sill >= height - NEAR) continue;
    parts.push({
      kind: opening.kind,
      wallId: opening.wallId,
      openingId: opening.id,
      shows: { when: 'opening' },
      ...openingShapes(opening, height, own(opening.id)),
    });
  }
  return { parts, top };
}

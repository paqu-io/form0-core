import { roomHeights } from '../front-view.js';
import { structureTops } from '../front-view-structure.js';
import { floorFacts, roomLevel, without } from './floor-facts.js';
import { NEAR } from './wall-stretches.js';
import { wallParts } from './wall-parts.js';
import { solidShapes, structureOf } from './structure.js';
import { flat, line, plate } from './shapes.js';
import { labelsOf } from './labels.js';
import { openingAngle, subjectOf } from './subject.js';

/**
 * The 3D view of a room or a whole floor (Plan | Front | 3D, decided 2026-12-13 and 2026-12-24):
 * what a host hands to its graphics library, the same on the web and on a phone. Display only,
 * nothing stored. Metres, `[x, up, y]` (`shapes.js`), levels from the storey's floor. Given:
 *
 * - `parts`: what is drawn, each with its `kind`, the ids of what it is, when it shows
 *   (`shown-parts.js`), its `surfaces` (triangles) and `lines` (pairs of points), each in a `tone`
 *   the host gives a colour, `shade` how dark, `own` when it is what the entry is about;
 * - `labels`: the rooms' names, the walls and columns of unknown height, the entry's element;
 * - `notDrawn`: doors, windows and beams left out until their heights are known, as in Front;
 * - `bounds` and `start`, for the camera to fit and the angle it opens at (`camera.js`).
 *
 * A wall of unknown height is drawn by Front's rule, without a top, in dashes. In a room's view
 * the other rooms show as their footprint on the ground.
 */

const outlineOf = (vertices, level) =>
  vertices.flatMap((point, index) =>
    line(point, level, vertices[(index + 1) % vertices.length], level)
  );

/**
 * The floor levels of the rooms shown, and what a wall of unknown height is drawn to among them:
 * Front's rule, in a raised room from its own floor (walls stand on the storey's).
 */
function levelsOf(floor, rooms) {
  const walls = new Map((floor.walls || []).map((wall) => [wall.id, wall]));
  const level = new Map(rooms.map((room) => [room.id, roomLevel(floor, room)]));
  const inRoom = (room) => Math.max(1, ...structureTops(room).map((top) => top + 0.5));
  return {
    level,
    unknown: Math.max(
      ...rooms.map((room) =>
        Math.max(roomHeights(room, walls).unknown, level.get(room.id) + inRoom(room))
      )
    ),
  };
}

/** The ground: each room's floor at its level, the doorways' between them. */
function floorParts(rooms, openings, level) {
  const surface = (positions) => [{ tone: 'floor', own: false, shade: 0, positions }];
  const doorways = openings.filter(
    (opening) => opening.head !== null && opening.sill < NEAR && opening.polygon.length
  );
  return [
    ...rooms.map((room) => ({
      kind: 'floor',
      roomId: room.id,
      shows: { when: 'always' },
      surfaces: surface(plate(room.vertices, level.get(room.id))),
      lines: [],
    })),
    ...doorways.map((opening) => ({
      kind: 'doorway',
      wallId: opening.wallId,
      openingId: opening.id,
      shows: { when: 'always' },
      surfaces: surface(plate(opening.polygon, 0)),
      lines: [],
    })),
  ];
}

/** The rest of the floor under a room's view: the other walls' footprints, the rooms' outlines. */
function aroundParts(floor, facts, rooms, walls) {
  const others = facts.walls.filter((wall) => !walls.includes(wall));
  const holes = facts.openings.map((opening) => opening.polygon).filter((p) => p.length);
  const outlines = floor.rooms.filter((room) => !rooms.includes(room));
  if (!others.length && !outlines.length) return [];
  return [
    {
      kind: 'around',
      shows: { when: 'always' },
      surfaces: [
        {
          tone: 'around',
          own: false,
          shade: 0,
          positions: flat(
            others.flatMap((wall) => without(wall.polygons, holes)),
            0
          ),
        },
      ],
      lines: [
        {
          tone: 'around',
          own: false,
          positions: outlines.flatMap((room) => outlineOf(room.vertices, 0)),
        },
      ],
    },
  ];
}

function boundsOf(points, levels) {
  const [xs, ys] = [points.map((point) => point.x), points.map((point) => point.y)];
  return {
    min: [Math.min(...xs), Math.min(...levels), Math.min(...ys)],
    max: [Math.max(...xs), Math.max(...levels), Math.max(...ys)],
  };
}

/**
 * @param {object} floor the plan's floor
 * @param {{ roomId?: string | null, subjectId?: string | null, closed?: boolean }} [options]
 *   `roomId`: that room, else the whole floor; `subjectId`: the element an entry is about, by the
 *   canvas's subject id; `closed`: with the walls' outside faces, for a floor seen as a solid
 *   (`storeys.js`)
 * @returns {object | null} null when there is no such room, or no room at all
 */
export function buildingPlan3dView(
  floor,
  { roomId = null, subjectId = null, closed = false } = {}
) {
  const rooms = (floor?.rooms || []).filter((room) => roomId === null || room.id === roomId);
  if (!rooms.length) return null;
  const subject = subjectOf(floor, subjectId);
  const own = (id) => subject !== null && id === subject.id;
  const facts = floorFacts(floor);
  const levels = levelsOf(floor, rooms);
  const walls = facts.walls.filter((wall) => rooms.some((room) => wall.roomIds.has(room.id)));
  const openings = facts.openings.filter((opening) =>
    walls.some((wall) => wall.id === opening.wallId)
  );
  const { parts, top } = wallParts({ walls, openings }, floor, levels, own, closed);

  const structure = rooms.flatMap((room) => {
    const known = walls.filter((wall) => wall.roomIds.has(room.id) && wall.height !== null);
    const tallest = known.length ? Math.max(...known.map((wall) => wall.height)) : levels.unknown;
    return structureOf(floor, room, tallest).map((element) => ({ ...element, roomId: room.id }));
  });
  for (const element of structure)
    if (element.bottom !== null)
      parts.push({
        kind: element.kind,
        elementId: element.id,
        roomId: element.roomId,
        shows: { when: 'always' },
        ...solidShapes(element, element.kind === 'column' ? 'column' : 'beam', own(element.id)),
      });

  const beams = walls.flatMap((wall) =>
    wall.beams.filter((beam) => !(beam.band === 'ring' && wall.height === null))
  );
  const missing = [
    ...openings.filter((opening) => opening.head === null),
    ...beams.filter((beam) => beam.bottom === null).map((beam) => ({ ...beam, kind: 'wall_beam' })),
    ...structure.filter((element) => element.bottom === null),
  ];
  const bodies = [
    ...rooms.flatMap((room) => room.vertices),
    ...walls.flatMap((wall) => wall.polygons.flat()),
  ];
  const faces = parts.filter((part) => part.kind === 'wall' && part.shows.when === 'facing');
  return {
    floorId: floor.id,
    roomIds: rooms.map((room) => room.id),
    parts: [
      ...floorParts(rooms, openings, levels.level),
      ...aroundParts(floor, facts, rooms, walls),
      ...parts,
    ],
    labels: labelsOf({ rooms, walls, openings, structure, faces, top, subject, levels }),
    notDrawn: missing.map(({ id, kind, name }) => ({ id, kind, name })),
    bounds: boundsOf(bodies, [
      0,
      ...levels.level.values(),
      ...top.values(),
      ...structure.map((element) => element.top ?? 0),
    ]),
    start: openingAngle(subject, faces),
  };
}

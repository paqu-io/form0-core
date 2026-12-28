import { cleanLength as clean, distance, polygonArea, roomBounds, samePoint } from '../geometry.js';
import { freeWallBendCorners, freeWallCutPoints } from '../free-wall-lines.js';
import { buildingPlanFaceSegments } from '../model.js';
import { offsetSeenFrom } from '../opening-sides.js';
import { buildingPlanProblems } from '../plan-problems.js';
import { bandOf } from '../band-rows.js';
import { ownRows, rowView } from './own-rows.js';
import { roomPart, sayRoomName } from '../room-names.js';
import { buildingPlanFloorTitle } from '../row-title.js';
import { nameOf, spanOf } from '../wall-children.js';

/**
 * The plan as the commands show it: `inspect`'s answer, and what an edit's changes are read from
 * (`plan-changes.js`). Metres, y down, plain data. Ids are the canvas's (`canvas-snapshot.js`), so
 * an element selected on the plan and one named in a command are the same; a door or window is
 * listed once, with the id each room sees it by in `sides`.
 */

const EPSILON = 1e-6;
const point = ({ x, y }) => ({ x: clean(x), y: clean(y) });
/** A free wall is kept by its face, so its middle line is worked out, a billionth of a metre off. */
const micron = ({ x, y }) => point({ x: Math.round(x * 1e6) / 1e6, y: Math.round(y * 1e6) / 1e6 });

function roomView(floor, room, t) {
  const bounds = roomBounds(room);
  return {
    id: room.id,
    name: sayRoomName(roomPart(room, floor.rooms), t),
    x: clean(bounds.x),
    y: clean(bounds.y),
    width: clean(bounds.width),
    height: clean(bounds.height),
    area: clean(Math.abs(polygonArea(room.vertices))),
    corners: room.vertices.map(point),
  };
}

/** A wall of the room's outline, or one that stands inside the room. */
export const wallKind = ({ freePath }) => (freePath ? 'free_wall' : 'wall');

/**
 * Where a free wall is split, by the split's id: where the middle lines of its two parts meet, as
 * the canvas has it. Bent there, neither part's own line reaches that far.
 */
function freeWallCuts(floor, room) {
  const bends = new Map(freeWallBendCorners(floor, room).map((bend) => [bend.cutId, bend.point]));
  const onLine = freeWallCutPoints(floor, room);
  return (place) => bends.get(place.editingCutId) ?? onLine.get(place.id) ?? place;
}

const wallParts = (floor, room, face) =>
  face.freePath
    ? floor.walls.find((entry) => entry.id === face.wallId).segments
    : buildingPlanFaceSegments(floor, room, face).map((part) =>
        part.direction > 0 ? part : { ...part, start: part.end, end: part.start }
      );

/** A wall's ends as `room` sees it, left to right; a free wall's middle line, start to end. */
export function wallEnds(floor, room, face) {
  const parts = wallParts(floor, room, face);
  const ends = [parts[0].start, parts.at(-1).end].map(point);
  if (face.freePath) {
    const cutAt = freeWallCuts(floor, room);
    const places = [face.freePath[0], face.freePath.at(-1)];
    return ends
      .map((end, index) => (places[index].editingCutId ? cutAt(places[index]) : end))
      .map(micron);
  }
  // The outline's way round, turned to left to right for a room given anticlockwise.
  return polygonArea(room.vertices) > 0 ? ends : ends.reverse();
}

function wallView(floor, room, face) {
  const wall = floor.walls.find((entry) => entry.id === face.wallId);
  const parts = wallParts(floor, room, face);
  const [start, end] = wallEnds(floor, room, face);
  const thickness = wall.properties?.wall_thickness;
  return {
    id: face.id,
    name: wall.values?.wall_label || wall.autoLabel || '',
    room: room.id,
    start: micron(start),
    end: micron(end),
    length: clean(parts.reduce((sum, part) => sum + distance(part.start, part.end), 0)),
    thickness: thickness == null ? null : clean(thickness),
    height: wall.properties?.wall_height ?? null,
    sharedWith: floor.rooms
      .filter((other) => other !== room && other.faces.some((entry) => entry.wallId === wall.id))
      .map((other) => other.id),
    ...(face.freePath ? { free: true } : {}),
  };
}

/** Whether a face covers an opening, or some of a beam (a band runs the length of its wall). */
const faceHolds = (face, child) =>
  face.bindings.some(({ segmentId, interval: [from, to] }) => {
    if (segmentId !== child.segmentId) return false;
    const end = child.offset + spanOf(child);
    return child.type === 'beam'
      ? Math.min(end, to) - Math.max(child.offset, from) > EPSILON
      : child.offset >= from - EPSILON && end <= to + EPSILON;
  });

/** The id a room sees a door, window or wall beam by, on its wall. */
export const openingIdFrom = (faceId, openingId) => `${faceId}:${openingId}`;

/** Each room that sees it, with the face it sees it on. */
export const openingSides = (floor, wall, child) =>
  floor.rooms.flatMap((room) =>
    room.faces
      .filter((face) => face.wallId === wall.id && faceHolds(face, child))
      .map((face) => ({ room, face }))
  );

const sidesView = (floor, wall, child) =>
  openingSides(floor, wall, child).map(({ room, face }) => ({
    id: openingIdFrom(face.id, child.id),
    room: room.id,
    wall: face.id,
    offset: clean(offsetSeenFrom(face, { ...child, width: spanOf(child) }, wall.segments)),
    // From its start, not from a left end.
    ...(face.freePath ? { free: true } : {}),
  }));

const openingView = (floor, wall, opening) => ({
  id: opening.id,
  name: opening.values?.[`${opening.type}_label`] || '',
  width: opening.width,
  height: opening.height,
  ...(opening.type === 'window' ? { sill: opening.sillHeight } : {}),
  sides: sidesView(floor, wall, opening),
});

/** A beam on a wall, or a wall's ring beam, lintel or sill band (`band`). */
const wallBeamView = (floor, wall, beam) => ({
  id: beam.id,
  name: beam.values?.wall_beam_label || nameOf(beam),
  ...(bandOf(beam) ? { band: bandOf(beam) } : {}),
  length: beam.length,
  width: beam.width ?? null,
  depth: beam.depth ?? null,
  underside: beam.underside ?? null,
  sides: sidesView(floor, wall, beam),
});

/** Where walls were split, by the split's id, once for each room it is seen in. */
function cutViews(floor) {
  const cuts = new Map();
  const add = (room, id, place) => {
    const places = cuts.get(id) || [];
    // Both parts of a free wall end there.
    if (places.some((other) => other.room === room.id && samePoint(other, place))) return;
    cuts.set(id, [...places, { room: room.id, ...place }]);
  };
  for (const room of floor.rooms) {
    for (const place of room.vertices)
      if (place.editingCutId) add(room, place.editingCutId, point(place));
    const cutAt = freeWallCuts(floor, room);
    for (const place of room.faces.flatMap((face) => face.freePath || []))
      if (place.editingCutId) add(room, place.editingCutId, micron(cutAt(place)));
  }
  return [...cuts].map(([id, places]) => ({ id, places }));
}

const inRooms = (floor, list, view) =>
  floor.rooms.flatMap((room) =>
    (room[list] || []).map((item) => ({ id: item.id, room: room.id, ...view(item) }))
  );

/** A floor by itself, as a list of floors shows it. */
export function floorSummary(floor, index) {
  return {
    id: floor.id,
    name: buildingPlanFloorTitle((name) => floor.values[name]) || `F#${index + 1}`,
    elevation: floor.values.floor_elevation ?? null,
    clearHeight: floor.values.floor_structural_clear_height ?? null,
    roomCount: floor.rooms.length,
  };
}

/**
 * A floor with all its elements, and the rows of the authors' own lists (`rows`), if it has any.
 * @param {object} floor the plan's floor
 * @param {number} index its place in the plan
 * @param {(text: string) => string} t the plan's language (room names chosen from the list)
 */
export function floorView(floor, index, t) {
  const onWalls = (list, view) =>
    floor.walls.flatMap((wall) => (wall[list] || []).map((child) => view(floor, wall, child)));
  const rows = ownRows(floor).map(rowView);
  return {
    ...floorSummary(floor, index),
    rooms: floor.rooms.map((room) => roomView(floor, room, t)),
    walls: floor.rooms.flatMap((room) => room.faces.map((face) => wallView(floor, room, face))),
    doors: onWalls('doors', openingView),
    windows: onWalls('windows', openingView),
    wallBeams: onWalls('beams', wallBeamView),
    columns: inRooms(floor, 'columns', ({ values, position, width, height }) => ({
      name: values?.column_label || '',
      position: position && point(position),
      width,
      depth: height,
    })),
    beams: inRooms(floor, 'beams', ({ values, start, end, width, height }) => ({
      name: values?.beam_label || '',
      start: start && point(start),
      end: end && point(end),
      length: start && end ? clean(distance(start, end)) : null,
      width,
      depth: height,
    })),
    cuts: cutViews(floor),
    ...(rows.length ? { rows } : {}),
  };
}

/**
 * A floor's rooms without their corners, how many there are of everything else, and how many
 * problems to fix before it is saved.
 */
export function floorOutline(floor, index, t) {
  const view = floorView(floor, index, t);
  const { rooms, ...lists } = view;
  return {
    ...floorSummary(floor, index),
    rooms: rooms.map(({ corners, ...room }) => room),
    counts: Object.fromEntries(
      Object.keys(VIEW_KINDS)
        .filter((list) => list in lists)
        .map((list) => [list, lists[list].length])
    ),
    problems: buildingPlanProblems(floor).length,
  };
}

/** The lists of `floorView`, and the kind of what each holds. */
export const VIEW_KINDS = Object.freeze({
  rooms: 'room',
  walls: 'wall',
  doors: 'door',
  windows: 'window',
  wallBeams: 'wall_beam',
  columns: 'column',
  beams: 'beam',
  cuts: 'cut',
  rows: 'row',
});

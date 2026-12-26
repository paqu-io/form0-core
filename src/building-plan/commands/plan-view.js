import { cleanLength as clean, distance, polygonArea, roomBounds } from '../geometry.js';
import { buildingPlanFaceSegments } from '../model.js';
import { offsetSeenFrom } from '../opening-sides.js';
import { roomPart, sayRoomName } from '../room-names.js';
import { buildingPlanFloorTitle } from '../row-title.js';

/**
 * The plan as the commands show it: `inspect`'s answer, and what an edit's changes are read from
 * (`plan-changes.js`). Metres, y down, plain data. Ids are the canvas's (`canvas-snapshot.js`), so
 * an element selected on the plan and one named in a command are the same; a door or window is
 * listed once, with the id each room sees it by in `sides`.
 */

const EPSILON = 1e-6;
const point = ({ x, y }) => ({ x: clean(x), y: clean(y) });

function roomView(floor, room, t) {
  const bounds = roomBounds(room);
  return {
    id: room.id,
    name: sayRoomName(roomPart(room, floor.rooms), t),
    corners: room.vertices.map(point),
    width: clean(bounds.width),
    height: clean(bounds.height),
    area: clean(Math.abs(polygonArea(room.vertices))),
  };
}

/** A wall as `room` sees it, left to right; a free wall by its centreline, as the canvas's. */
function wallView(floor, room, face) {
  const wall = floor.walls.find((entry) => entry.id === face.wallId);
  const parts = face.freePath
    ? wall.segments
    : buildingPlanFaceSegments(floor, room, face).map((part) =>
        part.direction > 0 ? part : { ...part, start: part.end, end: part.start }
      );
  return {
    id: face.id,
    name: wall.values?.wall_label || wall.autoLabel || '',
    room: room.id,
    start: point(parts[0].start),
    end: point(parts.at(-1).end),
    length: clean(parts.reduce((sum, part) => sum + distance(part.start, part.end), 0)),
    thickness: wall.properties?.wall_thickness ?? null,
    height: wall.properties?.wall_height ?? null,
    sharedWith: floor.rooms
      .filter((other) => other !== room && other.faces.some((entry) => entry.wallId === wall.id))
      .map((other) => other.id),
    ...(face.freePath ? { free: true } : {}),
  };
}

const faceHolds = (face, opening) =>
  face.bindings.some(
    ({ segmentId, interval }) =>
      segmentId === opening.segmentId &&
      opening.offset >= interval[0] - EPSILON &&
      opening.offset + opening.width <= interval[1] + EPSILON
  );

/** The id a room sees a door or window by, on its wall. */
export const openingIdFrom = (faceId, openingId) => `${faceId}:${openingId}`;

function openingView(floor, wall, opening) {
  return {
    id: opening.id,
    name: opening.values?.[`${opening.type}_label`] || '',
    width: opening.width,
    height: opening.height,
    ...(opening.type === 'window' ? { sill: opening.sillHeight } : {}),
    sides: floor.rooms.flatMap((room) =>
      room.faces
        .filter((face) => face.wallId === wall.id && faceHolds(face, opening))
        .map((face) => ({
          id: openingIdFrom(face.id, opening.id),
          room: room.id,
          wall: face.id,
          offset: clean(offsetSeenFrom(face, opening, wall.segments)),
        }))
    ),
  };
}

/** Where walls were split, by the split's id, once for each room it is seen in. */
function cutViews(floor) {
  const cuts = new Map();
  for (const room of floor.rooms)
    for (const place of [...room.vertices, ...room.faces.flatMap((face) => face.freePath || [])]) {
      if (!place.editingCutId) continue;
      const places = cuts.get(place.editingCutId) || [];
      cuts.set(place.editingCutId, [...places, { room: room.id, ...point(place) }]);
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
 * A floor with all its elements.
 * @param {object} floor the plan's floor
 * @param {number} index its place in the plan
 * @param {(text: string) => string} t the plan's language (room names chosen from the list)
 */
export function floorView(floor, index, t) {
  const openings = (list) =>
    floor.walls.flatMap((wall) => wall[list].map((opening) => openingView(floor, wall, opening)));
  return {
    ...floorSummary(floor, index),
    rooms: floor.rooms.map((room) => roomView(floor, room, t)),
    walls: floor.rooms.flatMap((room) => room.faces.map((face) => wallView(floor, room, face))),
    doors: openings('doors'),
    windows: openings('windows'),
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
      width,
      depth: height,
    })),
    cuts: cutViews(floor),
  };
}

/** The lists of `floorView`, and the kind of what each holds. */
export const VIEW_KINDS = Object.freeze({
  rooms: 'room',
  walls: 'wall',
  doors: 'door',
  windows: 'window',
  columns: 'column',
  beams: 'beam',
  cuts: 'cut',
});

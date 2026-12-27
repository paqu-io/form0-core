import { at, pointInPolygon, segmentFrame } from '../geometry.js';
import { buildingPlanFaceSegments, buildingPlanSegmentThickness } from '../model.js';
import { wallKind } from './plan-view.js';
import { createDrawingMarks } from './drawing-marks.js';
import { createTextGrid, scaleFor } from './text-grid.js';

/** What isn't a room's own wall, by the character it is drawn with. */
const SYMBOLS = { door: 'D', window: '=', free_wall: '%', column: '@', beam: '~' };

/** Where along a wall its label is tried, the middle first. */
const ALONG = [1 / 2, 2 / 5, 3 / 5, 1 / 3, 2 / 3, 1 / 4, 3 / 4, 1 / 6, 5 / 6];

const between = (a, b, part) => ({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part });
const sizeOf = ({ start, end }) => Math.hypot(end.x - start.x, end.y - start.y);
const middle = (points) => ({
  x: points.reduce((sum, { x }) => sum + x, 0) / points.length,
  y: points.reduce((sum, { y }) => sum + y, 0) / points.length,
});

/** A wall as its room has it: the lines of its face, and the doors and windows on them. */
function wallShape(floor, room, face) {
  const wall = floor.walls.find(({ id }) => id === face.wallId);
  const parts = buildingPlanFaceSegments(floor, room, face);
  const openings = parts.flatMap(({ segmentId, side, interval: [from, to] }) => {
    const segment = wall.segments.find(({ id }) => id === segmentId);
    const frame = segmentFrame(segment.start, segment.end);
    const half = (buildingPlanSegmentThickness(wall, segment) ?? 0) / 2;
    const isHere = (opening) =>
      opening.segmentId === segmentId &&
      opening.offset < to &&
      opening.offset + opening.width > from;
    const placed = (kind) => (opening) => ({
      kind,
      id: opening.id,
      start: at(frame, opening.offset, face.freePath ? 0 : side * half),
      end: at(frame, opening.offset + opening.width, face.freePath ? 0 : side * half),
    });
    return [
      ...wall.doors.filter(isHere).map(placed('door')),
      ...wall.windows.filter(isHere).map(placed('window')),
    ];
  });
  // A free wall has two sides, one line.
  const lines = face.freePath ? wall.segments : parts;
  return { kind: wallKind(face), id: face.id, room, lines, openings };
}

/** Cells for a label beside a line, on the side of its room first, the nearest first. */
function beside(grid, places, length, room) {
  return places.flatMap((place) => {
    const { column, line } = grid.cellAt(place);
    const around = [
      { column: column + 1, line },
      { column: column - length, line },
      { column: column - Math.floor(length / 2), line: line + 1 },
      { column: column - Math.floor(length / 2), line: line - 1 },
      { column: column + 2, line },
      { column: column - length - 1, line },
    ];
    const isInside = (cell) =>
      [cell, { ...cell, column: cell.column + length - 1 }].every((one) =>
        pointInPolygon(grid.placeOf(one), room.vertices)
      );
    return around.filter(isInside);
  });
}

/** Cells for a room's name: where its floor is empty, nearest to its middle. */
function insideRoom(grid, room, length) {
  const corners = room.vertices.map(grid.cellAt);
  const [columns, lines] = ['column', 'line'].map((name) => corners.map((corner) => corner[name]));
  const centre = grid.cellAt(middle(room.vertices));
  const found = [];
  for (let line = Math.min(...lines); line <= Math.max(...lines); line += 1)
    for (let column = Math.min(...columns); column <= Math.max(...columns); column += 1) {
      const isInside = [0, length - 1].every((more) =>
        pointInPolygon(grid.placeOf({ column: column + more, line }), room.vertices)
      );
      const off = Math.abs(column + (length - 1) / 2 - centre.column) / 2;
      if (isInside) found.push({ column, line, away: off + Math.abs(line - centre.line) });
    }
  return found.sort((a, b) => a.away - b.away);
}

/**
 * A floor from above, or one of its rooms, in characters: `-` and `|` walls with `+` corners, `D`
 * doors, `=` windows, `%` free walls, `@` columns, `~` beams; each with its mark, and rooms with
 * their name.
 * @param {object} floor the plan's
 * @param {object[]} rooms those to draw
 * @param {object} options
 * @param {number} options.columns how many characters fit in a line
 * @param {Function} options.labelOf `createDrawingMarks`'
 * @returns {{ text: string, scale: number, symbols: object, marks: object[], unmarked?: object[] }}
 */
export function drawFloor(floor, rooms, { columns, labelOf }) {
  const corners = rooms.flatMap(({ vertices }) => vertices);
  const [left, top] = [
    Math.min(...corners.map(({ x }) => x)),
    Math.min(...corners.map(({ y }) => y)),
  ];
  const place = {
    left,
    top,
    width: Math.max(...corners.map(({ x }) => x)) - left,
    height: Math.max(...corners.map(({ y }) => y)) - top,
  };
  const scale = scaleFor(place, columns);
  const grid = createTextGrid(place, scale);
  const walls = rooms.flatMap((room) => room.faces.map((face) => wallShape(floor, room, face)));
  const openings = walls.flatMap(({ room, openings: all }) => all.map((one) => ({ ...one, room })));
  const standing = (list, isPlaced) =>
    rooms.flatMap((room) => (room[list] || []).filter(isPlaced).map((one) => ({ ...one, room })));
  const posts = standing('columns', ({ position }) => position);
  const beams = standing('beams', ({ start, end }) => start && end);

  for (const { id, lines, kind } of walls)
    for (const { start, end } of lines) grid.line(start, end, id, SYMBOLS[kind]);
  for (const corner of corners) grid.point(corner, '+', 'corner');
  for (const { kind, id, start, end } of openings) grid.line(start, end, id, SYMBOLS[kind]);
  for (const { id, position, width = 0, height = 0 } of posts) {
    const [across, down] = [width / 2, height / 2];
    const from = { x: position.x - across, y: position.y - down };
    grid.fill(from, { x: position.x + across, y: position.y + down }, id, SYMBOLS.column);
  }
  for (const { id, start, end } of beams)
    grid.line(start, end, id, SYMBOLS.beam, { onlyFree: true });

  const all = (kind, list) => list.map(({ id }) => ({ kind, id }));
  const entries = [
    ...all('room', rooms),
    ...walls,
    ...openings,
    ...all('column', posts),
    ...all('beam', beams),
  ];
  const marks = createDrawingMarks(grid, entries, labelOf);
  /** On the line itself, then beside it. */
  const onLine = (places, length) =>
    places
      .map(grid.cellAt)
      .map(({ column, line }) => ({ column: column - Math.floor(length / 2), line }));
  // The smallest first: they have the fewest places for a mark.
  for (const { id, start, end, room } of openings) {
    const places = [1 / 2, 1 / 4, 3 / 4].map((part) => between(start, end, part));
    marks.write(
      id,
      (length) => [...onLine(places.slice(0, 1), length), ...beside(grid, places, length, room)],
      { over: 'D=' }
    );
  }
  for (const { id, position, room } of posts)
    marks.write(id, (length) => beside(grid, [position], length, room));
  for (const { id, start, end, room } of beams) {
    const places = ALONG.map((part) => between(start, end, part));
    marks.write(
      id,
      (length) => [...onLine(places, length), ...beside(grid, places, length, room)],
      { over: '~' }
    );
  }
  for (const { id, lines, room, kind } of walls) {
    const [{ start, end }] = [...lines].sort((a, b) => sizeOf(b) - sizeOf(a));
    const places = ALONG.map((part) => between(start, end, part));
    marks.write(
      id,
      (length) => [
        ...(kind === 'wall' ? onLine(places, length) : []),
        ...beside(grid, places, length, room),
      ],
      { over: '-' }
    );
  }
  for (const room of rooms)
    marks.write(room.id, (length) => insideRoom(grid, room, length), { named: true });

  const drawn = new Set(entries.map(({ kind }) => kind));
  const symbols = Object.fromEntries(Object.entries(SYMBOLS).filter(([kind]) => drawn.has(kind)));
  return { text: grid.text(), scale, symbols, ...marks.all() };
}

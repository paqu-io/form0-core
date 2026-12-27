import { buildingPlanFrontView } from '../front-view.js';
import { createDrawingMarks } from './drawing-marks.js';
import { createTextGrid, scaleFor } from './text-grid.js';

/** What stands against the wall or runs along it, by the list of the front view it is in. */
const FILLED = [
  ['beams', 'wall_beam', '~'],
  ['roomBeams', 'beam', '~'],
  ['freeWalls', 'free_wall', '%'],
  ['columns', 'column', '@'],
];

/**
 * A wall from inside its room, left to right, in characters: the whole side it is on, `|` where one
 * wall ends and the next begins; its doors and windows as boxes, `~` beams, `@` columns and `%` free
 * walls against it. The floor is the last line.
 * @param {object} floor the plan's
 * @param {string} faceId the wall, as its room has it
 * @param {{ columns: number, labelOf: Function }} options as `drawFloor`'s
 * @returns {{ text: string, scale: number, symbols: object, marks: object[], unmarked?: object[] }}
 */
export function drawFront(floor, faceId, { columns, labelOf }) {
  const view = buildingPlanFrontView(floor, faceId);
  const things = FILLED.flatMap(([list, kind, character]) =>
    view[list].map((one) => ({ ...one, kind, character, id: one.rowId ?? one.subjectId }))
  );
  const openings = view.openings.map((one) => ({ ...one, id: one.subjectId }));
  const height = Math.max(
    ...view.pieces.map(({ drawnHeight }) => drawnHeight),
    ...[...things, ...openings].map(({ top }) => top)
  );
  const place = { left: 0, top: 0, width: view.length, height };
  const scale = scaleFor(place, columns);
  const grid = createTextGrid(place, scale);
  // From the floor up, where the grid goes down.
  const box = ({ from, to, bottom, top }) => [
    { x: from, y: height - top },
    { x: to, y: height - bottom },
  ];
  function outline(shape, owner) {
    const [{ x: left, y: top }, { x: right, y: bottom }] = box(shape);
    const corners = [
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
      { x: left, y: bottom },
    ];
    corners.forEach((corner, index) => grid.line(corner, corners[(index + 1) % 4], owner));
    for (const corner of corners) grid.point(corner, '+', owner);
  }
  /** Cells in the middle of its top or of itself, or as near as there is room. */
  const within = (shape) => (length, isNamed) => {
    const [from, to] = box(shape).map(grid.cellAt);
    const column = Math.round((from.column + to.column - length + 1) / 2);
    const candidates = [];
    for (let line = from.line; line <= to.line; line += 1)
      for (const off of [0, -4, 4, -8, 8, -12, 12]) {
        const start = column + off;
        if (start >= from.column && start + length - 1 <= to.column)
          candidates.push({ column: start, line });
      }
    if (isNamed) return candidates;
    // Narrower than its mark: beside it.
    const middle = Math.round((from.line + to.line) / 2);
    return [
      ...candidates,
      { column: to.column + 1, line: middle },
      { column: from.column - length, line: middle },
    ];
  };

  const walls = view.pieces.map((piece) => ({
    ...piece,
    kind: view.freeWall ? 'free_wall' : 'wall',
    id: piece.faceId,
    bottom: 0,
    top: piece.drawnHeight,
  }));
  for (const wall of walls) outline(wall, wall.id);
  for (const { character, id, ...shape } of things) grid.fill(...box(shape), id, character);
  for (const opening of openings) outline(opening, opening.id);

  const marks = createDrawingMarks(grid, [...walls, ...openings, ...things], labelOf);
  for (const opening of openings)
    marks.write(opening.id, within(opening), { over: '-', named: true });
  for (const thing of things) marks.write(thing.id, within(thing), { over: thing.character });
  for (const wall of walls) marks.write(wall.id, within(wall), { over: '-' });
  const symbols = Object.fromEntries(things.map(({ kind, character }) => [kind, character]));
  return { text: grid.text(), scale, symbols, ...marks.all() };
}

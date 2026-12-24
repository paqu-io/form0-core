import { add, multiply, polygonArea } from '../geometry.js';
import { triangles } from '../footprints.js';
import { lifted } from './shapes.js';

/**
 * The names over a 3D view: points in it, their words the host's to draw as ordinary text.
 *
 * - `room`: its name (none when it has none), in the middle of its floor; among several rooms, over
 *   that point as high as its walls, where no wall in front stands between it and the eye: on the
 *   floor, a back room's name would show on the wall of the room before it;
 * - `height_unknown`: a wall or column drawn without a top, over it;
 * - `subject`: the element the entry is about, over it.
 */

const middleOf = (points) =>
  multiply(
    points.reduce((sum, point) => add(sum, point), { x: 0, y: 0 }),
    1 / points.length
  );

/** The middle of an outline's surface. */
function centreOf(vertices) {
  let [sum, size] = [{ x: 0, y: 0 }, 0];
  for (const triangle of triangles(vertices)) {
    const area = Math.abs(polygonArea(triangle));
    sum = add(sum, multiply(middleOf(triangle), area));
    size += area;
  }
  return multiply(sum, 1 / size);
}

/** A room name's words: chosen, or typed as other. */
export const choiceLabel = (value) =>
  typeof value === 'string'
    ? value
    : [...(value?.choice || []), ...(value?.other || [])]
        .map((entry) => entry.label ?? entry.value)
        .join(', ');

export function labelsOf({ rooms, walls, openings, structure, faces, top, subject, levels }) {
  const labels = rooms.flatMap((room) => {
    const text = choiceLabel(room.values?.room_name);
    const tops = walls.filter((wall) => wall.roomIds.has(room.id)).map((wall) => top.get(wall.id));
    const level = rooms.length > 1 && tops.length ? Math.max(...tops) : levels.level.get(room.id);
    const at = lifted(centreOf(room.vertices), level);
    return text ? [{ kind: 'room', id: room.id, text, at }] : [];
  });
  const over = (wall) => {
    const own = faces.filter((face) => face.wallId === wall.id);
    if (!own.length) return null;
    const widest = own.reduce((best, face) => (face.width > best.width ? face : best));
    return lifted(widest.shows.point, top.get(wall.id));
  };
  const columns = structure.filter((element) => element.kind === 'column');
  const tops = [
    ...walls.map((wall) => ({ ...wall, unknown: wall.height === null, at: over(wall) })),
    ...columns.map((column) => ({ ...column, at: lifted(middleOf(column.polygon), column.top) })),
  ];
  for (const { id, name, at, unknown } of tops)
    if (unknown && at) labels.push({ kind: 'height_unknown', id, text: name, at });
  if (!subject || labels.some((label) => label.id === subject.id)) return labels;
  const element =
    tops.find((entry) => entry.id === subject.id) ||
    openings
      .filter((opening) => opening.head !== null)
      .map((opening) => ({
        ...opening,
        at: lifted(middleOf(opening.points), Math.min(opening.head, top.get(opening.wallId))),
      }))
      .find((entry) => entry.id === subject.id) ||
    structure
      .filter((entry) => entry.top !== null)
      .map((entry) => ({ ...entry, at: lifted(middleOf(entry.polygon), entry.top) }))
      .find((entry) => entry.id === subject.id) ||
    walls
      .flatMap((wall) => wall.beams)
      .filter((beam) => beam.top !== null)
      .map((beam) => {
        const { start, tangent } = beam.frame;
        const middle = add(start, multiply(tangent, (beam.from + beam.to) / 2));
        return { ...beam, at: lifted(middle, beam.top) };
      })
      .find((entry) => entry.id === subject.id);
  if (element?.at)
    labels.push({ kind: 'subject', id: element.id, text: element.name, at: element.at });
  return labels;
}

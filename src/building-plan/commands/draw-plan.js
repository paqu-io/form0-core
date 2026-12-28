import { refusalError } from '../refusal-words.js';
import { drawFloor } from './draw-floor.js';
import { drawFront } from './draw-front.js';
import { findElement, findFloor } from './find-element.js';
import { VIEW_KINDS, floorView } from './plan-view.js';
import { sharedWallsIn } from './shared-walls.js';

/** As wide as a drawing can be when its host doesn't say. */
const COLUMNS = 100;

/**
 * `draw`: a floor or one of its rooms from above, or a wall from inside its room, as text. A person
 * and an AI get the same; marks are numbers, listed with the element each is, unless the host has
 * names of its own for them (the short ids of a terminal).
 * @param {{ element?: string }} command
 * @param {{ plan: object }} context
 * @param {(text: string) => string} t the plan's language
 * @param {{ columns?: number, markOf?: (entry: { kind: string, id: string }) => string }} [host]
 * @returns {{ drawing: object }} `of`: what is drawn; `text`; `scale`: the metres a character is
 *   wide and a line high; `symbols`: the characters in it that aren't walls, by kind; `marks`:
 *   `{ mark, name, kind, id }`; `unmarked`: those with no room for their mark;
 *   `sharedWalls`: each shared physical wall, with its rooms, thickness and room-facing side ids
 */
export function drawPlan({ element }, { plan }, t, { columns = COLUMNS, markOf } = {}) {
  const found =
    element == null
      ? { kind: 'floor', floor: findFloor(plan) }
      : findElement(plan, element, ['floor', 'room', 'wall', 'free_wall']);
  const { kind, floor, room, face } = found;
  if (!floor.rooms.length)
    throw refusalError('nothing_drawn', 'There is nothing to draw on this floor yet: add a room.');
  const view = floorView(floor, plan.floors.indexOf(floor), t);
  const names = new Map(
    Object.keys(VIEW_KINDS).flatMap((list) => (view[list] ?? []).map(({ id, name }) => [id, name]))
  );
  let count = 0;
  function labelOf(entry) {
    const name = names.get(entry.id) || '';
    if (markOf) return { mark: markOf(entry), name, title: `${name} ${markOf(entry)}` };
    count += 1;
    // `Room 1 (3)`: a name can end with a number too.
    return { mark: String(count), name, title: `${name} (${count})` };
  }
  const options = { columns, labelOf };
  const { scale, ...drawing } = face
    ? drawFront(floor, face.id, options)
    : drawFloor(floor, room ? [room] : floor.rooms, options);
  const id = element ?? floor.id;
  const of = { kind, id, name: kind === 'floor' ? view.name : names.get(id) || '' };
  return {
    drawing: {
      of,
      scale: { across: scale, down: 2 * scale },
      ...drawing,
      sharedWalls: sharedWallsIn(floor, view, { room, face }),
    },
  };
}

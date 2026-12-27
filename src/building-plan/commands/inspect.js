import { refusalError, said } from '../refusal-words.js';
import { getBuildingPlanProblems } from '../plan-problems.js';
import { answersPlace } from './answer-operations.js';
import { refuseArgument } from './command-arguments.js';
import { elementFields } from './element-fields.js';
import { findElement, findFloor } from './find-element.js';
import { VIEW_KINDS, floorOutline, floorSummary, floorView } from './plan-view.js';

const inRoom = (view, id) =>
  Object.fromEntries(
    ['walls', 'columns', 'beams'].map((list) => [
      list,
      view[list].filter(({ room }) => room === id),
    ])
  );

/** One element, with everything in a room or on a wall. */
function elementView(plan, id, t) {
  const { kind, floor, opening } = findElement(plan, id);
  const index = plan.floors.indexOf(floor);
  if (kind === 'floor') return { kind, ...floorSummary(floor, index) };
  const view = floorView(floor, index, t);
  // A free wall is one of the walls.
  const isWall = ['wall', 'free_wall'].includes(kind);
  const list = isWall ? 'walls' : Object.keys(VIEW_KINDS).find((name) => VIEW_KINDS[name] === kind);
  const element = view[list].find((entry) => entry.id === (opening?.id ?? id));
  const seenOn = (side) => side[isWall ? 'wall' : 'room'] === id;
  const inside =
    isWall || kind === 'room'
      ? {
          ...(kind === 'room' ? inRoom(view, id) : {}),
          doors: view.doors.filter((door) => door.sides.some(seenOn)),
          windows: view.windows.filter((window) => window.sides.some(seenOn)),
          wallBeams: view.wallBeams.filter((beam) => beam.sides.some(seenOn)),
        }
      : {};
  return { kind, floor: floor.id, ...element, ...inside };
}

/** Whether a problem is about an element: on it, or on a wall of a room or a wall it names. */
function concerns({ kind, room, face, opening }, { segmentId, elements }) {
  if (kind === 'floor') return true;
  if (opening) return elements.some(({ id }) => id === opening.id);
  const faces = { room: room?.faces, wall: [face], free_wall: [face] }[kind] || [];
  return faces.some(({ bindings }) => bindings.some((part) => part.segmentId === segmentId));
}

/**
 * What to fix before the plan is saved, though no edit was refused for it (`plan-problems.js`):
 * the whole plan's, or those of the floor or the element named.
 */
function problemsView(plan, { floor, element }, speech) {
  const named = element ?? floor;
  const about = named == null ? null : findElement(plan, named, element ? null : ['floor']);
  return (about ? [about.floor] : plan.floors).flatMap(({ id }) =>
    getBuildingPlanProblems(plan, id, speech)
      .filter((problem) => !about || concerns(about, problem))
      .map(({ code, message, wallName, elements }) => ({
        code,
        message,
        floor: id,
        wallName,
        elements: elements.map(({ type, id: elementId, name }) => ({
          kind: type === 'beam' ? 'wall_beam' : type,
          id: elementId,
          name,
        })),
      }))
  );
}

/**
 * What `inspect` reads, added to its answer: `floors`, `outline` (one floor's rooms, and how many
 * of the rest), `plan` (one floor with all its elements), `element`, `fields` (an element's, for
 * `set`), `problems` or `last` (the last command's answer, with every element it touched).
 */
export function inspectPlan({ what, floor, element, room }, context, t) {
  const { plan, last, speech } = context;
  if (room != null && what !== 'fields') throw refuseArgument('room');
  if (what === 'last') return { last };
  if (what === 'problems') return { problems: problemsView(plan, { floor, element }, speech) };
  if (what === 'floors') return { floors: plan.floors.map(floorSummary) };
  if (element == null && ['element', 'fields'].includes(what))
    throw refusalError(
      'missing_argument',
      said('This command needs {argument}.', { argument: 'element' }),
      { argument: 'element' }
    );
  if (what === 'fields')
    return { fields: elementFields(answersPlace({ element, room }, [], context), context, t) };
  if (element != null) return { element: elementView(plan, element, t) };
  const shown = findFloor(plan, floor);
  const [name, view] = what === 'plan' ? ['plan', floorView] : ['outline', floorOutline];
  return { [name]: view(shown, plan.floors.indexOf(shown), t) };
}

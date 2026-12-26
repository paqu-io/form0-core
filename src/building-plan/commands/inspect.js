import { refusalError, said } from '../refusal-words.js';
import { answersPlace } from './answer-operations.js';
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
  const list = Object.keys(VIEW_KINDS).find((name) => VIEW_KINDS[name] === kind);
  const element = view[list].find((entry) => entry.id === (opening?.id ?? id));
  const seenOn = (side) => side[kind] === id;
  const inside = ['room', 'wall'].includes(kind)
    ? {
        ...(kind === 'room' ? inRoom(view, id) : {}),
        doors: view.doors.filter((door) => door.sides.some(seenOn)),
        windows: view.windows.filter((window) => window.sides.some(seenOn)),
        wallBeams: view.wallBeams.filter((beam) => beam.sides.some(seenOn)),
      }
    : {};
  return { kind, floor: floor.id, ...element, ...inside };
}

/**
 * What `inspect` reads, added to its answer: `floors`, `outline` (one floor's rooms, and how many
 * of the rest), `plan` (one floor with all its elements), `element`, `fields` (an element's, for
 * `set`) or `last` (the last command's answer, with every element it touched).
 */
export function inspectPlan({ what, floor, element }, context, t) {
  const { plan, last } = context;
  if (what === 'last') return { last };
  if (what === 'floors') return { floors: plan.floors.map(floorSummary) };
  if (element == null && ['element', 'fields'].includes(what))
    throw refusalError(
      'missing_argument',
      said('This command needs {argument}.', { argument: 'element' }),
      { argument: 'element' }
    );
  if (what === 'fields')
    return { fields: elementFields(answersPlace(element, [], context), context, t) };
  if (element != null) return { element: elementView(plan, element, t) };
  const shown = findFloor(plan, floor);
  const [name, view] = what === 'plan' ? ['plan', floorView] : ['outline', floorOutline];
  return { [name]: view(shown, plan.floors.indexOf(shown), t) };
}

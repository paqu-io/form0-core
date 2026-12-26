import { findElement, findFloor } from './find-element.js';
import { VIEW_KINDS, floorSummary, floorView } from './plan-view.js';

/** One element, with the walls, doors and windows of a room or the doors and windows of a wall. */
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
        ...(kind === 'room' ? { walls: view.walls.filter((wall) => wall.room === id) } : {}),
        doors: view.doors.filter((door) => door.sides.some(seenOn)),
        windows: view.windows.filter((window) => window.sides.some(seenOn)),
      }
    : {};
  return { kind, floor: floor.id, ...element, ...inside };
}

/**
 * What `inspect` reads, added to its answer: `floors`, `plan` (one floor with all its elements)
 * or `element`.
 */
export function inspectPlan({ what, floor, element }, plan, t) {
  if (what === 'floors') return { floors: plan.floors.map(floorSummary) };
  if (element != null) return { element: elementView(plan, element, t) };
  const shown = findFloor(plan, floor);
  return { plan: floorView(shown, plan.floors.indexOf(shown), t) };
}

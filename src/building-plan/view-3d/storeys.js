import { buildingPlanFloorsBelow, floorElevation } from '../floor-below.js';
import { buildingPlanFloorTitle } from '../row-title.js';
import { buildingPlan3dView } from './index.js';

/**
 * A floor in its building (3D view, several storeys, 2026-12-24): the floor shown as in
 * `buildingPlan3dView`, open where its walls are in the way, the floors below under it at their
 * story elevations, closed: solid from every side, so the open one is the one shown. Floors above
 * would cover it and aren't given. Between a floor's walls and the floor above nothing is drawn:
 * the plan records no slab. Levels are the building's, not the floor's own: a camera can stay
 * where it is while another floor is chosen.
 */

const raised = (positions, by) =>
  by ? positions.map((value, index) => (index % 3 === 1 ? value + by : value)) : positions;

const raisedPart = (part, by) => ({
  ...part,
  surfaces: part.surfaces.map((entry) => ({ ...entry, positions: raised(entry.positions, by) })),
  lines: part.lines.map((entry) => ({ ...entry, positions: raised(entry.positions, by) })),
});

/** A closed floor's parts all show: none for a faded wall, nor where two of its walls touch. */
const ofClosed = ({ shows }) =>
  shows.when !== 'no_wall' && !(shows.when === 'step' && shows.without);

const hasRooms = (floor) => floor.rooms?.length > 0;
const nameOf = (floor) => buildingPlanFloorTitle((name) => floor.values?.[name]);

/** The floor shown, at its level. */
function openStorey(floor) {
  const view = buildingPlan3dView(floor);
  if (!view) return null;
  const level = floorElevation(floor) ?? 0;
  return {
    ...view,
    level,
    parts: view.parts.map((part) => ({ ...raisedPart(part, level), floorId: view.floorId })),
    labels: view.labels.map((label) => ({ ...label, at: raised(label.at, level) })),
  };
}

/** A floor below it, at its own. */
function closedStorey(floor) {
  const { floorId, parts, bounds } = buildingPlan3dView(floor, { closed: true });
  const level = floorElevation(floor);
  return {
    floorId,
    level,
    bounds,
    parts: parts
      .filter(ofClosed)
      .map((part) => ({ ...raisedPart(part, level), floorId, shows: { when: 'always' } })),
  };
}

const eachTime = (_floor, _name, make) => make();

/**
 * @param {object[]} floors the plan's
 * @param {object} floor the one shown
 * @param {{ below?: boolean, ofFloor?: Function }} [options] `below`: with the floors below; else
 *   the floor alone, at its level; `ofFloor`: where a floor's part is kept (`kept-views.js`)
 * @returns {object | null} `buildingPlan3dView`'s, its parts each with their `floorId`, with
 *   - `level`: the shown floor's in the view;
 *   - `floorsBelow`: the ids of those drawn below, nearest first;
 *   - `noLevel`: `{ id, name }` of the floors that can't be placed without a story elevation: the
 *     one shown (then none is drawn below), or others, which may be below;
 *   the names and what isn't drawn are the shown floor's; null when it has no room
 */
export function buildingPlan3dStoreys(floors, floor, { below = true, ofFloor = eachTime } = {}) {
  const view = ofFloor(floor, 'open storey', () => openStorey(floor));
  if (!view) return null;
  const others = below ? floors.filter((entry) => entry !== floor && hasRooms(entry)) : [];
  const unplaced = others.filter((entry) => floorElevation(entry) === null);
  const lower = (below ? buildingPlanFloorsBelow(floors, floor) : [])
    .filter(hasRooms)
    .map((entry) => ofFloor(entry, 'closed storey', () => closedStorey(entry)));
  const reach = (end, pick) =>
    [0, 1, 2].map((axis) =>
      pick(
        ...[view, ...lower].map(({ bounds, level }) => bounds[end][axis] + (axis === 1 ? level : 0))
      )
    );
  return {
    ...view,
    parts: [...lower.flatMap(({ parts }) => parts), ...view.parts],
    bounds: { min: reach('min', Math.min), max: reach('max', Math.max) },
    floorsBelow: lower.map(({ floorId }) => floorId),
    noLevel: (floorElevation(floor) === null && others.length ? [floor] : unplaced).map(
      (entry) => ({ id: entry.id, name: nameOf(entry) })
    ),
  };
}

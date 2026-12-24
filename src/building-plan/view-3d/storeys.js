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

/**
 * @param {object[]} floors the plan's
 * @param {object} floor the one shown
 * @param {{ below?: boolean }} [options] `below`: with the floors below; else the floor alone, at
 *   its level
 * @returns {object | null} `buildingPlan3dView`'s, its parts each with their `floorId`, with
 *   - `level`: the shown floor's in the view;
 *   - `floorsBelow`: the ids of those drawn below, nearest first;
 *   - `noLevel`: `{ id, name }` of the floors that can't be placed without a story elevation: the
 *     one shown (then none is drawn below), or others, which may be below;
 *   the names and what isn't drawn are the shown floor's; null when it has no room
 */
export function buildingPlan3dStoreys(floors, floor, { below = true } = {}) {
  const view = buildingPlan3dView(floor);
  if (!view) return null;
  const elevation = floorElevation(floor);
  const level = elevation ?? 0;
  const others = below ? floors.filter((entry) => entry !== floor && hasRooms(entry)) : [];
  const unplaced = others.filter((entry) => floorElevation(entry) === null);
  const lower = (below ? buildingPlanFloorsBelow(floors, floor) : [])
    .filter(hasRooms)
    .map((entry) => {
      const made = buildingPlan3dView(entry, { closed: true });
      return { ...made, by: floorElevation(entry) };
    });
  const at = [{ ...view, by: level }, ...lower];
  const reach = (end, pick) =>
    [0, 1, 2].map((axis) =>
      pick(...at.map(({ bounds, by }) => bounds[end][axis] + (axis === 1 ? by : 0)))
    );
  return {
    ...view,
    level,
    parts: [
      ...lower.flatMap(({ floorId, parts, by }) =>
        parts
          .filter(ofClosed)
          .map((part) => ({ ...raisedPart(part, by), floorId, shows: { when: 'always' } }))
      ),
      ...view.parts.map((part) => ({ ...raisedPart(part, level), floorId: view.floorId })),
    ],
    labels: view.labels.map((label) => ({ ...label, at: raised(label.at, level) })),
    bounds: { min: reach('min', Math.min), max: reach('max', Math.max) },
    floorsBelow: lower.map(({ floorId }) => floorId),
    noLevel: (elevation === null && others.length ? [floor] : unplaced).map((entry) => ({
      id: entry.id,
      name: nameOf(entry),
    })),
  };
}

import assert from 'node:assert/strict';
import { createBuildingPlanSession, expandBuildingPlanSchema } from '../../src/index.js';
import { createBuildingPlanSnapshot } from '../../src/building-plan/model.js';

/**
 * A session on the derived core with one floor (exterior/interior thickness) and room A at
 * (0, 0), 5 by 3. `nodeOverrides`: the plan section's, for an author's fields (e.g.
 * `{ walls: { extra_elements: [...] } }`). Answers are copied on a split without asking unless
 * `editingPolicy` says otherwise. `locale` and `measurementSystem`: the session's, for its
 * questions and default names (G33).
 */
export function derivedSession({
  exterior = 0.2,
  interior = 0.2,
  nodeOverrides,
  editingPolicy,
  locale,
  measurementSystem,
} = {}) {
  const meta = expandBuildingPlanSchema({
    form: {
      elements: [
        {
          type: 'BuildingPlanSection',
          key: 'plan',
          data_name: 'plan',
          ...(nodeOverrides ? { node_overrides: nodeOverrides } : {}),
        },
      ],
    },
  }).buildingPlanMeta[0];
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: createBuildingPlanSnapshot(),
    properties: meta.properties,
    createId: () => `room-${++serial}`,
    editingPolicy: {
      inheritedChangePolicy: 'apply',
      copyCustomAnswersAutomatically: true,
      ...editingPolicy,
    },
    ...(locale ? { locale } : {}),
    ...(measurementSystem ? { measurementSystem } : {}),
  });
  const apply = (operation, options) => {
    const result = session.apply({ floorId, ...operation }, options);
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(session.validate(), []);
    return result;
  };
  const floorId = session.apply({
    type: 'create_floor',
    values: { floor_exterior_wall_thickness: exterior, floor_interior_wall_thickness: interior },
  }).created.id;
  const roomA = apply({ type: 'create_room', rectangle: { x: 0, y: 0, width: 5, height: 3 } })
    .created.id;
  const floor = () => session.getSnapshot().floors[0];
  const labels = () => floor().walls.map((wall) => wall.autoLabel);
  return { session, apply, floorId, roomA, floor, labels, meta };
}

export const room = (floor, id) => floor.rooms.find((entry) => entry.id === id);

export const plastered = { choice: [{ value: 'plastered', label: 'Plastered' }], other: [] };

/** A room's row on a wall, and the side of the wall it is on. */
export const rowAndSide = (floor, roomId, wallId) => {
  const face = room(floor, roomId).faces.find((entry) => entry.wallId === wallId);
  const wall = floor.walls.find((entry) => entry.id === wallId);
  return { face, side: wall?.sides.find((entry) => entry.id === face?.sideId) };
};

// The reconciliation fixture (moved from building-plan-reconciliation.test.js): two rooms sharing
// a 0.2 wall, then the floor's exterior and interior thicknesses set.
import assert from 'node:assert/strict';
import { createBuildingPlanSession, expandBuildingPlanSchema } from '../../src/index.js';
import { polygonIssue } from '../../src/building-plan/geometry.js';
import { buildingPlanBoundaryClearanceIssues } from '../../src/building-plan/footprints.js';
import { sharedFacePair } from './building-plan-v2.js';

/** `editingPolicy`: added to the fixture's ('move_wall' for today's shared-wall drag, F5). */

export function fixture(exterior = 0.5, interior = 0.2, editingPolicy = {}) {
  const meta = expandBuildingPlanSchema({
    form: { elements: [{ type: 'BuildingPlanSection', key: 'plan', data_name: 'plan' }] },
  }).buildingPlanMeta[0];
  let serial = 0;
  const session = (snapshot) =>
    createBuildingPlanSession({
      snapshot,
      properties: meta.properties,
      createId: () => `reconciliation-${++serial}`,
      editingPolicy: {
        inheritedChangePolicy: 'apply',
        copyCustomAnswersAutomatically: true,
        ...editingPolicy,
      },
    });
  const domain = session();
  const apply = (operation, target = domain) => {
    const result = target.apply(operation);
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(target.validate(), []);
    for (const floor of target.getSnapshot().floors) {
      assert.deepEqual(buildingPlanBoundaryClearanceIssues(floor), []);
      for (const room of floor.rooms) assert.equal(polygonIssue(room.vertices), null);
    }
    return result;
  };
  const floorId = apply({
    type: 'create_floor',
    values: { floor_exterior_wall_thickness: 0.2, floor_interior_wall_thickness: 0.2 },
  }).created.id;
  for (const rectangle of [
    { x: 0, y: 0, width: 5, height: 3 },
    { x: 3, y: 3.2, width: 5, height: 3 },
  ])
    apply({ type: 'create_room', floorId, rectangle });
  const floor = domain.getSnapshot().floors[0];
  const roomId = floor.rooms[0].id;
  const sharedFaceId = sharedFacePair(floor)[0];
  const eastFaceId = floor.rooms[0].faces[1].id;
  apply({
    type: 'batch',
    operations: [
      ['exterior', exterior],
      ['interior', interior],
    ].map(([name, value]) => ({
      type: 'set_provider',
      floorId,
      nodeKey: 'floors',
      fieldName: `floor_${name}_wall_thickness`,
      property: 'wall_thickness',
      value,
    })),
  });
  const move = (faceId, distance, target = domain) =>
    apply({ type: 'resize_face', floorId, faceId, distance }, target);
  return { domain, session, apply, floorId, roomId, sharedFaceId, eastFaceId, move, meta };
}

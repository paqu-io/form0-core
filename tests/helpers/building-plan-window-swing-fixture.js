import assert from 'node:assert/strict';
import { createBuildingPlanSession, writeBuildingPlanRecord } from '../../src/index.js';

// Windows (2026-12-17): the example plan has no window. This puts one on the shared wall W3.1
// (2 m; the Bedroom on its side +1, Room 2 on -1), in place of the example's shared door.

export const choice = (value) => ({ choice: [{ value, label: value }], other: [] });
export const picked = (field) => field?.choice?.[0]?.value ?? null;
export const applied = (result) =>
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));

/**
 * The example's plan with a 1.2 m window on W3.1, 0.4 m from its start, instead of its door.
 * `values`: the window's own (stored terms); none, its defaults as made from side +1.
 * @param {ReturnType<typeof import('../../examples/building-plan/create-example.js').createBuildingPlanExample>} f
 * @param {Record<string, unknown>} [values]
 */
export function withSharedWindow(f, values) {
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
  });
  const wall = session.getSnapshot().floors[0].walls.find((entry) => entry.autoLabel === 'W3.1');
  applied(
    session.apply({
      type: 'remove_opening',
      floorId: f.floorId,
      wallId: wall.id,
      openingId: wall.doors[0].id,
    })
  );
  const created = session.apply({
    type: 'create_opening',
    floorId: f.floorId,
    wallId: wall.id,
    kind: 'window',
    offset: 0.4,
    width: 1.2,
    height: 1.2,
    sillHeight: 0.9,
    ...(values ? { values } : {}),
  });
  applied(created);
  const write = () => writeBuildingPlanRecord({ meta: f.meta, plan: session.getSnapshot() });
  return { session, wall, window: created.created.id, record: write(), write };
}

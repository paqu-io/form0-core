import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { usesDerivedPath } from '../src/building-plan/derive/derived-edit.js';

/** The example on the derived core. */
function example() {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `d-${++serial}`,
  });
  const floor = () => session.getSnapshot().floors[0];
  const apply = (operation) => session.apply({ floorId: f.floorId, ...operation });
  const wall = (label) => floor().walls.find((entry) => entry.autoLabel === label);
  return { f, session, floor, apply, wall };
}

/** The steps on the derived core: each applies, unless marked with the refusal it gets. */
function onDerived(steps) {
  const derived = example();
  const results = steps.map((step) => {
    const result = (step.run || step)(derived);
    assert.equal(result.status, step.status || 'applied', JSON.stringify(result.issues));
    if (step.code) assert.equal(result.issues?.[0]?.code, step.code);
    return result;
  });
  assert.deepEqual(derived.session.validate(), []);
  return { derived, results };
}

const column = {
  type: 'create_element',
  id: 'column-1',
  collection: 'columns',
  element: { position: { x: 1, y: 1 }, width: 0.3, height: 0.3, rotation: 0 },
  values: { column_identifier: 'C1' },
};

test('values, custom rows and room elements run on the derived core, in batches too', () => {
  for (const type of [
    'set_values',
    'set_custom_rows',
    'create_element',
    'update_element',
    'remove_element',
  ])
    assert.ok(usesDerivedPath({ type }), type);
  const record = [
    { type: 'set_property', property: 'material', value: 'Wood' },
    { type: 'set_values', values: { note: 'x' } },
    { type: 'update_element', collection: 'columns', elementId: 'c' },
  ];
  assert.ok(usesDerivedPath({ type: 'batch', operations: record }));
});

test('answers on the floor, a room, a wall and a wall surface', () => {
  onDerived([
    (t) => t.apply({ type: 'set_values', values: { floor_note: 'Checked' } }),
    (t) =>
      t.apply({
        type: 'set_values',
        nodeKey: 'rooms',
        roomId: t.floor().rooms[0].id,
        elementId: t.floor().rooms[0].id,
        values: { room_name: { choice: [{ value: 'kitchen', label: 'Kitchen' }], other: [] } },
      }),
    (t) =>
      t.apply({ type: 'set_values', wallId: t.wall('W1').id, values: { survey_note: 'Crack' } }),
    (t) =>
      t.apply({
        type: 'set_values',
        faceId: t.floor().rooms[0].faces[0].id,
        scope: 'wall_face',
        values: { finish: 'Painted' },
      }),
  ]);
});

test('custom rows on a wall', () => {
  onDerived([
    (t) =>
      t.apply({
        type: 'set_custom_rows',
        wallId: t.wall('W2').id,
        repeatable: { inspections: [{ id: 'row-1', values: { comment: 'ok' }, repeatable: {} }] },
      }),
  ]);
});

test('a column is created, updated and removed', () => {
  const update = (t, element) =>
    t.apply({
      type: 'update_element',
      roomId: t.floor().rooms[0].id,
      collection: 'columns',
      elementId: 'column-1',
      element,
    });
  const { derived } = onDerived([
    (t) => t.apply({ ...column, roomId: t.floor().rooms[0].id }),
    (t) => update(t, { position: { x: 2, y: 1.5 }, values: { column_identifier: 'C2' } }),
    (t) =>
      t.apply({
        type: 'remove_element',
        roomId: t.floor().rooms[0].id,
        collection: 'columns',
        elementId: 'column-1',
      }),
  ]);
  assert.equal(derived.floor().rooms[0].columns.length, 0);
});

test('a record-sync batch with answers, values and an element runs as one command', () => {
  onDerived([
    (t) => t.apply({ ...column, roomId: t.floor().rooms[0].id }),
    (t) =>
      t.apply({
        type: 'batch',
        operations: [
          {
            floorId: t.f.floorId,
            type: 'set_property',
            wallId: t.wall('W1').id,
            property: 'material',
            value: 'Wood',
          },
          {
            floorId: t.f.floorId,
            type: 'set_values',
            wallId: t.wall('W1').id,
            values: { survey_note: 'Damp' },
          },
          {
            floorId: t.f.floorId,
            type: 'update_element',
            roomId: t.floor().rooms[0].id,
            collection: 'columns',
            elementId: 'column-1',
            element: { width: 0.4 },
          },
        ],
      }),
  ]);
});

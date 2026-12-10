import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFormRecordSnapshot,
  createBuildingPlanSession,
  createStructuredRecord,
  expandBuildingPlanSchema,
  readBuildingPlanRecord,
  refreshBuildingPlanProjections,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 6, the band kind (2026-12-10, option A): a wall beam's band kind is kept in its row's model,
// so it survives submit (the structured record leaves derived fields out) and reload. Its hidden
// field (the band rows' read-only rules) is rebuilt from the model by the projection refresh, which
// the record evaluator runs on a loaded record.
// Before, a reloaded band row read as a beam added by hand and the next edit added a second row of
// each band to every wall. The example: 9 physical walls, each with a ring beam, a lintel band and
// a sill band, and one beam added by hand on W1.

const yes = { choice: [{ value: 'yes', label: 'Yes' }], other: [] };

function banded() {
  const f = createBuildingPlanExample();
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    createId: () => `c-${++serial}`,
  });
  const apply = (operation) => {
    const result = session.apply({ floorId: f.floorId, ...operation });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  };
  for (const kind of ['ring', 'lintel', 'sill'])
    apply({
      type: 'set_provider',
      nodeKey: 'floors',
      fieldName: kind === 'ring' ? 'floor_ring_beam' : `floor_${kind}_band`,
      property: kind === 'ring' ? 'wall_ring_beam' : `wall_${kind}_band`,
      value: yes,
    });
  const w1 = session.getSnapshot().floors[0].walls.find((wall) => wall.autoLabel === 'W1');
  apply({
    type: 'create_opening',
    kind: 'beam',
    wallId: w1.id,
    offset: 1,
    length: 1,
    width: 0.2,
    depth: 0.3,
    underside: 2,
    values: {},
  });
  const record = writeBuildingPlanRecord({
    meta: f.meta,
    plan: session.getSnapshot(),
    createRowId: () => `row-${++serial}`,
  });
  return {
    f,
    plan: session.getSnapshot(),
    record,
    schema: expandBuildingPlanSchema(f.schema).schema,
  };
}

const kindOf = (beam) => beam.values?.wall_beam_band?.choice?.[0]?.value ?? null;
/** Each wall beam's id and kind, in plan order. */
const kinds = (plan) =>
  plan.floors[0].walls.flatMap((wall) => (wall.beams || []).map((beam) => [beam.id, kindOf(beam)]));

function reload({ f, record, schema }, mode) {
  const stored = createStructuredRecord(record, schema.form.elements, {
    originalElements: schema.form.elements,
    fieldKeyMode: mode,
  });
  return buildFormRecordSnapshot(schema, stored);
}

test('a band row keeps its kind through submit and reload, a beam added by hand has none', () => {
  const t = banded();
  const edited = kinds(t.plan);
  assert.equal(edited.length, 28);
  assert.deepEqual(
    edited.map(([, kind]) => kind).sort(),
    [...Array(9).fill('lintel'), ...Array(9).fill('ring'), ...Array(9).fill('sill'), null].sort()
  );
  for (const mode of ['prefer-key', 'data-name']) {
    const restored = reload(t, mode);
    assert.deepEqual(kinds(readBuildingPlanRecord({ meta: t.f.meta, record: restored })), edited);
  }
});

test('an edit after reload keeps one row of each band per wall', () => {
  const t = banded();
  const reloaded = readBuildingPlanRecord({ meta: t.f.meta, record: reload(t, 'prefer-key') });
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: reloaded,
    properties: t.f.meta.properties,
    createId: () => `d-${++serial}`,
  });
  const result = session.apply({
    floorId: t.f.floorId,
    type: 'set_values',
    nodeKey: 'floors',
    elementId: t.f.floorId,
    values: { floor_note: 'Touched after reload' },
  });
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  assert.deepEqual(kinds(session.getSnapshot()), kinds(t.plan));
});

test('the hidden band field is rebuilt from the model by the load refresh', () => {
  const t = banded();
  const restored = reload(t, 'prefer-key');
  refreshBuildingPlanProjections({ meta: t.f.meta, record: restored });
  const nodes = t.f.meta.repeatablesByNodeKey;
  const band = nodes.wall_beams.fieldsByOriginalDataName.wall_beam_band.dataName;
  const rows = restored.repeatable[nodes.floors.key][0].repeatable[
    nodes.physical_walls.key
  ].flatMap((wall) => wall.repeatable[nodes.wall_beams.key] || []);
  assert.deepEqual(
    rows.map((row) => row.values[band]?.choice?.[0]?.value ?? null),
    kinds(t.plan).map(([, kind]) => kind)
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import {
  buildFormRecordSnapshot,
  createStructuredRecord,
  expandBuildingPlanSchema,
  readBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 6, 2, unit 2 (2026-12-10): a plan field's stored key is its own key plus a code from the
// plan's key, its element and that key; nothing an author changes while editing a form moves it.
// Before, the code also took the plan's and the field's data names, the section the field stood in
// and its position among its element's fields, so a record saved before such an edit reopened
// without those answers (the floor note lost its answer when core added the band fields).

const text = (key, dataName = key) => ({
  type: 'TextField',
  key,
  data_name: dataName,
  label: key,
  display: 'default',
  description: null,
  description_mode: null,
  required: false,
  required_conditions: null,
  visible: true,
  visible_conditions: null,
  read_only: false,
  read_only_conditions: null,
  default_value: null,
  pattern: null,
  pattern_description: null,
  supporting_image: false,
  supporting_image_path: null,
  supporting_image_display: null,
});

const planOf = (schema) =>
  schema.form.elements.find((element) => element.type === 'BuildingPlanSection');

/** The example's record, saved through the form's structured record in each key mode. */
function saved(mode) {
  const f = createBuildingPlanExample();
  const { schema } = expandBuildingPlanSchema(f.schema);
  const stored = createStructuredRecord(f.record, schema.form.elements, {
    originalElements: schema.form.elements,
    fieldKeyMode: mode,
  });
  return { f, stored };
}

/** The saved record reopened with an edited form: its floor's and first room's answers, and plan. */
function reopened(stored, schema) {
  const { schema: expanded, buildingPlanMeta } = expandBuildingPlanSchema(schema);
  const meta = buildingPlanMeta[0];
  const record = buildFormRecordSnapshot(expanded, stored);
  const nodes = meta.repeatablesByNodeKey;
  const floor = record.repeatable?.[nodes.floors.key]?.[0];
  const room = floor?.repeatable?.[nodes.rooms.key]?.[0];
  const value = (row, node, key) => row?.values?.[nodes[node].fieldsByOriginalKey[key]?.dataName];
  return {
    floorName: value(floor, 'floors', 'bp_floor_name')?.choice?.[0]?.value ?? null,
    floorNote: value(floor, 'floors', 'floor_note') ?? null,
    roomName: value(room, 'rooms', 'bp_room_name')?.choice?.[0]?.value ?? null,
    rooms: floor ? readBuildingPlanRecord({ meta, record }).floors[0].rooms.length : 0,
  };
}

const EDITS = {
  'a field added before it in its element': (plan) =>
    plan.node_overrides.floors.extra_elements.unshift(text('floor_added')),
  'its data name renamed (its key kept)': (plan) => {
    plan.node_overrides.floors.extra_elements[0].data_name = 'floor_remark';
  },
  'moved into a section of its element': (plan) => {
    const [note] = plan.node_overrides.floors.extra_elements;
    plan.node_overrides.floors.extra_elements = [
      {
        type: 'Section',
        key: 'floor_group',
        data_name: 'floor_group',
        label: 'Group',
        display: 'default',
        description: null,
        description_mode: null,
        visible: true,
        visible_conditions: null,
        read_only: false,
        read_only_conditions: null,
        elements: [note],
      },
    ];
  },
  "the plan's data name renamed (its key kept)": (plan) => {
    plan.data_name = 'layout';
  },
};

test('the example reopens with its answers when its form is unchanged', () => {
  for (const mode of ['prefer-key', 'data-name']) {
    const { f, stored } = saved(mode);
    assert.deepEqual(reopened(stored, f.schema), {
      floorName: 'ground_floor',
      floorNote: 'Keep this earlier floor answer',
      roomName: 'bedroom',
      rooms: 2,
    });
  }
});

for (const [label, edit] of Object.entries(EDITS))
  for (const mode of ['prefer-key', 'data-name']) {
    // A renamed data name is a new name in data-name mode, as for any form field.
    if (mode === 'data-name' && label.startsWith('its data name renamed')) continue;
    test(`a saved plan reopens with its answers after ${label} (${mode})`, () => {
      const { f, stored } = saved(mode);
      const schema = structuredClone(f.schema);
      edit(planOf(schema));
      assert.deepEqual(reopened(stored, schema), reopened(stored, f.schema));
    });
  }

test("a plan field's stored key is its own key and a code from its plan and element", () => {
  const f = createBuildingPlanExample();
  const keys = (schema) => {
    const meta = expandBuildingPlanSchema(schema).buildingPlanMeta[0];
    return Object.fromEntries(
      meta.repeatables.flatMap((node) => [
        [node.nodeKey, node.key],
        ...node.fields.map((field) => [`${node.nodeKey}.${field.originalKey}`, field.key]),
      ])
    );
  };
  const before = keys(f.schema);
  for (const edit of Object.values(EDITS)) {
    const schema = structuredClone(f.schema);
    edit(planOf(schema));
    const after = keys(schema);
    for (const [name, key] of Object.entries(before))
      if (name in after) assert.equal(after[name], key, name);
  }
});

test('two fields with one key in an element are refused', () => {
  const f = createBuildingPlanExample();
  const schema = structuredClone(f.schema);
  planOf(schema).node_overrides.floors.extra_elements.push(text('floor_note', 'floor_note_again'));
  assert.throws(() => expandBuildingPlanSchema(schema), /floor_note/);
});

// The lock on core's stored names (2026-12-10): every system field's stored key and data name, and
// every element's, for a plan with the key `plan`, against `fixtures/building-plan-stored-keys.json`.
// Before the first release a deliberate change updates that list (UPDATE_STORED_KEYS=1); after it, a
// change to a stored name needs a version bump and a migration (`building-plan-system-fields.md`).
const LOCK = new URL('./fixtures/building-plan-stored-keys.json', import.meta.url);

function storedNames() {
  const schema = {
    form: {
      name: 'Lock',
      elements: [
        {
          type: 'BuildingPlanSection',
          key: 'plan',
          data_name: 'plan',
          label: 'Plan',
          description: null,
          description_mode: null,
          visible: true,
          visible_conditions: null,
          read_only: false,
          read_only_conditions: null,
          node_overrides: null,
        },
      ],
    },
  };
  const meta = expandBuildingPlanSchema(schema).buildingPlanMeta[0];
  return Object.fromEntries(
    meta.repeatables.map((node) => [
      node.nodeKey,
      {
        key: node.key,
        data_name: node.dataName,
        fields: Object.fromEntries(
          (node.fields || [])
            .filter((field) => field.binding?.system && !/^bp_applicable_/.test(field.originalKey))
            .map((field) => [field.originalKey, [field.key, field.dataName]])
        ),
      },
    ])
  );
}

test("core's stored names match the locked list", () => {
  const now = storedNames();
  if (process.env.UPDATE_STORED_KEYS === '1')
    writeFileSync(LOCK, `${JSON.stringify(now, null, 2)}\n`);
  const locked = JSON.parse(readFileSync(LOCK, 'utf8'));
  const changes = [];
  for (const node of new Set([...Object.keys(locked), ...Object.keys(now)])) {
    const [a, b] = [locked[node], now[node]];
    if (!a || !b) changes.push(`${node}: element ${a ? 'removed' : 'added'}`);
    else {
      if (a.key !== b.key || a.data_name !== b.data_name) changes.push(`${node}: element renamed`);
      for (const field of new Set([...Object.keys(a.fields), ...Object.keys(b.fields)]))
        if (JSON.stringify(a.fields[field]) !== JSON.stringify(b.fields[field]))
          changes.push(
            `${node}.${field}: ${a.fields[field] ? (b.fields[field] ? 'renamed' : 'removed') : 'added'}`
          );
    }
  }
  assert.deepEqual(
    changes,
    [],
    'Stored plan names changed. Before the first release, update the list on purpose ' +
      '(UPDATE_STORED_KEYS=1); after it, bump the plan version and add a migration.'
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// The event reference list (follow-up to step 6, 2, decided 2026-12-13): the fields an author can
// use in form events, which the CLI's AI assistant gets through the authoring context. A plan's
// fields are listed by the names authors write, the ones events already accept: under the plan's
// elements, marked when the plan writes them (SETVALUE refuses those). The plan's JSON (models,
// `room_vertices`, `wall_geometry`) and names that belong to more than one field are left out.

function field(type, name, label, extra = {}) {
  const required = {};
  for (const [key, attr] of Object.entries(core.FIELD_SPECS[type].attributes)) {
    if (!attr.required) continue;
    required[key] =
      attr.value ??
      (attr.nullable
        ? null
        : (attr.allowedValues?.[0] ??
          { string: '', boolean: false, array: [], object: {}, number: 0 }[attr.type]));
  }
  return { ...required, type, key: name, data_name: name, label, visible: true, ...extra };
}

/** The core example's plan, with a list inside rooms, a name used twice and a field outside. */
function schema() {
  const { schema: base } = createBuildingPlanExample();
  const plan = structuredClone(base.form.elements[0]);
  const overrides = plan.node_overrides;
  overrides.rooms.extra_elements.push(
    field('RepeatableSection', 'findings', 'Findings', {
      elements: [field('TextField', 'finding_text', 'Finding')],
    }),
    field('TextField', 'note', 'Note')
  );
  overrides.objects = { extra_elements: [field('TextField', 'note', 'Note')] };
  return {
    form: {
      ...base.form,
      elements: [field('TextField', 'survey_name', 'Survey name'), plan],
    },
  };
}

const byName = (references) => new Map(references.map((entry) => [entry.dataName, entry]));

test('lists the plan fields by the names authors write, under the plan elements', () => {
  const references = byName(core.getFormEventReferenceCatalog({ schema: schema() }));
  const area = references.get('room_area');
  assert.ok(area, 'room_area is listed');
  assert.equal(area.reference, '$room_area');
  assert.equal(area.type, 'NumericField');
  assert.deepEqual(area.parentPath, ['floors', 'rooms']);
  assert.deepEqual(area.buildingPlan, { plan: 'plan', element: 'rooms', written: true });
  assert.deepEqual(references.get('floor_note')?.parentPath, ['floors']);
  assert.deepEqual(references.get('room_name')?.buildingPlan?.element, 'rooms');
  // A room's wall rows are `walls` in events, the doors on them `doors`.
  assert.deepEqual(references.get('finish')?.parentPath, ['floors', 'rooms', 'walls']);
  assert.deepEqual(references.get('door_width')?.parentPath, ['floors', 'rooms', 'walls', 'doors']);
  assert.equal(references.get('door_width')?.buildingPlan?.element, 'doors');
});

test('marks the fields the plan writes', () => {
  const references = byName(core.getFormEventReferenceCatalog({ schema: schema() }));
  for (const name of ['room_area', 'wall_face_length', 'door_wall_label', 'column_center_x'])
    assert.equal(references.get(name)?.buildingPlan?.written, true, name);
  for (const name of ['room_name', 'floor_note', 'door_width', 'finish'])
    assert.equal(references.get(name)?.buildingPlan?.written, false, name);
});

test('a list inside a plan element adds itself to its fields parent path', () => {
  const references = byName(core.getFormEventReferenceCatalog({ schema: schema() }));
  assert.deepEqual(references.get('finding_text')?.parentPath, ['floors', 'rooms', 'findings']);
  assert.equal(references.get('finding_text')?.buildingPlan?.element, 'rooms');
  assert.equal(references.has('findings'), false, 'lists stay out, as outside a plan');
});

test('leaves out the plan JSON and names that belong to more than one field', () => {
  const names = core
    .getFormEventReferenceCatalog({ schema: schema() })
    .map((entry) => entry.dataName);
  for (const name of ['floor_model', 'room_model', 'doors_model', 'room_vertices', 'wall_geometry'])
    assert.equal(names.includes(name), false, name);
  assert.equal(names.includes('note'), false);
  assert.equal(names.filter((name) => name === 'room_area').length <= 1, true);
});

test('an expanded form gives the list its authored form gives', () => {
  const authored = schema();
  const expanded = core.expandBuildingPlanSchema(authored).schema;
  const references = core.getFormEventReferenceCatalog({ schema: authored });
  assert.deepEqual(core.getFormEventReferenceCatalog({ schema: expanded }), references);
  const own = references.find((entry) => entry.dataName === 'survey_name');
  assert.deepEqual(own.parentPath, []);
  assert.equal(own.buildingPlan, undefined);
});

test('the authoring context hands the plan fields to the AI assistant', () => {
  const context = core.getFormAuthoringContext({ schema: schema() });
  const names = context.eventReferences.map((entry) => entry.dataName);
  assert.equal(names.includes('room_area'), true);
  assert.equal(names.includes('survey_name'), true);
});

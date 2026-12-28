import test from 'node:test';
import assert from 'node:assert/strict';
import { expandBuildingPlanSchema, getFormAICloudPolicy } from '../src/index.js';
import { surveyWithPlan, surveyWithRooms } from './helpers/form-by-commands.js';
import { field, repeatable } from './helpers/session-fields.js';

// Any field of a form can keep it from a cloud provider, or have its author's consent asked first,
// wherever the field stands (2026-12-27). Those an author adds inside a plan, and the status and
// title fields, were passed over.

const BLOCKS = { ai: { allowCloud: false } };
const ASKS = { ai: { requiresConsent: true } };
const planOf = (schema) => schema.form.elements.find(({ type }) => type === 'BuildingPlanSection');
const blockers = (schema) => getFormAICloudPolicy(schema).cloudBlockers.map(({ key }) => key);

/** A form whose plan asks, in each room, what `elements` are. */
function planAsking(...elements) {
  const schema = surveyWithPlan();
  planOf(schema).node_overrides = { rooms: { extra_elements: elements } };
  return schema;
}

test('a form that says nothing of AI can go to the cloud', () => {
  assert.deepEqual(getFormAICloudPolicy(planAsking(field('TextField', 'damp'))), {
    allowCloud: true,
    requiresConsent: false,
    cloudBlockers: [],
    consentReasons: [],
  });
});

test("a question added to a plan's rooms blocks the cloud, or asks first", () => {
  const schema = planAsking(field('TextField', 'tenant', BLOCKS), field('TextField', 'rent', ASKS));
  assert.deepEqual(getFormAICloudPolicy(schema), {
    allowCloud: false,
    requiresConsent: true,
    cloudBlockers: [{ scope: 'field', key: 'tenant' }],
    consentReasons: [{ scope: 'field', key: 'rent' }],
  });
});

test('so does one in a list or a Section added there', () => {
  const inList = planAsking(repeatable('defects', [field('TextField', 'who', BLOCKS)]));
  assert.deepEqual(blockers(inList), ['who']);
  const inSection = planAsking(
    field('Section', 'people', { elements: [field('TextField', 'who', BLOCKS)] })
  );
  assert.deepEqual(blockers(inSection), ['who']);
});

test('the answer is the same on the form with its plan expanded', () => {
  const { schema } = expandBuildingPlanSchema(planAsking(field('TextField', 'tenant', BLOCKS)));
  assert.equal(getFormAICloudPolicy(schema).allowCloud, false);
  assert.ok(!blockers(schema).includes('tenant'), 'told once, as the expanded form names it');
});

test('the status field, and the title fields of the form and of a list, count too', () => {
  const status = surveyWithRooms();
  Object.assign(status.form.status_field, BLOCKS);
  assert.deepEqual(blockers(status), ['@status']);
  const title = surveyWithRooms();
  title.form.title_field = { key: '@title', type: 'TitleField', ...BLOCKS };
  assert.deepEqual(blockers(title), ['@title']);
  const rows = surveyWithRooms();
  rows.form.elements.find(({ data_name: name }) => name === 'rooms').title_field = {
    key: '@rooms_title',
    type: 'TitleField',
    ...BLOCKS,
  };
  assert.deepEqual(blockers(rows), ['@rooms_title']);
});

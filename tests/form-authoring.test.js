import assert from 'node:assert/strict';

import {
  applySchemaCommandBatch,
  getFormAICloudPolicy,
  getFormAuthoringContext,
  getFormSchemaRevision,
  validateFormAuthoringSchema,
} from '../src/index.js';

function textField(dataName, extra = {}) {
  return {
    type: 'TextField',
    key: dataName,
    data_name: dataName,
    label: dataName,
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
    ...extra,
  };
}

function calculatedField(dataName, calculate) {
  return {
    type: 'CalculatedField',
    key: dataName,
    data_name: dataName,
    label: dataName,
    display: { style: 'text' },
    description: null,
    description_mode: null,
    required: false,
    visible: true,
    visible_conditions: null,
    read_only: true,
    calculate,
    supporting_image: false,
    supporting_image_path: null,
    supporting_image_display: null,
  };
}

function singleChoiceField(dataName) {
  return {
    type: 'SingleChoiceField',
    key: dataName,
    data_name: dataName,
    label: dataName,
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
    allow_other: false,
    choices: [
      { value: 'loreto', label: 'Loreto' },
      { value: 'recanati', label: 'Recanati' },
    ],
    supporting_image: false,
    supporting_image_path: null,
    supporting_image_display: null,
    is_searchable: false,
    is_searchable_mode: 'default',
  };
}

const source = {
  form: {
    name: 'Authoring test',
    description: null,
    ai: { requiresConsent: true },
    title_field: {
      type: 'TitleField',
      key: '@title',
      data_name: 'title',
      label: 'Title',
      display: 'default',
      enabled: true,
      visible: true,
      visible_conditions: null,
      read_only: true,
      read_only_conditions: null,
      elements: ['first_name'],
    },
    events: {
      code: "ON('change', 'first_name', function () { SETVALUE('summary', $first_name); });",
    },
    elements: [
      textField('first_name', { ai: { allowCloud: false } }),
      calculatedField('summary', 'SETRESULT($first_name)'),
    ],
  },
};

const revision = getFormSchemaRevision(source);
assert.equal(revision, getFormSchemaRevision(structuredClone(source)));

const context = getFormAuthoringContext({ schema: source, coreVersion: 'test' });
assert.equal(context.contractVersion, 4);
assert.equal(context.schema.form.elements.length, 2);
assert.equal(context.revision, revision);
assert.ok(context.fieldSpecs.TextField);
assert.ok(context.calculationBuiltins.some((builtin) => builtin.name === 'SETRESULT'));
assert.deepEqual(context.calculationGuidance.preferenceOrder, [
  'direct-expression',
  'builtin-expression',
  'multiline-javascript',
]);
assert.equal(context.calculationGuidance.multilineResult.builtin, 'SETRESULT');
assert.equal(context.calculationGuidance.multilineResult.requiredCalls, 1);
assert.equal(context.calculationGuidance.multilineResult.placement, 'final-statement');
assert.deepEqual(context.calculationGuidance.nonPreferredPatterns, ['iife']);
assert.equal(context.calculationGuidance.examples.builtin, 'IF($eligible, $amount, 0)');
assert.match(context.calculationGuidance.examples.multiline, /SETRESULT\(age\);$/);
assert.ok(context.eventTypes.includes('change'));
assert.equal(context.eventGuidance.choiceValues.single.builtin, 'CHOICEVALUE');
assert.deepEqual(context.eventGuidance.choiceValues.single.fieldTypes, [
  'SingleChoiceField',
  'BooleanField',
]);
assert.equal(context.eventGuidance.choiceValues.multiple.builtin, 'CHOICEVALUES');
assert.equal(context.eventGuidance.conditionalMappings.explicitNamedCases, true);
assert.equal(context.eventGuidance.conditionalMappings.explicitFallback, true);
assert.match(context.eventGuidance.examples.conditionalChoiceMapping, /CHOICEVALUE/);
assert.match(context.eventGuidance.examples.conditionalChoiceMapping, /recanati/);

assert.deepEqual(getFormAICloudPolicy(source), {
  allowCloud: false,
  requiresConsent: true,
  cloudBlockers: [{ scope: 'field', key: 'first_name' }],
  consentReasons: [{ scope: 'form' }],
});

const sourceValidation = validateFormAuthoringSchema({ schema: source });
assert.equal(sourceValidation.valid, true, JSON.stringify(sourceValidation.diagnostics));
assert.equal(sourceValidation.revision, revision);

const renamed = applySchemaCommandBatch({
  schema: source,
  baseRevision: revision,
  operations: [
    {
      command: 'update_field',
      field_key: 'first_name',
      changes: { data_name: 'given_name', label: 'Given name' },
    },
  ],
});
assert.equal(renamed.valid, true, JSON.stringify(renamed.diagnostics));
assert.equal(source.form.elements[0].data_name, 'first_name', 'input must remain immutable');
assert.equal(renamed.schema.form.elements[0].data_name, 'given_name');
assert.equal(renamed.schema.form.elements[1].calculate, 'SETRESULT($given_name)');
assert.match(renamed.schema.form.events.code, /'given_name'/);
assert.match(renamed.schema.form.events.code, /\$given_name/);
assert.deepEqual(renamed.schema.form.title_field.elements, [renamed.schema.form.elements[0].key]);

const stale = applySchemaCommandBatch({
  schema: source,
  baseRevision: 'stale',
  operations: [{ command: 'update_form', changes: { name: 'Nope' } }],
});
assert.equal(stale.valid, false);
assert.equal(stale.diagnostics[0].code, 'stale_schema_revision');

const referencedRemoval = applySchemaCommandBatch({
  schema: source,
  baseRevision: revision,
  operations: [{ command: 'remove_field', field_key: 'first_name' }],
});
assert.equal(referencedRemoval.valid, false);
assert.match(referencedRemoval.diagnostics[0].message, /still referenced/);
assert.deepEqual(referencedRemoval.diagnostics[0].references, [
  'form.title_field.elements',
  'CalculatedField:summary',
  'form.events.code',
]);

const invalidCalculation = applySchemaCommandBatch({
  schema: source,
  baseRevision: revision,
  operations: [{ command: 'set_calculation', field_key: 'summary', expression: '$missing' }],
});
assert.equal(invalidCalculation.valid, false);
assert.ok(invalidCalculation.diagnostics.some((issue) => issue.code === 'unknown_field_reference'));

const choiceSource = structuredClone(source);
choiceSource.form.elements.push(singleChoiceField('birth_town'));
const invalidChoiceComparison = applySchemaCommandBatch({
  schema: choiceSource,
  baseRevision: getFormSchemaRevision(choiceSource),
  operations: [
    {
      command: 'set_form_event_code',
      code: `ON('change', 'birth_town', function () {
        SETVALUE('first_name', IF($birth_town === 'loreto', 'Hooola!', 'Ciaooo'));
      });`,
    },
  ],
});
assert.equal(invalidChoiceComparison.valid, false);
assert.ok(
  invalidChoiceComparison.diagnostics.some(
    (issue) => issue.code === 'choice_value_accessor_required' && issue.source === 'form-events'
  )
);
const invalidChoiceValidation = validateFormAuthoringSchema({
  schema: {
    ...choiceSource,
    form: {
      ...choiceSource.form,
      events: {
        code: `ON('change', 'birth_town', function () {
          SETVALUE('first_name', IF($birth_town === 'loreto', 'Hooola!', 'Ciaooo'));
        });`,
      },
    },
  },
});
assert.equal(invalidChoiceValidation.valid, false);
assert.ok(
  invalidChoiceValidation.diagnostics.some(
    (issue) => issue.code === 'choice_value_accessor_required'
  )
);

const added = applySchemaCommandBatch({
  schema: { form: { name: 'Empty', description: null, elements: [] } },
  baseRevision: getFormSchemaRevision({
    form: { name: 'Empty', description: null, elements: [] },
  }),
  operations: [{ command: 'add_field', field: textField('email', { key: undefined }) }],
});
assert.equal(added.valid, true, JSON.stringify(added.diagnostics));
assert.ok(added.schema.form.elements[0].key);

const operationSchema = {
  form: {
    name: 'Operations',
    description: null,
    elements: [textField('alpha'), textField('beta'), textField('gamma')],
  },
};
const allOperations = applySchemaCommandBatch({
  schema: operationSchema,
  baseRevision: getFormSchemaRevision(operationSchema),
  operations: [
    { command: 'update_form', changes: { description: 'Updated safely' } },
    { command: 'move_field', field_key: 'gamma', position: { before_key: 'alpha' } },
    { command: 'set_title_field', field: null },
    { command: 'set_status_field', field: null },
    { command: 'set_form_event_code', code: "ON('load-record', function () {});" },
  ],
});
assert.equal(allOperations.valid, true, JSON.stringify(allOperations.diagnostics));
assert.deepEqual(
  allOperations.schema.form.elements.map((field) => field.data_name),
  ['gamma', 'alpha', 'beta']
);
assert.equal(allOperations.schema.form.description, 'Updated safely');

const removed = applySchemaCommandBatch({
  schema: operationSchema,
  baseRevision: getFormSchemaRevision(operationSchema),
  operations: [{ command: 'remove_field', field_key: 'beta' }],
});
assert.equal(removed.valid, true, JSON.stringify(removed.diagnostics));
assert.equal(removed.schema.form.elements.length, 2);

const rolledBack = applySchemaCommandBatch({
  schema: operationSchema,
  baseRevision: getFormSchemaRevision(operationSchema),
  operations: [
    { command: 'update_form', changes: { name: 'Must not escape' } },
    { command: 'move_field', field_key: 'missing' },
  ],
});
assert.equal(rolledBack.valid, false);
assert.equal(rolledBack.schema, null);
assert.equal(operationSchema.form.name, 'Operations');

const malformedRename = applySchemaCommandBatch({
  schema: operationSchema,
  baseRevision: getFormSchemaRevision(operationSchema),
  operations: [{ command: 'update_form', patch: { name: 'Must not be silently ignored' } }],
});
assert.equal(malformedRename.valid, false, 'a malformed rename must not report success');
assert.equal(malformedRename.schema, null);
assert.match(malformedRename.diagnostics[0].message, /changes/);
assert.equal(operationSchema.form.name, 'Operations');

const updateFormContract = context.commands?.find((entry) => entry.name === 'update_form');
assert.deepEqual(updateFormContract?.required, ['changes']);
assert.equal(updateFormContract?.parameters.changes.type, 'object');
assert.deepEqual(updateFormContract?.example, {
  command: 'update_form',
  changes: { name: 'Renamed form' },
});

const validRename = applySchemaCommandBatch({
  schema: operationSchema,
  baseRevision: getFormSchemaRevision(operationSchema),
  operations: [updateFormContract.example],
});
assert.equal(validRename.valid, true, JSON.stringify(validRename.diagnostics));
assert.equal(validRename.schema.form.name, 'Renamed form');
assert.equal(operationSchema.form.name, 'Operations');
const idempotentRename = applySchemaCommandBatch({
  schema: validRename.schema,
  baseRevision: validRename.revision,
  operations: [updateFormContract.example],
});
assert.equal(idempotentRename.valid, true, 'core accepts valid idempotent operations');
assert.equal(idempotentRename.revision, validRename.revision);
assert.deepEqual(
  context.commands.map(({ name }) => name),
  [
    'update_form',
    'add_field',
    'update_field',
    'move_field',
    'remove_field',
    'update_plan_node',
    'set_title_field',
    'set_status_field',
    'set_calculation',
    'set_form_event_code',
  ]
);
updateFormContract.required.push('must-not-leak');
updateFormContract.parameters.changes.type = 'must-not-leak';
const freshContract = getFormAuthoringContext({
  schema: operationSchema,
}).commands.find(({ name }) => name === 'update_form');
assert.deepEqual(freshContract.required, ['changes']);
assert.equal(freshContract.parameters.changes.type, 'object');

// Attributes are taken out by name, beside those that are set (2026-12-27).
const withLimits = {
  form: {
    ...operationSchema.form,
    elements: [textField('alpha', { ai: { allowCloud: false } }), textField('beta')],
  },
};
const limited = applySchemaCommandBatch({
  schema: withLimits,
  baseRevision: getFormSchemaRevision(withLimits),
  operations: [
    { command: 'update_field', field_key: 'alpha', changes: { label: 'First' }, remove: ['ai'] },
  ],
});
assert.equal(limited.valid, true, JSON.stringify(limited.diagnostics));
assert.equal(limited.schema.form.elements[0].label, 'First');
assert.ok(!Object.hasOwn(limited.schema.form.elements[0], 'ai'));
const required = applySchemaCommandBatch({
  schema: withLimits,
  baseRevision: getFormSchemaRevision(withLimits),
  operations: [{ command: 'update_field', field_key: 'alpha', remove: ['required'] }],
});
assert.equal(required.valid, false, 'an attribute the field needs is not taken out');
assert.match(required.diagnostics[0].message, /required/);

for (const operation of [
  { command: 'update_field', field_key: 'alpha' },
  { command: 'update_field', field_key: 'alpha', remove: [] },
  { command: 'update_field', field_key: 'alpha', remove: 'label' },
  { command: 'update_field', field_key: 'alpha', remove: [''] },
  { command: 'update_field', field_key: 'alpha', remove: ['data_name'] },
  { command: 'update_field', field_key: 'alpha', remove: ['nothing_like_it'] },
  { command: 'update_field', field_key: 'alpha', changes: { pattern: 'a' }, remove: ['pattern'] },
  { command: 'update_form', changes: null },
  { command: 'update_form', changes: [] },
  { command: 'update_form', changes: {} },
  { command: 'update_form', changes: { name: 'Good' }, patch: { name: 'Ignored' } },
  { command: 'update_field', field_key: 'alpha', patch: { label: 'Ignored' } },
  { command: 'update_field', field_key: 'alpha', changes: 'Ignored' },
  { command: 'update_field', field_key: 'alpha', changes: {} },
  { command: 'remove_field', field_key: '' },
  { command: 'move_field', field_key: 'gamma', position: { index: 0 } },
  {
    command: 'move_field',
    field_key: 'gamma',
    position: { before_key: 'alpha', after_key: 'beta' },
  },
  { command: 'set_title_field' },
  { command: 'set_status_field', field: false },
  { command: 'set_form_event_code' },
  { command: 'set_calculation', field_key: 'alpha' },
  { command: 'add_field', field: textField('delta'), parent_key: 42 },
  null,
  [],
]) {
  const rejected = applySchemaCommandBatch({
    schema: operationSchema,
    baseRevision: getFormSchemaRevision(operationSchema),
    operations: [{ command: 'update_form', changes: { name: 'Must roll back' } }, operation],
  });
  assert.equal(
    rejected.valid,
    false,
    `invalid operation must be rejected: ${JSON.stringify(operation)}`
  );
  assert.equal(rejected.schema, null);
  assert.equal(rejected.diagnostics[0].operationIndex, 1);
  assert.equal(operationSchema.form.name, 'Operations', 'invalid batches must stay atomic');
}

console.log('form authoring tests passed');

// Contract v4: a legacy command must fail, not silently change part of a batch.
for (const legacy of [
  { op: 'updateForm', changes: { name: 'Wrong' } },
  { command: 'updateForm', changes: { name: 'Wrong' } },
  { command: 'update_field', fieldKey: 'first_name', changes: { label: 'Wrong' } },
  { command: 'move_field', field_key: 'first_name', position: { afterKey: 'summary' } },
]) {
  const refused = applySchemaCommandBatch({
    schema: source,
    baseRevision: revision,
    operations: [{ command: 'update_form', changes: { name: 'Must roll back' } }, legacy],
  });
  assert.equal(refused.valid, false);
  assert.equal(refused.schema, null);
  assert.deepEqual(refused.semanticDiff, []);
  assert.equal(getFormSchemaRevision(source), revision);
}
for (const definition of context.commands) {
  assert.match(definition.name, /^[a-z]+(?:_[a-z]+)*$/);
  assert.ok(!Object.hasOwn(definition, 'op'));
  for (const name of Object.keys(definition.parameters)) assert.match(name, /^[a-z]+(?:_[a-z]+)*$/);
  if (definition.example) assert.equal(definition.example.command, definition.name);
}

import { getFormSchemaRevision } from '../utilities/schema-revision.js';
export { getFormSchemaRevision } from '../utilities/schema-revision.js';
import { authoredFields } from './authored-fields.js';
import { checkDraft, markKnownErrors } from './draft-checks.js';
import { findFieldReferences, whyNotRemoved } from './field-references.js';
import {
  PLAN_NODES,
  keepProperty,
  planNodeConfig,
  planNodesWith,
  tidyPlanNode,
  updatePlanNode,
} from './plan-questions.js';
import { oldNamesInEvents, renameReferences } from './renaming.js';
import { FIELD_SPECS } from '../schema/field-specs.js';
import { getValidOperators } from '../schema/operators.js';
import { getAllEventTypes } from '../engine/event-registry.js';
import { generateFreeKey } from '../utilities/hash.js';
import { flattenFields } from '../utilities/field-helpers.js';
import {
  getCalculationBuiltinCatalog,
  getCalculationReferenceCatalog,
} from '../utilities/calculation-editor.js';
import {
  getFormEventBuiltinCatalog,
  getFormEventReferenceCatalog,
} from '../utilities/form-event-editor.js';

const CONTAINER_TYPES = new Set(['Section', 'RepeatableSection', 'BuildingPlanSection']);
/** What names a field, or holds others: each has an operation of its own, or none. */
const KEPT_ATTRIBUTES = new Set(['type', 'key', 'data_name', 'elements']);
const FIELD_KEY_PARAMETER = Object.freeze({ type: 'string', minLength: 1 });
const CHANGES_PARAMETER = Object.freeze({ type: 'object', minProperties: 1 });
const PLAN_NODE_PARAMETERS = Object.freeze({
  plan_node: {
    type: ['object', 'null'],
    required: ['plan_key', 'node'],
    properties: {
      plan_key: FIELD_KEY_PARAMETER,
      node: { type: 'string', enum: PLAN_NODES },
    },
    description:
      "For a question of the author's inside a BuildingPlanSection: the plan's key, and the element the question is on. Every other key is then looked up among that element's questions. Left out for the form's own fields.",
  },
});
const PLACEMENT_PARAMETERS = Object.freeze({
  parent_key: { type: ['string', 'null'], minLength: 1 },
  position: {
    type: ['object', 'null'],
    properties: { before_key: FIELD_KEY_PARAMETER, after_key: FIELD_KEY_PARAMETER },
    maxProperties: 1,
    description: 'Use one sibling key, or omit position to append in the target container.',
  },
});
export const SCHEMA_COMMAND_CONTRACT_VERSION = 4;

export const SCHEMA_COMMANDS = Object.freeze([
  {
    name: 'update_form',
    description:
      'Update form attributes; elements, events, title_field and status_field use dedicated operations.',
    required: ['changes'],
    parameters: { changes: CHANGES_PARAMETER },
    example: { command: 'update_form', changes: { name: 'Renamed form' } },
  },
  {
    name: 'add_field',
    description:
      'Add a complete field matching fieldSpecs; leave its key out, and those of the fields in it: they are generated.',
    required: ['field'],
    parameters: {
      field: { type: 'object', minProperties: 1 },
      ...PLACEMENT_PARAMETERS,
      ...PLAN_NODE_PARAMETERS,
    },
  },
  {
    name: 'update_field',
    description:
      'Update an existing field by key: set attributes with changes, take them out with remove, or both; type changes require remove/add. With a new data_name the key stays, and the calculations and events that read the field are changed with it.',
    required: ['field_key'],
    requiredAny: ['changes', 'remove'],
    parameters: {
      field_key: FIELD_KEY_PARAMETER,
      changes: CHANGES_PARAMETER,
      remove: {
        type: 'array',
        minItems: 1,
        items: FIELD_KEY_PARAMETER,
        description:
          "Names of optional attributes to take out of the field, such as ['building_plan']. A required one is set to null instead.",
      },
      ...PLAN_NODE_PARAMETERS,
    },
    example: {
      command: 'update_field',
      field_key: 'existing-field-key',
      changes: { label: 'New label' },
    },
  },
  {
    name: 'move_field',
    description:
      'Move an existing field by key to a container/sibling position; a question of a building plan stays on its element.',
    required: ['field_key'],
    parameters: {
      field_key: FIELD_KEY_PARAMETER,
      ...PLACEMENT_PARAMETERS,
      ...PLAN_NODE_PARAMETERS,
    },
  },
  {
    name: 'remove_field',
    description: 'Remove an existing field by key only if it is unreferenced.',
    required: ['field_key'],
    parameters: { field_key: FIELD_KEY_PARAMETER, ...PLAN_NODE_PARAMETERS },
  },
  {
    name: 'update_plan_node',
    description:
      "Set how one element of a BuildingPlanSection works, besides its questions: canvas; system_bindings, by system field, to give its value to the elements inside; property_overrides, by property, for how a question from above is shown. Each entry is set whole; null takes it out; what isn't named stays.",
    required: ['plan_key', 'node', 'changes'],
    parameters: {
      ...PLAN_NODE_PARAMETERS.plan_node.properties,
      changes: CHANGES_PARAMETER,
    },
    example: {
      command: 'update_plan_node',
      plan_key: 'building-plan-key',
      node: 'rooms',
      changes: { property_overrides: { finish: { label: 'Finish of this room' } } },
    },
  },
  {
    name: 'set_title_field',
    description: 'Set a complete title field, or explicitly pass field: null to clear it.',
    required: ['field'],
    parameters: { field: { type: ['object', 'null'] } },
  },
  {
    name: 'set_status_field',
    description: 'Set a complete status field, or explicitly pass field: null to clear it.',
    required: ['field'],
    parameters: { field: { type: ['object', 'null'] } },
  },
  {
    name: 'set_calculation',
    description: 'Set a CalculatedField expression by key; null explicitly clears it.',
    required: ['field_key', 'expression'],
    parameters: {
      field_key: FIELD_KEY_PARAMETER,
      expression: { type: ['string', 'null'] },
      ...PLAN_NODE_PARAMETERS,
    },
  },
  {
    name: 'set_form_event_code',
    description: 'Set form event code; an empty string or null explicitly clears it.',
    required: ['code'],
    parameters: { code: { type: ['string', 'null'] } },
  },
]);

const CALCULATION_GUIDANCE = Object.freeze({
  version: 1,
  preferenceOrder: Object.freeze([
    'direct-expression',
    'builtin-expression',
    'multiline-javascript',
  ]),
  multilineResult: Object.freeze({
    builtin: 'SETRESULT',
    requiredCalls: 1,
    placement: 'final-statement',
  }),
  nonPreferredPatterns: Object.freeze(['iife']),
  examples: Object.freeze({
    direct: '$quantity * $unit_price',
    builtin: 'IF($eligible, $amount, 0)',
    multiline: `let age = null;
if ($birth_date) {
  const birth = new Date($birth_date);
  const today = new Date();
  age = today.getFullYear() - birth.getFullYear();
  const month = today.getMonth() - birth.getMonth();
  if (month < 0 || (month === 0 && today.getDate() < birth.getDate())) age--;
}
SETRESULT(age);`,
  }),
});

const EVENT_GUIDANCE = Object.freeze({
  version: 1,
  choiceValues: Object.freeze({
    single: Object.freeze({
      fieldTypes: Object.freeze(['SingleChoiceField', 'BooleanField']),
      builtin: 'CHOICEVALUE',
    }),
    multiple: Object.freeze({
      fieldTypes: Object.freeze(['MultiChoiceField']),
      builtin: 'CHOICEVALUES',
    }),
  }),
  conditionalMappings: Object.freeze({
    explicitNamedCases: true,
    explicitFallback: true,
  }),
  examples: Object.freeze({
    singleChoiceComparison: "CHOICEVALUE($birth_town) === 'loreto'",
    multipleChoiceComparison: "CHOICEVALUES($interests).includes('music')",
    conditionalChoiceMapping: `ON('change', 'birth_town', function () {
  SETVALUE(
    'comments',
    IF(
      CHOICEVALUE($birth_town) === 'loreto',
      'Hooola!',
      IF(CHOICEVALUE($birth_town) === 'recanati', 'Ciaooo', '')
    )
  );
});`,
  }),
});

function deepClone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function normalizeRootSchema(schema) {
  if (schema && schema.form && Array.isArray(schema.form.elements)) {
    return schema;
  }
  if (schema && Array.isArray(schema.elements)) {
    return { form: schema };
  }
  throw new Error('Expected a root schema containing form.elements or a form schema');
}

function toSerializable(value) {
  if (Array.isArray(value)) return value.map(toSerializable);
  if (!value || typeof value !== 'object') return typeof value === 'function' ? undefined : value;
  const result = {};
  for (const [key, entry] of Object.entries(value)) {
    const serialized = toSerializable(entry);
    if (serialized !== undefined) result[key] = serialized;
  }
  return result;
}

function indexFields(elements) {
  const byKey = new Map();
  function visit(list, parentKey = null) {
    if (!Array.isArray(list)) return;
    list.forEach((field, index) => {
      if (field?.key) byKey.set(field.key, { field, list, index, parentKey });
      if (CONTAINER_TYPES.has(field?.type)) visit(field.elements, field.key || null);
    });
  }
  visit(elements);
  return byKey;
}

/** Gives a new field, and those in it, the keys they lack; `taken`: the keys there are. */
function ensureFieldKeys(field, taken) {
  if (!field || typeof field !== 'object' || Array.isArray(field)) {
    throw new Error('Field must be an object');
  }
  if (!field.key && field.data_name) field.key = generateFreeKey(field.data_name, taken);
  if (field.key) taken.add(field.key);
  if (CONTAINER_TYPES.has(field.type)) {
    if (!Array.isArray(field.elements)) field.elements = [];
    field.elements.forEach((inner) => ensureFieldKeys(inner, taken));
  }
  return field;
}

/**
 * The fields an operation works on: the form's, or with `plan_node` the questions of one element of a
 * plan.
 */
function operationFields(form, planNode) {
  const { plan, config } = planNode ? planNodeConfig(form, planNode) : {};
  if (config) config.extra_elements ??= [];
  const elements = config?.extra_elements ?? form.elements;
  const fields = indexFields(elements);
  const place = plan ? `${plan.data_name}.${planNode.node}` : null;
  const listsAround = ({ parentKey }) => {
    const up = fields.get(parentKey);
    if (!up) return [];
    return [
      ...listsAround(up),
      ...(up.field.type === 'RepeatableSection' ? [up.field.data_name] : []),
    ];
  };
  return {
    plan,
    elements,
    fields,
    get(key) {
      const found = fields.get(key);
      if (found) return found;
      const elsewhere = planNodesWith(form, key).map((entry) => JSON.stringify(entry));
      const hint = elsewhere.length
        ? `. It is a question inside a building plan: give plan_node ${elsewhere.join(' or ')}`
        : '';
      throw new Error(`Field '${key}' was not found${place ? ` among those of ${place}` : hint}`);
    },
    /** Where in the plan a field is, the lists it is in included. */
    placeOf: (target) => place && [place, ...listsAround(target)].join('.'),
    isInList: (target) => listsAround(target).length > 0,
  };
}

function getInsertionPoint(elements, parentKey, position = {}) {
  let list = elements;
  if (parentKey) {
    const parent = indexFields(elements).get(parentKey)?.field;
    if (!parent || !CONTAINER_TYPES.has(parent.type)) {
      throw new Error(`Parent field '${parentKey}' is not a container`);
    }
    if (parent.type === 'BuildingPlanSection')
      throw new Error(
        `'${parent.data_name}' is a building plan, which has a structure of its own. A question of the author's goes on one of its elements: in place of parent_key, give plan_node { "plan_key": "${parentKey}", "node": "rooms" }, or another node`
      );
    if (!Array.isArray(parent.elements)) parent.elements = [];
    list = parent.elements;
  }

  if (position.before_key || position.after_key) {
    const siblingKey = position.before_key || position.after_key;
    const index = list.findIndex((field) => field?.key === siblingKey);
    if (index === -1) throw new Error(`Sibling field '${siblingKey}' was not found in the target`);
    return { list, index: position.before_key ? index : index + 1 };
  }
  return { list, index: list.length };
}

function mutationError(index, operation, error) {
  return {
    code: 'mutation_failed',
    severity: 'error',
    operationIndex: index,
    operation: operation?.command || null,
    message: error instanceof Error ? error.message : String(error),
    ...(error?.references ? { references: error.references } : {}),
  };
}

function validateMutationParameter(value, spec, path) {
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const types = Array.isArray(spec.type) ? spec.type : [spec.type];
  if (!types.includes(type)) throw new Error(`${path} must be ${types.join(' or ')}`);
  if (value === null) return;
  if (spec.minLength && value.length < spec.minLength) {
    throw new Error(`${path} must not be empty`);
  }
  if (spec.minItems && value.length < spec.minItems) {
    throw new Error(`${path} must not be empty`);
  }
  if (spec.items) {
    value.forEach((entry, index) =>
      validateMutationParameter(entry, spec.items, `${path}[${index}]`)
    );
  }
  if (spec.minProperties && Object.keys(value).length < spec.minProperties) {
    throw new Error(`${path} must be a non-empty object`);
  }
  if (spec.maxProperties && Object.keys(value).length > spec.maxProperties) {
    throw new Error(`${path} must specify at most one property`);
  }
  if (spec.enum && !spec.enum.includes(value)) {
    throw new Error(`${path} must be one of: ${spec.enum.join(', ')}`);
  }
  for (const name of spec.required ?? []) {
    if (!Object.hasOwn(value, name)) throw new Error(`${path} requires '${name}'`);
  }
  if (spec.properties) {
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(spec.properties, key)) {
        throw new Error(`Unexpected mutation parameter '${path}.${key}'`);
      }
      validateMutationParameter(value[key], spec.properties[key], `${path}.${key}`);
    }
  }
}

function validateMutationOperation(operation) {
  if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
    throw new Error('A mutation operation must be an object with a command property');
  }
  const definition = SCHEMA_COMMANDS.find(({ name }) => name === operation.command);
  if (!definition) throw new Error(`Unsupported mutation operation '${operation.command}'`);
  for (const name of definition.required) {
    if (!Object.hasOwn(operation, name) || operation[name] === undefined) {
      const example = definition.example ? ` Example: ${JSON.stringify(definition.example)}` : '';
      throw new Error(`${operation.command} requires '${name}'.${example}`);
    }
  }
  if (definition.requiredAny && !definition.requiredAny.some((name) => operation[name] != null)) {
    throw new Error(`${operation.command} requires ${definition.requiredAny.join(' or ')}`);
  }
  for (const name of Object.keys(operation)) {
    if (name === 'command') continue;
    if (!Object.hasOwn(definition.parameters, name)) {
      throw new Error(`Unexpected ${operation.command} parameter '${name}'`);
    }
    validateMutationParameter(
      operation[name],
      definition.parameters[name],
      `${operation.command}.${name}`
    );
  }
}

function applyMutation(root, operation) {
  validateMutationOperation(operation);
  const form = root.form;
  const { plan_node: planNode = null } = operation;
  switch (operation.command) {
    case 'update_form': {
      const forbidden = new Set(['elements', 'events', 'title_field', 'status_field']);
      for (const key of Object.keys(operation.changes)) {
        if (forbidden.has(key)) throw new Error(`update_form cannot change '${key}'`);
      }
      Object.assign(form, deepClone(operation.changes));
      return `Updated form attributes`;
    }
    case 'add_field': {
      const { fields, elements } = operationFields(form, planNode);
      const given = deepClone(operation.field);
      const field = ensureFieldKeys(
        given,
        // Those further in too: a condition can name them.
        new Set([...authoredFields(form), ...flattenFields([given])].map((entry) => entry?.key))
      );
      if (field.key && fields.has(field.key))
        throw new Error(`Field key '${field.key}' already exists`);
      if (
        field.data_name &&
        [...fields.values()].some((entry) => entry.field.data_name === field.data_name)
      ) {
        throw new Error(`Field data_name '${field.data_name}' already exists`);
      }
      const point = getInsertionPoint(
        elements,
        operation.parent_key || null,
        operation.position || {}
      );
      point.list.splice(point.index, 0, field);
      return `Added ${field.type || 'field'} '${field.data_name || field.key}'`;
    }
    case 'update_field': {
      const { fields, plan, get, placeOf, isInList } = operationFields(form, planNode);
      const target = get(operation.field_key);
      if (operation.changes?.type && operation.changes.type !== target.field.type) {
        throw new Error('Field type cannot be changed; remove and add the field explicitly');
      }
      const original = deepClone(target.field);
      const children = target.field.elements;
      const { changes = {}, remove = [] } = operation;
      const isRenamed = (changes.data_name ?? original.data_name) !== original.data_name;
      const references = isRenamed
        ? findFieldReferences(form, target.field, { place: placeOf(target) })
        : [];
      for (const name of remove) {
        if (KEPT_ATTRIBUTES.has(name)) throw new Error(`A field can't be without its '${name}'`);
        if (Object.hasOwn(changes, name))
          throw new Error(`'${name}' is both in changes and in remove`);
        if (!Object.hasOwn(target.field, name))
          throw new Error(`Field '${original.data_name}' has no '${name}' to remove`);
        delete target.field[name];
      }
      Object.assign(target.field, deepClone(changes));
      if (
        target.field.data_name !== original.data_name &&
        [...fields.values()].some(
          (entry) =>
            entry.field !== target.field && entry.field.data_name === target.field.data_name
        )
      ) {
        throw new Error(`Field data_name '${target.field.data_name}' already exists`);
      }
      if (CONTAINER_TYPES.has(target.field.type)) target.field.elements = children || [];
      target.field.key = original.key;
      const summary = `Updated field '${original.data_name}'`;
      if (target.field.data_name === original.data_name) return summary;
      const changed = renameReferences(references, target.field);
      if (plan && !isInList(target)) keepProperty(plan, original, target.field);
      return {
        summary,
        renamed: { from: original.data_name, to: target.field.data_name },
        ...(changed.length ? { references: changed } : {}),
      };
    }
    case 'move_field': {
      const { elements, get } = operationFields(form, planNode);
      const target = get(operation.field_key);
      const descendants = new Set(
        flattenFields(target.field.elements || [])
          .map((field) => field?.key)
          .filter(Boolean)
      );
      if (operation.parent_key && descendants.has(operation.parent_key)) {
        throw new Error('A field cannot be moved into one of its descendants');
      }
      target.list.splice(target.index, 1);
      const point = getInsertionPoint(
        elements,
        operation.parent_key || null,
        operation.position || {}
      );
      point.list.splice(point.index, 0, target.field);
      return `Moved field '${target.field.data_name}'`;
    }
    case 'remove_field': {
      const { plan, get, placeOf } = operationFields(form, planNode);
      const target = get(operation.field_key);
      const { message, references } = whyNotRemoved(form, target.field, placeOf(target)) ?? {};
      if (message) throw Object.assign(new Error(message), { references });
      target.list.splice(target.index, 1);
      if (plan) tidyPlanNode(plan, planNode.node);
      return `Removed field '${target.field.data_name}'`;
    }
    case 'update_plan_node':
      return updatePlanNode(form, operation);
    case 'set_title_field':
      form.title_field = deepClone(operation.field ?? null);
      return 'Updated title field';
    case 'set_status_field':
      form.status_field = deepClone(operation.field ?? null);
      return 'Updated status field';
    case 'set_calculation': {
      const target = operationFields(form, planNode).get(operation.field_key).field;
      if (target.type !== 'CalculatedField') {
        throw new Error(`Field '${operation.field_key}' is not a CalculatedField`);
      }
      target.calculate = operation.expression;
      return `Updated calculation '${target.data_name}'`;
    }
    case 'set_form_event_code':
      form.events = operation.code ? { ...(form.events || {}), code: operation.code } : null;
      return 'Updated form event code';
    default:
      throw new Error(`Unsupported mutation operation '${operation.command}'`);
  }
}

/** Return the installed-version authoring capabilities and complete schema context. */
export function getFormAuthoringContext({ schema, coreVersion = null }) {
  const root = normalizeRootSchema(schema);
  const fieldSpecs = Object.fromEntries(
    Object.entries(FIELD_SPECS).map(([type, spec]) => [type, toSerializable(spec.attributes)])
  );
  const operators = Object.fromEntries(
    Object.keys(FIELD_SPECS).map((type) => [type, getValidOperators(type)])
  );
  const calculations = flattenFields(root.form.elements)
    .filter((field) => field?.type === 'CalculatedField')
    .map((field) => ({
      fieldKey: field.key,
      fieldDataName: field.data_name,
      references: getCalculationReferenceCatalog({
        schema: root,
        fieldDataName: field.data_name,
        includeRestricted: true,
        includeCollections: true,
      }),
    }));
  return {
    contractVersion: SCHEMA_COMMAND_CONTRACT_VERSION,
    coreVersion,
    revision: getFormSchemaRevision(root),
    schema: deepClone(root),
    commands: deepClone(SCHEMA_COMMANDS),
    fieldSpecs,
    operators,
    eventTypes: getAllEventTypes(),
    eventGuidance: deepClone(EVENT_GUIDANCE),
    calculationBuiltins: getCalculationBuiltinCatalog(),
    calculationGuidance: {
      ...deepClone(CALCULATION_GUIDANCE),
      repeatableCollections: {
        context: 'calculation-only',
        requiresRecordEvaluator: true,
        directSectionReference: true,
        literalTargetDataName: true,
        examples: ["REPEATABLEVALUES($tasks, 'cost')", "REPEATABLESUM($tasks, 'cost')"],
      },
    },
    formSettings: {
      measurement_system: { values: ['si', 'imperial'], default: 'si' },
      repeatable_recalculation: { values: ['automatic', 'confirm'], default: 'automatic' },
    },
    eventBuiltins: getFormEventBuiltinCatalog(),
    eventReferences: getFormEventReferenceCatalog({ schema: root }),
    calculations,
  };
}

/** Resolve whether the complete form may be sent to a cloud AI provider. */
export function getFormAICloudPolicy(schema) {
  const root = normalizeRootSchema(schema);
  const cloudBlockers = [];
  const consentReasons = [];
  if (root.form.ai?.allowCloud === false) cloudBlockers.push({ scope: 'form' });
  if (root.form.ai?.requiresConsent === true) consentReasons.push({ scope: 'form' });
  for (const field of authoredFields(root.form)) {
    const identity = field?.key || field?.data_name || 'unknown-field';
    if (field?.ai?.allowCloud === false) cloudBlockers.push({ scope: 'field', key: identity });
    if (field?.ai?.requiresConsent === true) consentReasons.push({ scope: 'field', key: identity });
  }
  return {
    allowCloud: cloudBlockers.length === 0,
    requiresConsent: consentReasons.length > 0,
    cloudBlockers,
    consentReasons,
  };
}

/** Validate a complete authoring draft without creating or applying mutations. */
export function validateFormAuthoringSchema({ schema, security }) {
  const root = normalizeRootSchema(schema);
  const diagnostics = checkDraft(root, security);
  return {
    valid: !diagnostics.some((diagnostic) => diagnostic.severity === 'error'),
    revision: getFormSchemaRevision(root),
    diagnostics,
  };
}

/**
 * Apply and fully validate a semantic mutation batch without mutating the input schema.
 * What was done is in `semanticDiff`, one entry for each operation; that of a field with a new data name
 * has `renamed`, and in `references` the path of each calculation, condition or event changed with it.
 * @param {{ schema: object, baseRevision: string, operations: object[], security?: object, allowKnownErrors?: boolean }} options
 *   `allowKnownErrors`: what was wrong with the form already doesn't stop the batch, for an author who
 *   puts one thing right at a time. Such an error is still among the diagnostics, with `known`.
 */
export function applySchemaCommandBatch({
  schema,
  baseRevision,
  operations,
  security,
  allowKnownErrors = false,
}) {
  const root = normalizeRootSchema(schema);
  const currentRevision = getFormSchemaRevision(root);
  if (baseRevision !== currentRevision) {
    return {
      valid: false,
      schema: null,
      revision: currentRevision,
      semanticDiff: [],
      diagnostics: [
        {
          code: 'stale_schema_revision',
          severity: 'error',
          message: `Expected revision '${currentRevision}', received '${baseRevision}'`,
        },
      ],
    };
  }
  if (!Array.isArray(operations) || operations.length === 0) {
    return {
      valid: false,
      schema: null,
      revision: currentRevision,
      semanticDiff: [],
      diagnostics: [
        {
          code: 'empty_mutation_batch',
          severity: 'error',
          message: 'At least one operation is required',
        },
      ],
    };
  }

  const draft = deepClone(root);
  const semanticDiff = [];
  for (let index = 0; index < operations.length; index += 1) {
    try {
      const done = applyMutation(draft, operations[index]);
      semanticDiff.push({
        index,
        command: operations[index]?.command,
        ...(typeof done === 'string' ? { summary: done } : done),
      });
    } catch (error) {
      return {
        valid: false,
        schema: null,
        revision: currentRevision,
        semanticDiff: [],
        diagnostics: [mutationError(index, operations[index], error)],
      };
    }
  }

  let diagnostics = checkDraft(draft, security);
  if (allowKnownErrors)
    diagnostics = markKnownErrors(diagnostics, checkDraft(deepClone(root), security));
  const renamed = semanticDiff.flatMap(({ index, renamed: names }) =>
    names ? [{ index, ...names }] : []
  );
  diagnostics.push(...oldNamesInEvents(draft.form, renamed));
  const valid = !diagnostics.some(({ severity, known }) => severity === 'error' && !known);
  return {
    valid,
    schema: valid ? draft : null,
    revision: valid ? getFormSchemaRevision(draft) : currentRevision,
    semanticDiff: valid ? semanticDiff : [],
    diagnostics,
  };
}

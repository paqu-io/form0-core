import { planElements } from '../schema/building-plan-event-names.js';
import { expandBuildingPlanSchema } from '../schema/building-plan-expander.js';
import { validateSchema } from '../schema/schema-validator.js';
import { analyzeCalculationExpression } from '../utilities/calculation-editor.js';
import { flattenFields } from '../utilities/field-helpers.js';
import { analyzeFormEventCode } from '../utilities/form-event-editor.js';

const invalidSchema = (message) => ({
  code: 'schema_validation_failed',
  severity: 'error',
  message,
});

/** Every field of the plans, those in their authors' lists too. */
const entriesIn = (fields = []) =>
  fields.flatMap((entry) => [entry, ...entriesIn(entry.children ?? [])]);

/** Has a sentence say the plans' fields as their authors named them, not as they are stored. */
function createAuthorNames(plans) {
  const authored = new Map();
  for (const { repeatables } of plans)
    for (const node of repeatables)
      for (const entry of [node, ...entriesIn(node.fields)]) {
        authored.set(entry.key, entry.originalKey ?? entry.originalDataName);
        authored.set(entry.dataName, entry.originalDataName);
      }
  const stored = [...authored.keys()].sort((a, b) => b.length - a.length);
  return (text) => stored.reduce((said, name) => said.replaceAll(name, authored.get(name)), text);
}

/** What is wrong with the calculations of an author's questions inside the plans. */
function planCalculationIssues({ schema, buildingPlanMeta }, security, named) {
  const found = new Map();
  for (const plan of buildingPlanMeta)
    for (const { node, element, isOpened } of planElements(plan)) {
      if (!isOpened) continue;
      for (const { field, binding, dataName, originalDataName } of entriesIn(node.fields)) {
        // The outside of a wall has the same calculation as the side in the room.
        if (field.type !== 'CalculatedField' || binding?.outside) continue;
        const { issues } = analyzeCalculationExpression({
          expression: field.calculate,
          schema,
          fieldDataName: dataName,
          securityConfig: security,
        });
        // Names are translated in what can be read: without that, each would be unknown too.
        const unread = issues.filter(({ code }) => code === 'invalid_syntax');
        for (const { index: _index, length: _length, ...issue } of unread.length
          ? unread
          : issues) {
          const source = `calculation:${plan.dataName}.${element}.${originalDataName}`;
          const said = { ...issue, message: named(issue.message), source };
          if (issue.symbol) said.symbol = named(issue.symbol);
          found.set(JSON.stringify(said), said);
        }
      }
    }
  return [...found.values()];
}

/** The form as it opens, with its building plans compiled; what stops that is an issue. */
function checkPlans(root, security) {
  let expanded;
  try {
    expanded = expandBuildingPlanSchema(structuredClone({ form: { ...root.form, events: null } }));
  } catch (error) {
    return [invalidSchema(error.message)];
  }
  if (expanded.buildingPlanMeta.length === 0) return [];
  const named = createAuthorNames(expanded.buildingPlanMeta);
  const issues = [];
  try {
    validateSchema(expanded.schema.form);
  } catch (error) {
    issues.push(invalidSchema(named(error.message)));
  }
  return [...issues, ...planCalculationIssues(expanded, security, named)];
}

/** Each thing a diagnostic says is wrong: the validator says all of a form's in one message. */
const saidIn = ({ source = '', message }) =>
  message
    .split('\n')
    .filter((line) => !line.startsWith('Validation failed with '))
    .map((line) => `${source}: ${line.replace(/^\d+\. /, '')}`);

/**
 * The same diagnostics, with `known` on each error that says nothing new.
 * @param {object[]} diagnostics
 * @param {object[]} before what was wrong with the form earlier
 */
export function markKnownErrors(diagnostics, before) {
  const known = new Set(before.filter(({ severity }) => severity === 'error').flatMap(saidIn));
  return diagnostics.map((diagnostic) =>
    diagnostic.severity === 'error' && saidIn(diagnostic).every((said) => known.has(said))
      ? { ...diagnostic, known: true }
      : diagnostic
  );
}

/**
 * All that is wrong with a form as its author has it now: with an error among it, the form doesn't
 * open, or a calculation or its events can't work.
 * @param {{ form: object }} root
 * @param {object} [security]
 * @returns {object[]}
 */
export function checkDraft(root, security) {
  const diagnostics = [];
  try {
    validateSchema(root.form);
  } catch (error) {
    diagnostics.push(invalidSchema(error.message));
  }
  for (const field of flattenFields(root.form.elements)) {
    if (field?.type !== 'CalculatedField') continue;
    const analysis = analyzeCalculationExpression({
      expression: field.calculate,
      schema: root,
      fieldDataName: field.data_name,
      securityConfig: security,
    });
    diagnostics.push(
      ...analysis.issues.map((issue) => ({ ...issue, source: `calculation:${field.data_name}` }))
    );
  }
  // What is wrong with the form as it is written is said once.
  if (!diagnostics.some(({ code }) => code === 'schema_validation_failed'))
    diagnostics.push(...checkPlans(root, security));
  const eventAnalysis = analyzeFormEventCode({
    code: root.form.events?.code || '',
    schema: root,
    securityConfig: security,
  });
  diagnostics.push(...eventAnalysis.issues.map((issue) => ({ ...issue, source: 'form-events' })));
  return diagnostics;
}

import { normalizeFieldValue } from '../../utilities/field-value-normalization.js';
import { validateFieldValue } from '../../schema/field-value-registry.js';
import { planIssue } from '../model.js';
import { said } from '../refusal-words.js';

/**
 * Answers given to a command by the name of their field in the form (`room_name`), checked before
 * core sees them: an operation stores any name and any value it is given.
 *
 * A choice is its id, or `{ other: 'text' }` where the field takes one; a length is in metres,
 * whatever unit the form shows it in.
 */

const NOT_ANSWERED = new Set([
  'CalculatedField',
  'LabelField',
  'TitleField',
  'Section',
  'RepeatableSection',
  'BuildingPlanSection',
]);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** `{ other: 'Cellar' }` as the form keeps it. */
const withOther = (value) =>
  isObject(value) && Object.keys(value).length === 1 && typeof value.other === 'string'
    ? { choice: [], other: [{ label: value.other }] }
    : value;

/** What a field takes, for whoever gave it something else. */
function expected({ type, choices, allow_other: other, min, max, format }) {
  return {
    type,
    ...(choices ? { choices: choices.map(({ value, label }) => ({ value, label })) } : {}),
    ...(other ? { other: true } : {}),
    ...(min != null ? { min } : {}),
    ...(max != null ? { max } : {}),
    ...(format === 'integer' ? { integer: true } : {}),
  };
}

const shownValue = (value) => (typeof value === 'string' ? value : JSON.stringify(value));

/**
 * @param {object} node the element's node in the plan's metadata
 * @param {Record<string, unknown>} answers by the field's name
 * @param {(field: object) => boolean} takes whether this command can set the field
 * @returns {{ values: Record<string, unknown>, issues: object[] }} the answers as core keeps them
 */
export function checkedAnswers(node, answers, takes) {
  const settable = node.fields.filter(
    (field) => !NOT_ANSWERED.has(field.type) && !field.field.read_only && takes(field)
  );
  const values = {};
  const issues = [];
  for (const [name, given] of Object.entries(answers)) {
    const field = settable.find((entry) => entry.originalDataName === name);
    if (!field) {
      issues.push(
        planIssue(
          'unknown_field',
          said('There is no field {field} to set here.', { field: name }),
          null,
          {
            fields: settable.map((entry) => entry.originalDataName),
          }
        )
      );
      continue;
    }
    let value = null;
    let wrong = false;
    try {
      value = normalizeFieldValue(field.field, withOther(given));
      wrong = Boolean(validateFieldValue(field.field, value));
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      wrong = true;
    }
    if (wrong)
      issues.push(
        planIssue(
          'invalid_answer',
          said('{value} is not an answer for {field}.', { value: shownValue(given), field: name }),
          null,
          { field: name, expected: expected(field.field) }
        )
      );
    else values[name] = value;
  }
  return { values, issues };
}

import { normalizeFieldValue } from '../../utilities/field-value-normalization.js';
import { validateFieldValue } from '../../schema/field-value-registry.js';
import { BUILDING_PLAN_MEASURES } from '../../schema/building-plan-measures.js';
import { planIssue } from '../model.js';
import { said } from '../refusal-words.js';
import { expectedAnswer, takesAnswers } from './element-fields.js';
import { readLength } from './lengths.js';

/**
 * Answers given to a command by the name of their field in the form (`room_name`), checked before
 * core sees them: an operation stores any name and any value it is given.
 *
 * A choice is its id, or `{ other: 'text' }` where the field takes one; a length is in
 * metres, whatever unit the form shows it in, or a text with its unit; null empties an answer.
 */

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** `{ other: 'Cellar' }` as the form keeps it. */
const withOther = (value) =>
  isObject(value) && Object.keys(value).length === 1 && typeof value.other === 'string'
    ? { choice: [], other: [{ label: value.other }] }
    : value;

const shownValue = (value) => (typeof value === 'string' ? value : JSON.stringify(value));

/** The field of `node` a command names, or the issue that there is none to answer. */
export function namedField(node, name, takes = () => true) {
  const fields = node.fields.filter((entry) => takesAnswers(entry) && takes(entry));
  const entry = fields.find(({ originalDataName }) => originalDataName === name);
  if (entry) return { entry, issue: null };
  const text = said('There is no field {field} to set here.', { field: name });
  const issue = planIssue('unknown_field', text, null, {
    field: name,
    fields: fields.map(({ originalDataName }) => originalDataName),
  });
  return { entry: null, issue };
}

/**
 * @param {object} node the element's node in the plan's metadata
 * @param {Record<string, unknown>} answers by the field's name
 * @param {(entry: object) => boolean} [takes] whether this command can set the field
 * @returns {{ answers: Array<{ entry: object, value: unknown }>, issues: object[] }} the answers as
 *   core keeps them
 */
export function checkedAnswers(node, answers, takes) {
  const checked = [];
  const issues = [];
  for (const [name, given] of Object.entries(answers)) {
    const { entry, issue } = namedField(node, name, takes);
    if (issue) {
      issues.push(issue);
      continue;
    }
    let value = null;
    let wrong = false;
    try {
      const measure = Object.hasOwn(BUILDING_PLAN_MEASURES, entry.originalDataName);
      value = normalizeFieldValue(entry.field, measure ? readLength(given) : withOther(given));
      wrong = Boolean(validateFieldValue(entry.field, value));
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      wrong = true;
    }
    if (wrong) {
      const text = said('{value} is not an answer for {field}.', {
        value: shownValue(given),
        field: name,
      });
      issues.push(
        planIssue('invalid_answer', text, null, { field: name, expected: expectedAnswer(entry) })
      );
    } else checked.push({ entry, value });
  }
  return { answers: checked, issues };
}

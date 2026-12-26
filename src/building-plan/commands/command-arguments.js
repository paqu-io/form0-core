import { isPoint } from '../geometry.js';
import { own, planIssue } from '../model.js';
import { said } from '../refusal-words.js';

/**
 * A command's arguments against its definition (`definitions.js`), before the plan is touched:
 * every one that is wrong is said at once. Core stores what an operation gives it, so a name or a
 * type nobody checks would be kept, and answered "applied".
 */

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string';
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

const onlyHas = (value, keys) =>
  isObject(value) && Object.keys(value).every((k) => keys.includes(k));

/** What each type is, and the sentence for a value that isn't. */
const TYPES = {
  id: [(value) => isText(value) && value !== '', '{argument} must be an id.'],
  length: [isNumber, '{argument} must be a number of metres.'],
  point: [
    (value) => onlyHas(value, ['x', 'y']) && isPoint(value),
    '{argument} must be a point: its x and y in metres.',
  ],
  rectangle: [
    (value) =>
      onlyHas(value, ['x', 'y', 'width', 'height']) &&
      isPoint(value) &&
      isNumber(value.width) &&
      isNumber(value.height) &&
      value.width > 0 &&
      value.height > 0,
    '{argument} must be a rectangle: its x, y, width and height in metres.',
  ],
  yesNo: [(value) => typeof value === 'boolean', '{argument} must be yes or no.'],
  text: [isText, '{argument} must be text.'],
  values: [isObject, '{argument} must give each answer by the name of its field.'],
};

function problem({ name, type, choices, min, above }, value) {
  const refuse = (text, params = {}) =>
    planIssue('invalid_argument', said(text, { argument: name, ...params }), null, {
      argument: name,
      ...(choices ? { choices } : {}),
    });
  if (type === 'oneOf')
    return choices.includes(value)
      ? null
      : refuse('{argument} must be one of these: {choices}.', { choices: choices.join(', ') });
  const [is, sentence] = TYPES[type];
  if (!is(value)) return refuse(sentence);
  if (above != null && !(value > above))
    return refuse('{argument} must be more than {limit}.', { limit: above });
  if (min != null && value < min)
    return refuse('{argument} must be at least {limit}.', { limit: min });
  return null;
}

/**
 * @param {{ arguments: object[] }} definition
 * @param {object} command `{ command, ...arguments }`; one given as null counts as not given
 * @returns {object[]} the issues, none when every argument is right
 */
export function argumentIssues(definition, command) {
  const issues = [];
  const known = definition.arguments;
  for (const [name, value] of Object.entries(command)) {
    if (name === 'command' || value == null) continue;
    const argument = known.find((entry) => entry.name === name);
    const issue = argument
      ? problem(argument, value)
      : planIssue(
          'unknown_argument',
          said('This command does not take {argument}.', { argument: name }),
          null,
          { argument: name, takes: known.map((entry) => entry.name) }
        );
    if (issue) issues.push(issue);
  }
  for (const { name, required } of known)
    if (required && (!own(command, name) || command[name] == null))
      issues.push(
        planIssue(
          'missing_argument',
          said('This command needs {argument}.', { argument: name }),
          null,
          {
            argument: name,
          }
        )
      );
  return issues;
}

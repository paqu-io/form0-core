/**
 * The form's commands (2026-12-26), as data: the same shape as `BUILDING_PLAN_COMMANDS`, so that a
 * typed line, a help and an AI's tools are made from both. Each says in English what it does, for a
 * program or an AI that sends it as data.
 *
 * Argument types: `oneOf` (`choices`), `name` (of a field, a section or a list, or a row's id),
 * `list` (its name), `row` (its id), `element` (of the plan: its id), `values` (answers by their
 * field's name), `text`, `yesNo`; the plan's commands have more (`describe-commands.js`).
 */
export const RECORD_COMMANDS = Object.freeze([
  {
    name: 'inspect',
    description:
      'Reads the form, or the open row: its fields with their answers, or only what is named.',
    arguments: [
      {
        name: 'what',
        type: 'oneOf',
        choices: ['outline', 'problems', 'last'],
        description:
          'outline: the fields the form shows now. problems: what to fix before saving. last: all that the last command changed.',
      },
      {
        name: 'name',
        type: 'name',
        description: 'What to read: a field, in full, a section, a list or a row.',
      },
    ],
  },
  {
    name: 'set',
    description: 'Answers a field, or several.',
    arguments: [
      {
        name: 'values',
        type: 'values',
        required: true,
        description: "The answers. A row's field needs its row open.",
      },
    ],
  },
  {
    name: 'clear',
    description: "Empties a field's answer.",
    arguments: [{ name: 'field', type: 'name', required: true, description: "The field's name." }],
  },
  {
    name: 'add_row',
    description: 'Adds a row to a list and opens it; it is in the form after save_row.',
    arguments: [
      { name: 'list', type: 'list', required: true, description: 'The list.' },
      { name: 'values', type: 'values', description: "The row's first answers." },
    ],
  },
  {
    name: 'open_row',
    description: 'Opens a row, to change it.',
    arguments: [{ name: 'row', type: 'row', required: true, description: 'The row.' }],
  },
  {
    name: 'save_row',
    description: 'Checks the open row and puts it in the form.',
    arguments: [],
  },
  {
    name: 'cancel_row',
    description: 'Closes the open row and drops what was done in it.',
    arguments: [],
  },
  {
    name: 'remove_row',
    description: 'Removes a row, with the rows inside it.',
    arguments: [{ name: 'row', type: 'row', required: true, description: 'The row.' }],
  },
  {
    name: 'answer',
    description: 'Answers the open question. Until then, only inspect works beside it.',
    arguments: [
      {
        name: 'choice',
        type: 'text',
        required: true,
        description: "The choice's id, or cancel to close the question.",
      },
      {
        name: 'text',
        type: 'text',
        description: 'What to write, when the question asks for it (input).',
      },
      {
        name: 'question',
        type: 'text',
        description: "The question's id; not needed for the open one.",
      },
    ],
  },
  {
    name: 'save',
    description: 'Checks the form and saves it.',
    arguments: [
      {
        name: 'draft',
        type: 'yesNo',
        description:
          'Saves unfinished work, whatever is left to fix. A later save without it makes the draft a finished record.',
      },
    ],
  },
]);

const isText = (value) => typeof value === 'string' && value !== '';
/** A row can have a number for an id. */
const isId = (value) => isText(value) || Number.isFinite(value);
const TYPES = {
  oneOf: (value, { choices }) => choices.includes(value),
  name: isId,
  list: isText,
  row: isId,
  element: isText,
  // The plan's name for one.
  id: isText,
  text: (value) => typeof value === 'string',
  yesNo: (value) => typeof value === 'boolean',
  values: (value) =>
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length > 0,
};

/** Whether an argument can take a value; one given as null counts as not given. */
export const takesValue = (argument, value) => TYPES[argument.type](value, argument);

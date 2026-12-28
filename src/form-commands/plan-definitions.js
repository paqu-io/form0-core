import { BUILDING_PLAN_COMMANDS } from '../building-plan/commands/definitions.js';
import { RECORD_COMMANDS } from './definitions.js';

/** The kinds of the plan's elements that `inspect` lists by themselves: `what: 'doors'`. */
export const LISTED_KINDS = Object.freeze({
  rooms: 'room',
  walls: 'wall',
  doors: 'door',
  windows: 'window',
  columns: 'column',
  beams: 'beam',
});

/**
 * The commands of a form with a building plan (2026-12-26): the form's and the plan's, in one list.
 * Some are about both, by what they name, and marked `both`: `inspect`, `set`, `clear`, `add_row` and
 * `remove_row`; `answer` goes to whichever asked. The rest of the plan's are as they are, marked
 * `plan`: the plan checks and carries them out.
 */

const ELEMENT = {
  name: 'element',
  type: 'element',
  description: "The element of the plan; without it, the fields are the form's.",
};
/** One of the plan's own arguments, as it describes it. */
const given = (command, name) =>
  BUILDING_PLAN_COMMANDS.find((entry) => entry.name === command).arguments.find(
    (argument) => argument.name === name
  );

const BOTH = {
  inspect: ({ arguments: [what, name] }) => ({
    arguments: [
      {
        ...what,
        choices: [...what.choices, 'plan', 'fields', 'floors', ...Object.keys(LISTED_KINDS)],
        description: `${what.description} floors: the floors of the building plan. plan: a floor with every element. fields: what set takes on an element, with its answers. rooms, walls, doors, windows, columns, beams: only those, of every floor, or of the floor, room or wall named.`,
      },
      {
        ...name,
        description:
          'What to read: a field, in full, a section, a list, the building plan, a row or an element of the plan.',
      },
      given('inspect', 'room'),
    ],
  }),
  set: ({ arguments: takes }) => ({
    description: 'Answers a field, or several, of the form or of an element of the plan.',
    arguments: [ELEMENT, ...takes, given('set', 'anchor'), given('set', 'room')],
  }),
  clear: ({ arguments: takes }) => ({ arguments: [ELEMENT, ...takes, given('set', 'room')] }),
  add_row: ({ description, arguments: [list, ...others] }) => ({
    description: `${description} A list of what is in the plan has its row at once, with nothing to open or save.`,
    arguments: [
      list,
      {
        ...ELEMENT,
        description: 'For a list in the plan: the element it is of, or the row it is in.',
      },
      ...others,
    ],
  }),
  remove_row: () => ({}),
};
const SHARED = new Set(['inspect', 'set', 'add_row', 'answer']);

const WITH_PLAN = Object.freeze([
  ...RECORD_COMMANDS.map((definition) => {
    const both = BOTH[definition.name];
    return both ? { ...definition, ...both(definition), both: true } : definition;
  }),
  ...BUILDING_PLAN_COMMANDS.filter(({ name }) => !SHARED.has(name)).map((definition) => ({
    ...definition,
    plan: true,
  })),
]);

/**
 * @param {object | null} plan `readFormPlan`'s
 * @param {object[]} [saving] what `save` takes besides, for the host that stores the record
 */
export const commandsFor = (plan, saving = []) =>
  (plan ? WITH_PLAN : RECORD_COMMANDS).map((definition) =>
    definition.name === 'save' && saving.length
      ? { ...definition, arguments: [...saving, ...definition.arguments] }
      : definition
  );

import { flattenFields } from '../utilities/field-helpers.js';
import { planScopes } from './plan-scopes.js';

/** Where a condition, a form link or one of its defaults names a field of this form. */
const NAMING = new Set(['field_id', 'field_key', 'destination_field_id', 'form_link_field_key']);

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const variable = (name) => new RegExp(`\\$${escaped(name)}(?![A-Za-z0-9_])`, 'g');
const eventTarget = (name) =>
  new RegExp(`((?:ON|OFF)\\(\\s*['"][^'"]+['"]\\s*,\\s*)(['"])${escaped(name)}\\2`, 'g');
const setTarget = (name) => new RegExp(`(SETVALUE\\(\\s*)(['"])${escaped(name)}\\2`, 'g');
/** `'beds'` in `REPEATABLESUM($rooms, 'beds')`, with the name of the list. */
const summed = (name) =>
  new RegExp(`(REPEATABLE(?:SUM|VALUES)\\(\\s*\\$(\\w+)\\s*,\\s*)(['"])${escaped(name)}\\3`, 'g');

/** Whether an expression or the form's code names a field; `isOwn`: what a name means nearer there. */
function isNamedIn(code, { key, data_name: name }, isOwn = () => false) {
  if (typeof code !== 'string') return false;
  if (name && [...code.matchAll(summed(name))].some(([, , list]) => !isOwn(list))) return true;
  const names = [key, name].filter((one) => one && !isOwn(one));
  return names.some(
    (one) =>
      variable(one).test(code) ||
      new RegExp(`(?:ON|OFF|SETVALUE)\\([^)]*['"]${escaped(one)}['"]`).test(code)
  );
}

/** The same code with the field's new name. */
function renamedIn(code, before, after, isOwn = () => false) {
  let renamed = code;
  if (before.data_name) {
    if (!isOwn(before.data_name))
      renamed = renamed.replace(variable(before.data_name), () => `$${after.data_name}`);
    renamed = renamed.replace(summed(before.data_name), (all, start, list, quote) =>
      isOwn(list) ? all : `${start}${quote}${after.data_name}${quote}`
    );
  }
  for (const part of ['data_name', 'key']) {
    if (!before[part] || isOwn(before[part])) continue;
    for (const pattern of [eventTarget(before[part]), setTarget(before[part])])
      renamed = renamed.replace(
        pattern,
        (_all, start, quote) => start + quote + after[part] + quote
      );
  }
  return renamed;
}

/**
 * Where a form names one of its fields: in conditions, titles, form links, calculations and the code
 * of its events, also inside its building plans, unless the name is one of the plan's own there.
 * @param {object} form
 * @param {{ key: string, data_name: string }} field as it is named; it can have another name by now
 * @param {{ except?: object, scopes?: Map }} [options] `except`: a part of the form that isn't
 *   looked in; `scopes`: the form's `planScopes`, when more than one field is looked for
 * @returns {{ path: string, rename: (field: object) => void }[]} `rename` throws where the new name
 *   means something else
 */
export function findFieldReferences(
  form,
  field,
  { except = null, scopes = planScopes(form, except) } = {}
) {
  const names = new Set([field.key, field.data_name].filter(Boolean));
  const found = { conditions: [], titles: [], calculations: [] };

  function look(value, path, around) {
    if (!value || typeof value !== 'object' || value === except) return;
    const scope = scopes.get(value) ?? around;
    if (Array.isArray(value)) {
      value.forEach((entry, index) => look(entry, `${path}[${index}]`, scope));
      return;
    }
    const isThis = (named) => names.has(named) && !scope?.keys.has(named);
    for (const [part, entry] of Object.entries(value))
      if (NAMING.has(part) && isThis(entry))
        found.conditions.push({
          path: `${path}.${part}`,
          rename: ({ key }) => {
            value[part] = key;
          },
        });
    if (value.type === 'TitleField' && value.elements?.some(isThis))
      found.titles.push({
        path: `${path}.elements`,
        rename: ({ key }) => {
          value.elements = value.elements.map((entry) => (isThis(entry) ? key : entry));
        },
      });
    const isOwn = (name) => scope?.names.has(name) === true;
    const place = scope ? `${scope.place}.${value.data_name}` : value.data_name;
    if (value.type === 'CalculatedField' && isNamedIn(value.calculate, field, isOwn))
      found.calculations.push({
        path: `CalculatedField:${place}`,
        rename: (after) => {
          if (isOwn(after.data_name))
            throw new Error(
              `Field '${field.data_name}' can't be named '${after.data_name}': the calculation of ${place} reads it, and there '${after.data_name}' is another field, of the building plan`
            );
          value.calculate = renamedIn(value.calculate, field, after, isOwn);
        },
      });
    for (const [part, entry] of Object.entries(value)) look(entry, `${path}.${part}`, scope);
  }

  look(form, 'form', null);
  const { events } = form;
  const inEvents = {
    path: 'form.events.code',
    rename: (after) => {
      events.code = renamedIn(events.code, field, after);
    },
  };
  return [
    ...found.conditions,
    ...found.titles,
    ...found.calculations,
    ...(isNamedIn(events?.code, field) ? [inEvents] : []),
  ];
}

/**
 * What stops a field from being removed: what still reads it, or a field in it.
 * @returns {string | null}
 */
export function whyNotRemoved(form, field) {
  const options = { except: field, scopes: planScopes(form, field) };
  for (const inside of [field, ...flattenFields(field.elements)]) {
    const paths = findFieldReferences(form, inside, options).map(({ path }) => path);
    if (paths.length === 0) continue;
    const which =
      inside === field
        ? `Field '${field.data_name}' is`
        : `Field '${field.data_name}' can't be removed: '${inside.data_name}' in it is`;
    return `${which} still referenced by: ${[...new Set(paths)].join(', ')}`;
  }
  return null;
}

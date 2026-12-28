import { createFieldNames, placed } from './field-names.js';
import { planScopes } from './plan-scopes.js';

/** Where a condition, a form link, one of its defaults or a plan's placement names a field by key. */
const NAMING = new Set([
  'field_id',
  'field_key',
  'destination_field_id',
  'form_link_field_key',
  'section_key',
]);

/**
 * Where a form names one of its fields: in conditions, titles, form links, calculations and the code
 * of its events, also inside its building plans, unless the name is another field's there.
 * @param {object} form
 * @param {{ key: string, data_name: string }} field as the form has it now, before it is changed
 * @param {{ place?: string | null, except?: object, scopes?: Map }} [options] `place`: where in a
 *   plan the field is, `drawing.rooms`, or in a list there, `drawing.rooms.defects`; `except`: a part
 *   of the form that isn't looked in; `scopes`: the form's `planScopes`, to look for several fields
 * @returns {{ path: string, rename: (field: object) => boolean }[]} `rename` says whether it changed
 *   anything, and throws where the new name means something else
 */
export function findFieldReferences(
  form,
  field,
  { place = null, except = null, scopes = planScopes(form, except) } = {}
) {
  const names = createFieldNames(field, place);
  const { data_name: before } = field;
  const found = { conditions: [], titles: [], calculations: [] };

  function look(value, path, around) {
    if (!value || typeof value !== 'object' || value === except) return;
    const scope = scopes.get(value) ?? around;
    if (Array.isArray(value)) {
      value.forEach((entry, index) => look(entry, `${path}[${index}]`, scope));
      return;
    }
    for (const [part, entry] of Object.entries(value))
      if (NAMING.has(part) && names.isKey(entry, scope))
        found.conditions.push({
          path: `${path}.${part}`,
          rename: (after) => {
            if (entry === after.key) return false;
            value[part] = after.key;
            return true;
          },
        });
    if (value.type === 'TitleField' && value.elements?.some((entry) => names.isKey(entry, scope)))
      found.titles.push({
        path: `${path}.elements`,
        rename: (after) => {
          const named = value.elements;
          value.elements = named.map((entry) => (names.isKey(entry, scope) ? after.key : entry));
          return value.elements.some((entry, index) => entry !== named[index]);
        },
      });
    if (value.type === 'CalculatedField' && names.isInCode(value.calculate, scope)) {
      const where = placed(value, scope?.places.at(-1));
      found.calculations.push({
        path: `CalculatedField:${where}`,
        rename: (after) => {
          if (names.isTaken(after.data_name, scope))
            throw new Error(
              `Field '${before}' can't be named '${after.data_name}': the calculation of ${where} reads it, and there '${after.data_name}' is another field, of the building plan`
            );
          const { calculate } = value;
          value.calculate = names.renameInCode(calculate, after, scope);
          return value.calculate !== calculate;
        },
      });
    }
    for (const [part, entry] of Object.entries(value)) look(entry, `${path}.${part}`, scope);
  }

  look(form, 'form', null);
  const { events } = form;
  const inEvents = {
    path: 'form.events.code',
    rename: (after) => {
      const { code } = events;
      events.code = names.renameInCode(code, after, scopes.get(events));
      return events.code !== code;
    },
  };
  return [
    ...found.conditions,
    ...found.titles,
    ...found.calculations,
    ...(names.isInCode(events?.code, scopes.get(events)) ? [inEvents] : []),
  ];
}

/** A field with all in it, each with the place it is in. */
const withInner = (field, place) => [
  { field, place },
  ...(field.elements ?? []).flatMap((inner) =>
    withInner(inner, place && field.type === 'RepeatableSection' ? placed(field, place) : place)
  ),
];

/**
 * What stops a field from being removed: what still reads it, or a field in it.
 * @param {object} form
 * @param {object} field
 * @param {string | null} [place] where in a plan it is, as for `findFieldReferences`
 * @returns {{ message: string, references: string[] } | null} `references`: the path of each reader
 */
export function whyNotRemoved(form, field, place = null) {
  const scopes = planScopes(form, field);
  for (const inner of withInner(field, place)) {
    const options = { place: inner.place, except: field, scopes };
    const paths = findFieldReferences(form, inner.field, options).map(({ path }) => path);
    if (paths.length === 0) continue;
    const which =
      inner.field === field
        ? `Field '${field.data_name}' is`
        : `Field '${field.data_name}' can't be removed: '${inner.field.data_name}' in it is`;
    const references = [...new Set(paths)];
    return { message: `${which} still referenced by: ${references.join(', ')}`, references };
  }
  return null;
}

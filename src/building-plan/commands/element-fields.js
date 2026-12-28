import { forEachConditionReference } from '../../engine/condition-context.js';
import { evaluateConditions } from '../../engine/conditions.js';
import { BUILDING_PLAN_MEASURES } from '../../schema/building-plan-measures.js';
import { getBuildingPlanFieldState } from '../transactions.js';

/**
 * An element's fields as the commands see them: the ones a person could answer in its row. Not
 * those core writes (a wall's length, the ids), nor one the form hides: an answer to it would be
 * stored, and do nothing. A question in a Section its author hides is still taken as shown: the
 * plan's metadata has the fields, not the Sections they are in.
 */

const NOT_ANSWERED = new Set([
  'CalculatedField',
  'LabelField',
  'TitleField',
  'Section',
  'RepeatableSection',
  'BuildingPlanSection',
]);
const MANAGED = new Set(['storage', 'geometry', 'derived', 'reference']);

/** Whether a field takes answers at all, whatever the row holds. */
export const takesAnswers = ({ type, field, binding }) =>
  !NOT_ANSWERED.has(type) &&
  !field.read_only &&
  !MANAGED.has(binding?.role) &&
  !MANAGED.has(binding?.storageRole);

function fieldIndex(meta) {
  const index = {};
  const add = (fields) => {
    for (const entry of fields) {
      index[entry.field.key] = entry;
      index[entry.dataName] = entry;
      add(entry.children || []);
    }
  };
  for (const node of meta.repeatables) add(node.fields);
  return index;
}

/**
 * Whether a field's condition holds with these values, and the fields it reads. A condition on a
 * field outside the plan can't be told here: the host's last evaluation of the row is used.
 */
function condition(entry, property, { values, index, evaluated, otherwise }) {
  const conditions = entry.field[property];
  if (!conditions) return { holds: otherwise, reads: [] };
  const reads = [];
  forEachConditionReference(conditions, ({ field_id: id }) => reads.push(index[id]));
  if (reads.some((read) => !read)) return { holds: evaluated ?? otherwise, reads: [] };
  const fields = Object.fromEntries(
    Object.entries(index).map(([name, { field }]) => [name, field])
  );
  return {
    holds: evaluateConditions(conditions, values, fields),
    reads: [...new Set(reads.map(({ originalDataName }) => originalDataName))],
  };
}

/**
 * What stops a field from being answered now, with `values` (the row's, as edited): `hidden` or
 * `readOnly`, with the fields that decide it; null when nothing does.
 */
export function whatStops(entry, { values, row, meta }) {
  const index = fieldIndex(meta);
  const { dataName, field } = entry;
  const shown = condition(entry, 'visible_conditions', {
    values,
    index,
    evaluated: row.visible?.[dataName],
    otherwise: field.visible !== false,
  });
  if (!shown.holds) return { hidden: true, reads: shown.reads };
  const locked = condition(entry, 'read_only_conditions', {
    values,
    index,
    evaluated: row.read_only?.[dataName],
    otherwise: false,
  });
  return locked.holds ? { readOnly: true, reads: locked.reads } : null;
}

/** What a field takes, for whoever is to answer it. */
export function expectedAnswer({ field, originalDataName }, t = (text) => text) {
  const { type, choices, allow_other: other, min, max, format } = field;
  return {
    type,
    ...(BUILDING_PLAN_MEASURES[originalDataName] ? { unit: 'm' } : {}),
    ...(choices
      ? { choices: choices.map(({ value, label }) => ({ value, label: t(label) })) }
      : {}),
    ...(other ? { other: true } : {}),
    ...(min != null ? { min } : {}),
    ...(max != null ? { max } : {}),
    ...(format === 'integer' ? { integer: true } : {}),
  };
}

/** A stored answer as a command gives it: a choice by its id, one written in as `{ other }`. */
export function plainAnswer(value) {
  if (value == null || typeof value !== 'object') return value ?? null;
  const others = value.other || [];
  if (Array.isArray(value.choice))
    return value.choice[0]?.value ?? (others[0] ? { other: others[0].label } : null);
  if (Array.isArray(value.choices) && !others.length)
    return value.choices.map((entry) => entry.value);
  return value;
}

/**
 * Whether a field follows another's answer now (`true`) or has its own (`false`); null for one
 * that follows none, which is all but a few (a floor's defaults, on its rooms and walls).
 */
export function followsAnother(entry, path, { meta, record, plan }) {
  // An author's own row.
  if (!path) return null;
  const state = getBuildingPlanFieldState(meta, record, plan, path, entry.dataName);
  return state?.inheritable ? state.source?.mode !== 'override' : null;
}

/**
 * The fields of an element's row that can be answered now.
 * @param {{ node: object, path: object[], row: object, values: object, bySide: string[] }} place
 *   `answersPlace`'s
 * @param {{ meta: object, record: object, plan: object }} context
 * @param {(text: string) => string} t the plan's language
 * @returns {object[]} `field` is the name `set` takes, `value` what it would take to give the same
 *   answer; `inherited` where the answer may follow another (a floor's default)
 */
export function elementFields(place, context, t) {
  const { node, path, row, values, bySide } = place;
  const { meta } = context;
  return node.fields
    .filter((entry) => takesAnswers(entry) && !bySide.includes(entry.originalDataName))
    .filter((entry) => !whatStops(entry, { values, row, meta }))
    .map((entry) => {
      const inherited = followsAnother(entry, path, context);
      return {
        field: entry.originalDataName,
        // The unit a form shows it in is the form's: here a length is in metres.
        label: t((entry.field.label || '').replace(/\s*[[(](?:m|mm)[\])]$/, '')),
        value: plainAnswer(row.values[entry.dataName]),
        ...(inherited == null ? {} : { inherited }),
        ...expectedAnswer(entry, t),
      };
    });
}

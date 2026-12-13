import { expandBuildingPlanSchema } from '../schema/building-plan-expander.js';
import {
  buildingPlanEventNames,
  findBuildingPlanEventClashes,
} from '../schema/building-plan-event-names.js';
import { eventFormNames, findEventNameIssues } from '../engine/event-code-names.js';

/**
 * For the authoring check (2026-12-12): the names a form's events code can use, its plans' names
 * as the author writes them included, and the problems with the names the code uses: a name the
 * form doesn't have, SETVALUE on a field the plan writes, a name that names more than one thing.
 * @param {string} code The events code as the author wrote it.
 * @param {Object} form The form, its plans as authored or already expanded.
 */
export function analyzeEventCodeNames(code, form) {
  let expandedForm = form;
  let metas = [];
  try {
    // Without the events code, so a clash is reported here instead of thrown.
    const expanded = expandBuildingPlanSchema({ form: { ...form, events: null } });
    expandedForm = expanded.schema.form;
    metas = expanded.buildingPlanMeta;
  } catch {
    // The schema's own validation reports a plan that doesn't expand.
  }
  const table = buildingPlanEventNames(metas);
  const known = eventFormNames(expandedForm);
  for (const name of table.fields.keys()) known.fields.add(name);
  for (const name of table.repeatables.keys()) known.repeatables.add(name);
  const written = new Map(table.written);
  const fieldsByName = new Map();
  for (const [name, entries] of table.fields) {
    if (entries.length === 1 && entries[0].isWritten) written.set(name, name);
    fieldsByName.set(name, entries[0].field);
  }
  return {
    known,
    fieldsByName,
    issues: findEventNameIssues(code, known, written),
    clashes: findBuildingPlanEventClashes(
      code,
      metas,
      eventFormNames(expandedForm, { plans: false }),
      table
    ),
  };
}

/**
 * For the event reference list (2026-12-13): the fields of a form's plans that events can name, by
 * the names the author writes. Left out: the plan's JSON, and a name that belongs to more than one
 * field (two plan fields, or a plan field and one outside the plan), which events refuse.
 * @param {Object} form The form, its plans as authored or already expanded.
 * @returns {{name: string, field: Object, parentPath: string[], plan: string, element: string, written: boolean}[]}
 */
export function buildingPlanEventReferences(form) {
  let expanded;
  try {
    expanded = expandBuildingPlanSchema({ form: { ...form, events: null } });
  } catch {
    // The schema's own validation reports a plan that doesn't expand.
    return [];
  }
  const outside = eventFormNames(expanded.schema.form, { plans: false }).fields;
  const { fields } = buildingPlanEventNames(expanded.buildingPlanMeta);
  return [...fields]
    .filter(([name, entries]) => entries.length === 1 && !entries[0].isJson && !outside.has(name))
    .map(([name, [entry]]) => ({
      name,
      field: entry.field,
      parentPath: entry.parentPath,
      plan: entry.plan,
      element: entry.element,
      written: entry.isWritten,
    }));
}

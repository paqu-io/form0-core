import { planElements } from '../schema/building-plan-event-names.js';
import { expandBuildingPlanSchema } from '../schema/building-plan-expander.js';
import { flattenFields } from '../utilities/field-helpers.js';

/** A list's own fields: those in its Sections too, not those of the lists in it. */
const fieldsOfList = (elements) =>
  (elements ?? []).flatMap((field) =>
    field.type === 'Section' ? fieldsOfList(field.elements) : [field]
  );

/**
 * What a name means to the questions inside a form's building plans, where the plan's own come first:
 * those of the element a question is on, of what that is in, and of the lists around it. Only what
 * isn't among them is the form's.
 * @param {object} form
 * @param {object} [except] a part of the form whose plans aren't looked at: they can be broken
 * @returns {Map<object, { names: Set<string>, keys: Set<string>, place: string }>} by the part of the
 *   form it holds for, with what is in that; `place`: `drawing.rooms`
 */
export function planScopes(form, except = null) {
  const scopes = new Map();
  const left = new Set(except ? [except, ...flattenFields(except.elements)] : []);

  function addLists(elements, around) {
    for (const field of elements ?? []) {
      if (field.type === 'Section') addLists(field.elements, around);
      if (field.type !== 'RepeatableSection') continue;
      const own = fieldsOfList(field.elements);
      const scope = {
        names: new Set([...around.names, ...own.map((entry) => entry.data_name)]),
        keys: new Set([...around.keys, ...own.map((entry) => entry.key)]),
        place: `${around.place}.${field.data_name}`,
      };
      scopes.set(field.elements, scope);
      if (field.title_field) scopes.set(field.title_field, scope);
      addLists(field.elements, scope);
    }
  }

  for (const plan of flattenFields(form.elements)) {
    if (plan?.type !== 'BuildingPlanSection' || !plan.node_overrides || left.has(plan)) continue;
    const { buildingPlanMeta } = expandBuildingPlanSchema({ form: { elements: [plan] } });
    const [meta] = buildingPlanMeta;
    for (const { node, element, isOpened } of planElements(meta)) {
      const config = isOpened && plan.node_overrides[element];
      if (!config) continue;
      const around = meta.repeatables
        .filter(({ path }) => path.every((part, index) => part === node.path[index]))
        .flatMap(({ fields }) => fields ?? []);
      const scope = {
        names: new Set(around.map(({ originalDataName }) => originalDataName)),
        keys: new Set(around.map(({ originalKey }) => originalKey)),
        place: `${plan.data_name}.${element}`,
      };
      scopes.set(config, scope);
      addLists(config.extra_elements, scope);
    }
  }
  return scopes;
}

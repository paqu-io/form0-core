import { buildingPlanEventNames, planElements } from '../schema/building-plan-event-names.js';
import { expandBuildingPlanSchema } from '../schema/building-plan-expander.js';
import { flattenFields } from '../utilities/field-helpers.js';

/**
 * @typedef {object} PlanScope What names mean in one part of a form. Each means a question by where
 *   it is, `drawing.rooms.note`; a name that isn't here is the form's.
 * @property {Map<string, string>} names by data name, as calculations and events have it
 * @property {Map<string, string>} keys by key, as conditions have it
 * @property {string[]} places where the names come from, the nearest last: `drawing.rooms`
 */

/** A list's own fields: those in its Sections too, not those of the lists in it. */
const fieldsOfList = (elements) =>
  (elements ?? []).flatMap((field) =>
    field.type === 'Section' ? fieldsOfList(field.elements) : [field]
  );

const sectionsIn = (elements) =>
  (elements ?? []).flatMap((field) =>
    field.type === 'Section' ? [field, ...sectionsIn(field.elements)] : []
  );

/** The question an entry of a plan's metadata stands for: a wall's outside has the same ones. */
const questionOf = ({ binding, originalDataName }) =>
  (binding?.outside && binding.sourceOriginalDataName) || originalDataName;

/** The scope in a list of a plan, and in the lists in it. */
function addLists(scopes, elements, around) {
  for (const field of elements ?? []) {
    if (field.type === 'Section') addLists(scopes, field.elements, around);
    if (field.type !== 'RepeatableSection') continue;
    const place = `${around.places.at(-1)}.${field.data_name}`;
    const own = fieldsOfList(field.elements);
    const meaning = (part) => own.map((entry) => [entry[part], `${place}.${entry.data_name}`]);
    const scope = {
      names: new Map([...around.names, ...meaning('data_name')]),
      keys: new Map([...around.keys, ...meaning('key')]),
      places: [...around.places, place],
    };
    scopes.set(field.elements, scope);
    if (field.title_field) scopes.set(field.title_field, scope);
    addLists(scopes, field.elements, scope);
  }
}

/** The scope on each element of a plan that its author gave something to. */
function addElements(scopes, plan, meta) {
  const elements = planElements(meta);
  for (const { node, element, isOpened } of elements) {
    const config = isOpened && plan.node_overrides[element];
    if (!config) continue;
    const scope = { names: new Map(), keys: new Map(), places: [] };
    const around = elements
      .filter(({ node: { path } }) => path.every((part, index) => part === node.path[index]))
      .sort((a, b) => a.node.path.length - b.node.path.length);
    for (const above of around) {
      const place = `${plan.data_name}.${above.element}`;
      scope.places.push(place);
      for (const entry of above.node.fields ?? []) {
        scope.names.set(entry.originalDataName, `${place}.${questionOf(entry)}`);
        // No condition can read the outside of a wall.
        if (!entry.binding?.outside)
          scope.keys.set(entry.originalKey, `${place}.${entry.originalDataName}`);
      }
    }
    // A Section isn't read by its name, but `property_overrides` places questions in it.
    for (const section of sectionsIn(config.extra_elements))
      scope.keys.set(section.key, `${scope.places.at(-1)}.${section.data_name}`);
    scopes.set(config, scope);
    addLists(scopes, config.extra_elements, scope);
  }
}

/** In the code of the form's events a plan's name is used alone, where nothing else has it. */
function eventScope(form, metas) {
  const stored = new Map();
  const visit = (entries, place) => {
    for (const entry of entries ?? []) {
      const question = `${place}.${questionOf(entry)}`;
      stored.set(entry.dataName, question);
      visit(entry.children, question);
    }
  };
  for (const meta of metas)
    for (const { node, element } of planElements(meta))
      visit(node.fields, `${meta.dataName}.${element}`);
  const own = new Set(flattenFields(form.elements).map((field) => field?.data_name));
  const names = new Map();
  for (const [name, entries] of buildingPlanEventNames(metas).fields) {
    const meant = new Set(entries.map(({ dataName }) => stored.get(dataName)));
    if (meant.size === 1 && !own.has(name)) names.set(name, [...meant][0]);
  }
  return { names, keys: new Map(), places: [] };
}

/**
 * What a name means in the parts of a form that see its building plans: inside them the plan's own
 * come first, those of the element a question is on, of what that is in, and of the lists around it.
 * @param {object} form
 * @param {object} [except] a part of the form whose plans aren't looked at: they can be broken
 * @returns {Map<object, PlanScope>} by the part of the form it holds for, with what is in that
 */
export function planScopes(form, except = null) {
  const scopes = new Map();
  const left = new Set(except ? [except, ...flattenFields(except.elements)] : []);
  const metas = [];
  for (const plan of flattenFields(form.elements)) {
    if (plan?.type !== 'BuildingPlanSection' || !plan.node_overrides || left.has(plan)) continue;
    const { buildingPlanMeta } = expandBuildingPlanSchema({ form: { elements: [plan] } });
    metas.push(...buildingPlanMeta);
    addElements(scopes, plan, buildingPlanMeta[0]);
  }
  if (metas.length && form.events) scopes.set(form.events, eventScope(form, metas));
  return scopes;
}

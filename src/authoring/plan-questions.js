import { BUILDING_PLAN_BLUEPRINT } from '../schema/building-plan-blueprint.js';
import { flattenFields } from '../utilities/field-helpers.js';

/** The elements of a plan an author can add questions to: `floors`, `rooms`, `walls`, … */
export const PLAN_NODES = Object.freeze(Object.keys(BUILDING_PLAN_BLUEPRINT.nodes));

/** What an author can set on an element besides adding questions, each a name with its value. */
const PLAN_NODE_SETTINGS = Object.freeze(['canvas', 'system_bindings', 'property_overrides']);

const plansOf = (form) =>
  flattenFields(form.elements).filter((field) => field?.type === 'BuildingPlanSection');

/** The settings of one element of a plan, made if there are none. */
export function planNodeConfig(form, { plan_key: planKey, node }) {
  const plan = plansOf(form).find(({ key }) => key === planKey);
  if (!plan) throw new Error(`'${planKey}' is not the key of a building plan of this form`);
  if (!PLAN_NODES.includes(node))
    throw new Error(`'${node}' is not an element of a plan: ${PLAN_NODES.join(', ')}`);
  plan.node_overrides ??= {};
  plan.node_overrides[node] ??= {};
  return { plan, config: plan.node_overrides[node] };
}

/**
 * Sets or takes out entries of an element's settings, leaving the others as they are.
 * @param {object} form
 * @param {{ plan_key: string, node: string, changes: object }} operation `changes`: by setting, each
 *   entry with its new value, whole, or null to take it out
 */
export function updatePlanNode(form, { plan_key: planKey, node, changes }) {
  const { plan, config } = planNodeConfig(form, { plan_key: planKey, node });
  for (const [setting, entries] of Object.entries(changes)) {
    if (setting === 'extra_elements')
      throw new Error(
        'update_plan_node does not change questions: use add_field, update_field, move_field and remove_field with plan_node'
      );
    if (!PLAN_NODE_SETTINGS.includes(setting))
      throw new Error(`'${setting}' is not one of: ${PLAN_NODE_SETTINGS.join(', ')}`);
    if (!entries || typeof entries !== 'object' || Array.isArray(entries))
      throw new Error(
        `'${setting}' must be an object with each entry to change, null to take it out`
      );
    config[setting] ??= {};
    for (const [name, value] of Object.entries(entries)) {
      if (value !== null) config[setting][name] = structuredClone(value);
      else if (Object.hasOwn(config[setting], name)) delete config[setting][name];
      else throw new Error(`${plan.data_name}.${node} has no '${name}' in its ${setting}`);
    }
  }
  tidyPlanNode(plan, node);
  return `Updated ${Object.keys(changes).join(', ')} of ${plan.data_name}.${node}`;
}

/** Leaves nothing of an element's settings when they are empty, as before anything was added. */
export function tidyPlanNode(plan, node) {
  const config = plan.node_overrides[node];
  for (const [name, value] of Object.entries(config))
    if (value == null || Object.keys(value).length === 0) delete config[name];
  if (Object.keys(config).length === 0) delete plan.node_overrides[node];
  if (Object.keys(plan.node_overrides).length === 0) plan.node_overrides = null;
}

/** The `plan_node` to give for a question the form itself doesn't have, if it is a plan's. */
export function planNodesWith(form, key) {
  return plansOf(form).flatMap((plan) =>
    PLAN_NODES.filter((node) =>
      flattenFields(plan.node_overrides?.[node]?.extra_elements).some((field) => field.key === key)
    ).map((node) => ({ plan_key: plan.key, node }))
  );
}

/**
 * Has a renamed question of a plan keep the property it is known by elsewhere, which is its own name
 * unless it says another: the elements inside that get their answer from it, and how it is shown there.
 */
export function keepProperty(plan, before, field) {
  const name = before.data_name;
  if (field.building_plan?.property) return;
  const isNamed = Object.values(plan.node_overrides).some(
    (config) =>
      Object.hasOwn(config?.property_overrides ?? {}, name) ||
      flattenFields(config?.extra_elements).some(
        ({ data_name: own, building_plan: binding }) =>
          binding?.inherit_to && (binding.property ?? own) === name
      )
  );
  if (isNamed || field.building_plan?.inherit_to)
    field.building_plan = { ...field.building_plan, property: name };
}

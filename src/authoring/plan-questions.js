import { BUILDING_PLAN_BLUEPRINT } from '../schema/building-plan-blueprint.js';
import { flattenFields } from '../utilities/field-helpers.js';

/** The elements of a plan an author can add questions to: `floors`, `rooms`, `walls`, … */
export const PLAN_NODES = Object.freeze(Object.keys(BUILDING_PLAN_BLUEPRINT.nodes));

const plansOf = (form) =>
  flattenFields(form.elements).filter((field) => field?.type === 'BuildingPlanSection');

/** The settings of one element of a plan, made if there are none. */
export function planNodeConfig(form, { planKey, node }) {
  const plan = plansOf(form).find(({ key }) => key === planKey);
  if (!plan) throw new Error(`'${planKey}' is not the key of a building plan of this form`);
  if (!PLAN_NODES.includes(node))
    throw new Error(`'${node}' is not an element of a plan: ${PLAN_NODES.join(', ')}`);
  plan.node_overrides ??= {};
  plan.node_overrides[node] ??= {};
  return { plan, config: plan.node_overrides[node] };
}

/** Leaves nothing of an element's settings when they are empty, as before anything was added. */
export function tidyPlanNode(plan, node) {
  const config = plan.node_overrides[node];
  for (const [name, value] of Object.entries(config))
    if (value == null || Object.keys(value).length === 0) delete config[name];
  if (Object.keys(config).length === 0) delete plan.node_overrides[node];
  if (Object.keys(plan.node_overrides).length === 0) plan.node_overrides = null;
}

/** The `planNode` to give for a question the form itself doesn't have, if it is a plan's. */
export function planNodesWith(form, key) {
  return plansOf(form).flatMap((plan) =>
    PLAN_NODES.filter((node) =>
      flattenFields(plan.node_overrides?.[node]?.extra_elements).some((field) => field.key === key)
    ).map((node) => ({ planKey: plan.key, node }))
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

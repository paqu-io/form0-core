import { copyBuildingPlanData as copy } from './model.js';

/**
 * The plans each open editor went through, earliest first: the plan it opened on, then the plan
 * after each change. Kept out of the session's `getState()`; a drag back reads them
 * (`derive/entry-return.js`).
 */
export function createEntryPlans() {
  const plans = new WeakMap();
  return {
    /** An editor (`scope`) opened on `plan`. */
    open(scope, plan) {
      plans.set(scope, [copy(plan)]);
    },
    /** A change made `plan`: each open editor in `scopes` went through it. */
    remember(scopes, plan) {
      const entry = copy(plan);
      for (const scope of scopes) plans.get(scope).push(entry);
    },
    /** The plans the editor `scope` went through. */
    of: (scope) => plans.get(scope),
  };
}

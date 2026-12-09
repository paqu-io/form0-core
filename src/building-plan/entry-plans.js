import { copyBuildingPlanData as copy } from './model.js';
import { entryChangeKind } from './derive/entry-return.js';

/**
 * The plans each open editor went through, earliest first: the plan it opened on, then the plan
 * after each change, each as `{plan, kind}` with the kind of change that made it (`opened`, then
 * `entryChangeKind`). Kept out of the session's `getState()`; a drag back reads them
 * (`derive/entry-return.js`).
 */
export function createEntryPlans() {
  const plans = new WeakMap();
  return {
    /** An editor (`scope`) opened on `plan`. */
    open(scope, plan) {
      plans.set(scope, [{ plan: copy(plan), kind: 'opened' }]);
    },
    /** A change (`operation`, when known) made `plan`: each open editor in `scopes` went through it. */
    remember(scopes, plan, operation = null) {
      const entry = { plan: copy(plan), kind: entryChangeKind(operation) };
      for (const scope of scopes) plans.get(scope).push(entry);
    },
    /** The plans the editor `scope` went through. */
    of: (scope) => plans.get(scope),
  };
}

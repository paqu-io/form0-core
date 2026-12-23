import { copyBuildingPlanData as copy } from './model.js';
import { entryChangeKind } from './derive/entry-return.js';

/**
 * The plans each open editor went through, earliest first: the plan it opened on, then the plan
 * after each change, each as `{plan, kind, drag}` with the kind of change that made it (`opened`,
 * then `entryChangeKind`) and the wall or corner drag, when the next can go on with it
 * (`derive/drags-in-a-row.js`). Kept out of the session's `getState()`; a drag back reads them
 * (`derive/entry-return.js`).
 */
export function createEntryPlans() {
  const plans = new WeakMap();
  return {
    /** An editor (`scope`) opened on `plan`. */
    open(scope, plan) {
      plans.set(scope, [{ plan: copy(plan), kind: 'opened', drag: null }]);
    },
    /**
     * A change (`operation`, when known) made `plan`: each open editor in `scopes` went through it.
     * `drag`: the operation, when it is a drag by hand that asked nothing.
     */
    remember(scopes, plan, operation = null, drag = null) {
      const entry = { plan: copy(plan), kind: entryChangeKind(operation), drag: copy(drag) };
      for (const scope of scopes) plans.get(scope).push(entry);
    },
    /** The next drag goes on with none before it (a drag means something else from now on). */
    endRows(scopes) {
      for (const scope of scopes) {
        const entries = plans.get(scope);
        entries.push({ ...entries.pop(), drag: null });
      }
    },
    /** The plans the editor `scope` went through. */
    of: (scope) => plans.get(scope),
  };
}

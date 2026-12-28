import { answered } from '../form-session/whole-plan.js';
import { areJsonValuesEqual } from '../utilities/value-equality.js';
import { formChanges } from './form-changes.js';

/**
 * Whether the form says anything else than when it was opened or last saved: in its answers, its
 * rows, also one still open, or its plan. What was undone or answered back is no change.
 * @param {object} context
 * @param {object} context.form `readFormFields`'
 * @param {object | null} context.plan `readFormPlan`'s
 * @param {object} context.view `createFormView`'s
 * @param {boolean} context.hasUnsaved the form began with answers that no save has kept
 */
export function createUnsavedChanges({ form, plan, view, hasUnsaved }) {
  const read = () => {
    const now = view.now();
    const floors = plan ? answered(now.state.repeatable?.[plan.key] ?? []) : [];
    return { now, floors };
  };
  let saved = read();
  let isBehind = hasUnsaved;
  return {
    /** The form opened: what its own code did meanwhile is no change of anyone's. */
    opened: () => void (saved = read()),
    /** What there is now is in the file. */
    saved() {
      saved = read();
      isBehind = false;
    },
    exist() {
      if (isBehind) return true;
      const { now, floors } = read();
      const { created, changed, removed } = formChanges(form, saved.now, now);
      return (
        [created, changed, removed].some((list) => list.length > 0) ||
        !areJsonValuesEqual(floors, saved.floors)
      );
    },
  };
}

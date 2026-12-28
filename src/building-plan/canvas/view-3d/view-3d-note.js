import { planText } from '../plan-text.js';

const MOST_NAMED = 3;

/** One thing by name, a few by their names, more by how many. */
function counted(things, one, some, many) {
  if (!things.length) return null;
  if (things.length === 1) return planText(one, { name: things[0].name });
  if (things.length > MOST_NAMED) return planText(many, { count: things.length });
  return planText(some, { names: things.map(({ name }) => name).join(', ') });
}

/**
 * What the 3D view leaves out, said once however many there are: for want of a
 * height ("D1 isn't drawn until its height is known", "D1, W2 aren't …", "5 doors, windows or
 * beams aren't …"), and floors for want of a story elevation; the one shown without it keeps every
 * other floor out.
 * @param {{ floorId: string, notDrawn: Array<{ name: string }>,
 *   noLevel?: Array<{ id: string, name: string }> }} view core's
 * @returns {string | null}
 */
export function view3dNote({ floorId, notDrawn, noLevel = [] }) {
  const floors = noLevel.some(({ id }) => id === floorId)
    ? planText('plan.view3d.noLevelOwn')
    : counted(noLevel, 'plan.view3d.noLevel', 'plan.view3d.noLevelSome', 'plan.view3d.noLevelMany');
  const heights = counted(
    notDrawn,
    'plan.front.notDrawn',
    'plan.view3d.notDrawnSome',
    'plan.view3d.notDrawnMany'
  );
  return [heights, floors].filter(Boolean).join(' · ') || null;
}

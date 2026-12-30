/**
 * What a frontend's panel offers for the plan as it is (a phone's, under the plan): with nothing
 * selected the drawing tools, with an element selected what can be done to it. `runPlanAction` does
 * them; three are the frontend's own, since they concern its form: 'open' (the room selected),
 * 'details' (the fields of what is selected, or open) and 'remove' (which its form confirms).
 */
import { planText } from './plan-text.js';
import { entryElement, selectedInside } from './summary.js';

/** Those a frontend does itself. */
export const FRONTEND_ACTIONS = Object.freeze(['open', 'details', 'remove']);

const TOOLS = { room: 'draw-room', wall: 'draw-wall', beam: 'draw-beam' };

/**
 * The drawing tools: all of them wherever it is, those that don't apply there disabled; on Front
 * and in 3D, which edit nothing, every one.
 */
function toolActions(view, edits, locked, looks) {
  const tool = (id, allowed) => ({
    id,
    on: view.mode === (TOOLS[id] || id),
    disabled: locked || !allowed,
  });
  return [
    { ...tool('select', true), disabled: looks },
    tool('room', edits.canDrawRoom),
    tool('wall', edits.canDrawWall),
    tool('column', edits.canDrawColumn),
    tool('beam', edits.canDrawBeam),
    { id: 'details' },
  ];
}

/**
 * What can be done to the element selected, by its kind. With a floor open only its rooms are
 * edited: one inside a room, selected from the list of issues, has the others disabled.
 */
function elementActions(view, { collection, entry }, readOnly) {
  const locked = readOnly || (collection !== 'rooms' && !view.controller?.scope?.roomId);
  const edit = (id, options = {}) => ({ id, ...options, disabled: locked || options.disabled });
  const details = { id: 'details' };
  const own = {
    rooms: () => [{ id: 'open' }, edit('remove')],
    walls: () => [
      edit('door'),
      edit('window'),
      edit('split', { disabled: entry.points?.length !== 2 }),
      edit(entry.pinned ? 'unpin' : 'pin', { on: Boolean(entry.pinned) }),
      // A room's boundary walls follow its outline: only a free wall can be removed.
      ...(entry.isBoundary ? [] : [edit('remove')]),
    ],
    doors: () => [edit('flipHinge'), edit('flipSwing'), edit('remove')],
    windows: () => [
      ...(view.windowSwing
        ? [edit('flipHinge', { disabled: !entry.swing?.hinge }), edit('flipSwing')]
        : []),
      edit('remove'),
    ],
    columns: () => [edit('remove')],
    beams: () => [edit('remove')],
    cuts: () => [edit('rejoin')],
  }[collection];
  return [...(own?.() || []), ...(collection === 'cuts' ? [] : [details])];
}

/**
 * The actions for the plan as it is, in their order: in an element's own entry, whose plan is only
 * looked at, its fields.
 * @param {object} view the plan's view
 * @returns {Array<{ id: string, label: string, on: boolean, disabled: boolean }>}
 */
export function planActions(view) {
  const { controller } = view;
  // Not while an edit is being saved: that is over at once, the panel stays as it is.
  const in3d = view.view3dShown();
  const looks = in3d || view.frontShown();
  const locked = looks || view.readOnly || !(controller?.canEdit?.() || controller?.isBusy?.());
  const selected = view.mode === 'select' && !in3d ? selectedInside(view) : null;
  const offered = () =>
    selected
      ? elementActions(view, selected, locked)
      : toolActions(view, controller?.edits || {}, locked, looks);
  const actions = entryElement(view) ? [{ id: 'details' }] : offered();
  return actions.map(({ id, on = false, disabled = false }) => ({
    id,
    label: planText(`plan.action.${id}`),
    on: Boolean(on),
    disabled: Boolean(disabled),
  }));
}

/**
 * Does one of `planActions`.
 * @param {object} view the plan's view
 * @param {string} id
 * @returns {boolean} false for one of `FRONTEND_ACTIONS`, and for one that isn't offered now
 */
export function runPlanAction(view, id) {
  const offered = planActions(view).find((action) => action.id === id);
  if (!offered || offered.disabled || FRONTEND_ACTIONS.includes(id)) return false;
  const entry = selectedInside(view)?.entry;
  if (id === 'select') view.setTool('select');
  else if (TOOLS[id]) view.setTool(TOOLS[id]);
  else if (['door', 'window', 'column'].includes(id)) view.addElement(id);
  // On the wall selected (`setTool`).
  else if (id === 'split') view.setTool('split');
  else if (id === 'pin' || id === 'unpin') view.controller.toggleWallPin(entry.id);
  else if (id === 'flipHinge') view.flipOpening('hinge');
  else if (id === 'flipSwing') view.flipOpening('swing');
  else if (id === 'rejoin') view.controller.rejoinCut(entry.id);
  return true;
}

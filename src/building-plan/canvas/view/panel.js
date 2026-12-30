/**
 * What a frontend with one panel for everything (a phone's, under the plan) hears and asks of the
 * plan view: what to say and offer there, what surrounds the field a length is typed in, and how
 * much of the plan its sheet covers. A web page with a toolbar and lists around the plan needs none
 * of it.
 */
import { planActions, runPlanAction } from '../actions.js';
import { coverView } from '../covered.js';
import { glideFront } from '../front/front-motion.js';
import { entryElement, planSummary, selectedInside } from '../summary.js';
import { toolDone } from '../tool-done.js';
import { data3d } from '../view-3d/view-3d-place.js';
import { applyTyped, cancelTyped, swapTyped, typedLength } from '../typed-length.js';
import { MODE_SELECT } from './modes.js';

/** What the panel follows: as long as these stay the same, so does what it says. */
const followed = (view) => {
  const { controller, selection, presentation } = view;
  const { floorId, roomId } = controller?.scope || {};
  return [
    view.walls,
    selection?.collection,
    selection?.id,
    view.focus,
    view.mode,
    view.readOnly,
    view.lockedSelection,
    view.windowSwing,
    controller?.changedRooms,
    presentation,
    floorId,
    roomId,
    view.frontShown(),
    view.view3dShown() && data3d(view),
  ];
};

/**
 * Something is selected that can be let go of: not the element an entry of its own is about, nor in
 * 3D, which doesn't show what is.
 */
const canLetGo = (view) =>
  !entryElement(view) && !view.view3dShown() && Boolean(selectedInside(view));

export const PANEL_METHODS = {
  /** Tells what the panel says and offers (`reports.js`). While a drag runs it stays as it was. */
  reportPanel() {
    if (!this.onePanel || this.controller?.previewView) return;
    const now = followed(this);
    if (this.panelFollowed?.every((value, index) => value === now[index])) return;
    this.panelFollowed = now;
    this.tellIfNew('panel', {
      ...planSummary(this),
      actions: planActions(this),
      closes: this.mode !== MODE_SELECT || canLetGo(this),
    });
  },

  /** Does one of the panel's actions; false for 'open', 'details' and 'remove', the frontend's. */
  runAction(id) {
    return runPlanAction(this, id);
  },

  /**
   * One step back, as the panel's × or a phone's back button: what is typed is given up, else the
   * tool put away, else nothing is selected any more; false when there was none of it.
   */
  stepBack() {
    if (typedLength(this)) cancelTyped(this);
    else if (this.mode !== MODE_SELECT) this.setTool(MODE_SELECT);
    else if (canLetGo(this)) this.clearSelection();
    else return false;
    return true;
  },

  /** What surrounds the field a length is typed in, or null while none is. */
  typedLength() {
    return typedLength(this);
  },

  /** The other end moves instead, or the other length is typed. */
  swapTyped() {
    swapTyped(this);
  },

  /** Applies what was typed; true once that is done, false while the field stays open. */
  applyTyped() {
    return applyTyped(this);
  },

  /** The lowest `bottom` screen pixels are covered (0: none): what matters stays in sight above. */
  cover(bottom) {
    if (bottom === this.covered) return;
    if (this.view3dShown()) this.cover3d(bottom);
    else if (this.frontShown()) glideFront(this, () => coverView(this, bottom));
    else coverView(this, bottom);
  },

  /**
   * What a drawing tool made is selected; with one panel for the tools and what is selected, the
   * tool gives way to it.
   */
  selectDrawn(collection, id) {
    this.selection = { collection, id };
    this.toolDone();
  },

  /** A tool did what it was turned on for: with one panel, Select is back. */
  toolDone() {
    toolDone(this);
  },
};

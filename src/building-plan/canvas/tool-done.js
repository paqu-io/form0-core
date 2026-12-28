import { MODE_SELECT } from './view/modes.js';

/**
 * A tool did what it was turned on for: with one panel for the tools and what is selected, Select is
 * back. With a toolbar beside the plan the tool stays on.
 * @param {object} view the plan's view
 */
export function toolDone(view) {
  if (view.onePanel && view.mode !== MODE_SELECT) view.setTool(MODE_SELECT);
}

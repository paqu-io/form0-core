import { extractBuildingPlanPrimary } from './extract.js';
import { deriveBuildingPlanPieces } from './pieces.js';
import { followers, locateFace } from './face-plans.js';
import { prepareEnds } from './run-edits.js';
import { closingBend } from './contact-bends.js';

/**
 * The corners a room's own wall is pulled to while dragged because a step at one of its ends
 * closes there, where the shared wall beyond the step is slanted (chunk 6, agreed 2026-12-22). A
 * wall beyond that runs parallel pulls it by itself (`interaction.js`). Read from the rule the
 * edit goes by (`contact-bends.js`), so the wall can be dragged on, or back, from there. A shared
 * wall has none.
 *
 * @param {Object} floor a floor of the plan (the model), before the drag
 * @param {{faceId: string, edgeId?: string}} face the dragged wall row
 * @param {Object} specifications the plan's property specifications
 * @returns {Array<{x: number, y: number}>} metres, at most one per end
 */
export function stepCorners(floor, face, specifications) {
  const primary = extractBuildingPlanPrimary(floor);
  if (!primary.anchors.some((anchor) => anchor.faceId === face.faceId)) return [];
  const derived = deriveBuildingPlanPieces(primary, specifications);
  const stretch = locateFace(primary, face, derived.lines);
  if (followers(derived, derived.lines, stretch).length) return [];
  prepareEnds(derived, [stretch], primary.subjects);
  return stretch.ends
    .map((end) => closingBend(derived, primary, end))
    .filter(Boolean)
    .map(({ x, y }) => ({ x, y }));
}

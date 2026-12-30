import { buildingPlanLengthStays } from '../length-commands.js';

/**
 * Why a length on the plan can't be typed (the small web items, 2026-12-29), for its tooltip: a key
 * of `plan.length.*` in `plan-text.js`. Asked for the length under the pointer only, so the lengths
 * drawn at each step of a drag carry what it is worked out from, not the answer: a room side's its
 * two stations (`between`, `room-lengths.js`), a wall beam's or band's chain its beam (`beamId`), a
 * column's, free wall's or room beam's what core said (`held`).
 *
 * @param {{ walls?: Array<{ id: string, pinned?: boolean }>,
 *   wallBeams?: Array<{ subjectId: string, band: string | null }> }} canvas
 * @param {{ between?: object[], beamId?: string, held?: string }} dimension one without `ends`
 * @returns {string} `readOnly` when there is nothing more to say
 */
export function lengthReasonKey(canvas, dimension) {
  if (dimension.beamId) {
    const beam = (canvas.wallBeams || []).find((entry) => entry.subjectId === dimension.beamId);
    return beam?.band ? 'band' : 'beam';
  }
  if (dimension.held) return dimension.held;
  const [a, b] = dimension.between || [];
  if (!a || !b) return 'readOnly';
  const pinned = (canvas.walls || []).filter((wall) => wall.pinned).map((wall) => wall.id);
  return buildingPlanLengthStays(a, b, { pinnedFaceIds: pinned }) || 'readOnly';
}

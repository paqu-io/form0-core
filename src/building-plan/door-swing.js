/**
 * Door swing (aligned 2026-12-17): "Hinge side" (Left, Right) and "Opens" (Into this room, Away
 * from this room), seen standing in the row's room, facing the wall. A door is stored once, on
 * its physical wall, in side +1's terms: Left is the segment's start (the left end seen from the
 * room on side +1, as an opening's offset counts from it, WB3), Into is toward side +1. The room
 * on side -1 sees both swapped. A door without values reads as Right and Into.
 */

export const DOOR_HINGE_FIELD = 'door_hinge_side';
export const DOOR_SWING_FIELD = 'door_swing';
export const DOOR_SWING_FIELDS = Object.freeze([DOOR_HINGE_FIELD, DOOR_SWING_FIELD]);

const LABELS = Object.freeze({
  left: 'Left',
  right: 'Right',
  inward: 'Into this room',
  outward: 'Away from this room',
});
const OTHER = Object.freeze({ left: 'right', right: 'left', inward: 'outward', outward: 'inward' });

const picked = (value) => value?.choice?.[0]?.value ?? null;

/** A swing field's stored value for `value` (left, right, inward, outward). */
export const doorSwingChoice = (value) => ({
  choice: [{ value, label: LABELS[value] }],
  other: [],
});

/** The same value seen from the wall's other side (Left and Right, Into and Away swapped). */
export function doorSwingSeenFromOtherSide(value) {
  const other = OTHER[picked(value)];
  return other ? doorSwingChoice(other) : value;
}

/**
 * A new door's values with its swing filled where missing: hinged on the right and opening into
 * the room it was made from, `side` being that room's side of the segment (+1 by default).
 * Values given stay as they are (stored terms).
 * @param {Record<string, unknown>} values
 * @param {number} [side]
 */
export function withDoorSwingDefaults(values = {}, side = 1) {
  const result = { ...values };
  for (const [field, value] of [
    [DOOR_HINGE_FIELD, 'right'],
    [DOOR_SWING_FIELD, 'inward'],
  ])
    if (!picked(result[field])) result[field] = doorSwingChoice(side === -1 ? OTHER[value] : value);
  return result;
}

/**
 * A door's swing in wall terms, for drawing and export: the hinge at the segment's `start` or
 * `end`, the leaf toward side `1` or `-1` of the segment.
 * @param {{ values?: Record<string, unknown> } | null | undefined} door
 * @returns {{ hinge: 'start' | 'end', side: 1 | -1 }}
 */
export function buildingPlanDoorSwing(door) {
  return {
    hinge: picked(door?.values?.[DOOR_HINGE_FIELD]) === 'left' ? 'start' : 'end',
    side: picked(door?.values?.[DOOR_SWING_FIELD]) === 'outward' ? -1 : 1,
  };
}

/**
 * A door's swing in a drawn copy's frame (door swing, web unit A, 2026-12-17): the copy runs
 * along its segment (`direction` 1) or against it; `hinge` at the drawn door's start or end,
 * `side` 1 when the leaf goes along the drawn axis's perpendicular (-u.y, u.x), side +1 being
 * the segment frame's normal.
 * @param {{ values?: Record<string, unknown> }} door
 * @param {number} direction
 * @returns {{ hinge: 'start' | 'end', side: 1 | -1 }}
 */
export function doorSwingAlong(door, direction) {
  const { hinge, side } = buildingPlanDoorSwing(door);
  const forward = direction > 0;
  return {
    hinge: (hinge === 'start') === forward ? 'start' : 'end',
    side: forward ? side : /** @type {1 | -1} */ (-side),
  };
}

/**
 * A door's values with one swing value flipped (`hinge`: Left and Right; `swing`: Into and Away),
 * in stored terms: the same flip whichever room asks. A missing value flips from its reading.
 * @param {Record<string, unknown>} values
 * @param {'hinge' | 'swing'} which
 */
export function flippedDoorSwingValues(values = {}, which) {
  const { hinge, side } = buildingPlanDoorSwing({ values });
  const now =
    which === 'hinge' ? (hinge === 'start' ? 'left' : 'right') : side > 0 ? 'inward' : 'outward';
  return {
    ...values,
    [which === 'hinge' ? DOOR_HINGE_FIELD : DOOR_SWING_FIELD]: doorSwingChoice(OTHER[now]),
  };
}

/**
 * How a door or a window opens (door swing, 2026-12-17; windows, 2026-12-17): "Hinge side"
 * (Left, Right) and "Opens" (Into this room, Away from this room), seen standing in the row's
 * room, facing the wall. An opening is stored once, on its physical wall, in side +1's terms: Left
 * is the segment's start (the left end seen from the room on side +1, as an opening's offset
 * counts from it, WB3), Into is toward side +1. The room on side -1 sees both swapped. An opening
 * without values reads as Right and Into.
 *
 * A window also has a "Type" (Single casement, Double casement), the same from either side. A
 * double casement hinges at both jambs: its hinge side is hidden (the contract) and means nothing.
 */

export const DOOR_HINGE_FIELD = 'door_hinge_side';
export const DOOR_SWING_FIELD = 'door_swing';
export const DOOR_SWING_FIELDS = Object.freeze([DOOR_HINGE_FIELD, DOOR_SWING_FIELD]);
export const WINDOW_TYPE_FIELD = 'window_type';
export const WINDOW_HINGE_FIELD = 'window_hinge_side';
export const WINDOW_SWING_FIELD = 'window_swing';
export const SINGLE_CASEMENT = 'single_casement';
export const DOUBLE_CASEMENT = 'double_casement';

/** Each opening type's fields: its hinge side and the side it opens to (seen per room). */
const FIELDS = Object.freeze({
  door: Object.freeze({ hinge: DOOR_HINGE_FIELD, swing: DOOR_SWING_FIELD }),
  window: Object.freeze({ hinge: WINDOW_HINGE_FIELD, swing: WINDOW_SWING_FIELD }),
});

const LABELS = Object.freeze({
  left: 'Left',
  right: 'Right',
  inward: 'Into this room',
  outward: 'Away from this room',
  [SINGLE_CASEMENT]: 'Single casement',
  [DOUBLE_CASEMENT]: 'Double casement',
});
const OTHER = Object.freeze({ left: 'right', right: 'left', inward: 'outward', outward: 'inward' });

const picked = (value) => value?.choice?.[0]?.value ?? null;

/** The fields of an opening `type` (door, window) seen differently from each side; none else. */
export function swingFieldsOf(type) {
  const fields = FIELDS[type];
  return fields ? [fields.hinge, fields.swing] : [];
}

/** A swing field's stored value for `value` (left, right, inward, outward, a window type). */
export const swingChoice = (value) => ({
  choice: [{ value, label: LABELS[value] }],
  other: [],
});

/** The same value seen from the wall's other side (Left and Right, Into and Away swapped). */
export function swingSeenFromOtherSide(value) {
  const other = OTHER[picked(value)];
  return other ? swingChoice(other) : value;
}

/**
 * A new opening's values with its swing filled where missing: hinged on the right and opening
 * into the room it was made from, `side` being that room's side of the segment (+1 by default);
 * a window a single casement. Values given stay as they are (stored terms). Other types: as given.
 * @param {string} type door, window, beam
 * @param {Record<string, unknown>} values
 * @param {number} [side]
 */
export function withSwingDefaults(type, values = {}, side = 1) {
  const fields = FIELDS[type];
  if (!fields) return values;
  const result = { ...values };
  if (type === 'window' && !picked(result[WINDOW_TYPE_FIELD]))
    result[WINDOW_TYPE_FIELD] = swingChoice(SINGLE_CASEMENT);
  for (const [field, value] of [
    [fields.hinge, 'right'],
    [fields.swing, 'inward'],
  ])
    if (!picked(result[field])) result[field] = swingChoice(side === -1 ? OTHER[value] : value);
  return result;
}

/** How an opening hinges and the side it opens to in wall terms, from its type's fields. */
function swingOf(type, values) {
  const fields = FIELDS[type];
  return {
    hinge: picked(values?.[fields.hinge]) === 'left' ? 'start' : 'end',
    side: picked(values?.[fields.swing]) === 'outward' ? -1 : 1,
  };
}

/** A window's type; a window without one reads as a single casement. */
const windowType = (values) =>
  picked(values?.[WINDOW_TYPE_FIELD]) === DOUBLE_CASEMENT ? DOUBLE_CASEMENT : SINGLE_CASEMENT;

/**
 * A door's swing in wall terms, for drawing and export: the hinge at the segment's `start` or
 * `end`, the leaf toward side `1` or `-1` of the segment.
 * @param {{ values?: Record<string, unknown> } | null | undefined} door
 * @returns {{ hinge: 'start' | 'end', side: 1 | -1 }}
 */
export function buildingPlanDoorSwing(door) {
  return /** @type {{ hinge: 'start' | 'end', side: 1 | -1 }} */ (swingOf('door', door?.values));
}

/**
 * A window's swing in wall terms, for drawing and export: its type, the hinge at the segment's
 * `start` or `end` (null on a double casement, hinged at both jambs), the sashes toward side `1`
 * or `-1` of the segment.
 * @param {{ values?: Record<string, unknown> } | null | undefined} window
 * @returns {{ type: 'single_casement' | 'double_casement', hinge: 'start' | 'end' | null,
 *   side: 1 | -1 }}
 */
export function buildingPlanWindowSwing(window) {
  const type = windowType(window?.values);
  const { hinge, side } = swingOf('window', window?.values);
  return /** @type {any} */ ({ type, hinge: type === DOUBLE_CASEMENT ? null : hinge, side });
}

/**
 * An opening's swing in a drawn copy's frame (door swing, web unit A, 2026-12-17): the copy runs
 * along its segment (`direction` 1) or against it; `hinge` at the drawn opening's start or end
 * (null on a double casement), `side` 1 when the leaf or sashes go along the drawn axis's
 * perpendicular (-u.y, u.x), side +1 being the segment frame's normal; a window's `sashes`.
 * Null for an opening type without a swing.
 * @param {{ type?: string, values?: Record<string, unknown> }} opening
 * @param {number} direction
 * @param {'door' | 'window'} [type] the opening's type, when it doesn't carry one
 */
export function openingSwingAlong(opening, direction, type = opening?.type) {
  if (!FIELDS[type]) return null;
  const forward = direction > 0;
  const { hinge, side } =
    type === 'window' ? buildingPlanWindowSwing(opening) : buildingPlanDoorSwing(opening);
  const along = {
    hinge: hinge && ((hinge === 'start') === forward ? 'start' : 'end'),
    side: forward ? side : -side,
  };
  if (type !== 'window') return along;
  return { ...along, sashes: windowType(opening?.values) === DOUBLE_CASEMENT ? 2 : 1 };
}

/**
 * An opening's values with one swing value flipped (`hinge`: Left and Right; `swing`: Into and
 * Away), in stored terms: the same flip whichever room asks. A missing value flips from its
 * reading. Null when there's nothing to flip: an unknown type or value, a double casement's hinge.
 * @param {'door' | 'window'} type
 * @param {Record<string, unknown>} values
 * @param {'hinge' | 'swing'} which
 */
export function flippedSwingValues(type, values = {}, which) {
  const fields = FIELDS[type];
  if (!fields || !['hinge', 'swing'].includes(which)) return null;
  if (type === 'window' && which === 'hinge' && windowType(values) === DOUBLE_CASEMENT) return null;
  const { hinge, side } = swingOf(type, values);
  const now =
    which === 'hinge' ? (hinge === 'start' ? 'left' : 'right') : side > 0 ? 'inward' : 'outward';
  return { ...values, [fields[which]]: swingChoice(OTHER[now]) };
}

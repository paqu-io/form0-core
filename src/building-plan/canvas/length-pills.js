/**
 * The lengths on the plan you can type (step 4, 4a, T2): which canvases take typing, the pill
 * under the pointer, and the next one for Tab. A pill is what `draw/dimensions.js` drew (its
 * centre in canvas units, its size in screen pixels, its angle) with the length it shows
 * (`room-lengths.js`: typeable when it carries `ends`). Pure, no canvas.
 */

/** @typedef {{ x: number, y: number }} Point */
/**
 * @typedef {{ centre: Point, angle: number, width: number, height: number,
 *   dimension: { from: Point, to: Point, normal: Point, offset: number, ends: object | null,
 *   key: string | null } }} Pill
 */

const gap = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);

// A pill takes the pointer this far round it, in screen pixels.
const HIT_PAD = 3;

/**
 * One screen pixel in canvas units for the lengths: larger where a frontend draws them larger, as a
 * phone does (`lengthScale`). Their lines, pills, ends and hit distances all count in it.
 * @param {{ px: (value: number) => number, lengthScale?: number }} canvas
 */
export const lengthPixel = (canvas) => canvas.px(canvas.lengthScale || 1);

/**
 * Whether lengths can be typed on a canvas with the Select tool (T2): a room or element entry's
 * canvas that edits (not the plan page, a Floor canvas or a view-only one), core's controller.
 * Its lengths that can't be typed are drawn as such, whatever the tool (4d-4).
 * @param {{ readOnly?: boolean, controller?: object | null }} canvas
 */
export function editsLengths(canvas) {
  const controller = canvas?.controller;
  return Boolean(
    !canvas?.readOnly &&
      typeof controller?.previewLength === 'function' &&
      controller.scope?.roomId &&
      (controller.canEdit?.() ?? true)
  );
}

/**
 * Whether lengths can be typed on a canvas now (T2): one that edits them, the Select tool.
 * @param {{ readOnly?: boolean, mode?: string, controller?: object | null }} canvas
 */
export function canTypeLengths(canvas) {
  return canvas?.mode === 'select' && editsLengths(canvas);
}

/**
 * Whether a length is drawn read-only (4d-4, R4: no pill, its value muted in a gap of its line):
 * one that can't be typed, on a canvas that types lengths, at rest (a gesture's keep their pills).
 * @param {object} canvas
 * @param {{ key?: string | null }} dimension
 * @param {{ gesture: boolean }} options
 */
export function shownReadOnly(canvas, dimension, { gesture }) {
  return !gesture && !dimension?.key && editsLengths(canvas);
}

/**
 * The typeable pill under a point, the last drawn first.
 * @param {Pill[]} pills
 * @param {Point} point canvas units
 * @param {number} pixel one screen pixel in canvas units
 * @returns {Pill | null}
 */
export function typeablePillAt(pills, point, pixel) {
  return pillAt(pills, point, pixel, (pill) => pill.dimension?.ends);
}

/**
 * While a diagonal's length or one of its values is typed (D11), another of them under a point:
 * they show only then, so they are hovered then too (other lengths aren't while one is typed).
 * @param {Pill[]} pills
 * @param {Point} point canvas units
 * @param {number} pixel one screen pixel in canvas units
 * @param {string} key the typed length's
 * @returns {Pill | null}
 */
export function slopeSiblingAt(pills, point, pixel, key) {
  const groupOf = (dimension) => dimension?.group ?? dimension?.key;
  const typed = (pills || []).find((pill) => pill.dimension?.key === key)?.dimension;
  const group = groupOf(typed);
  const siblings = (pills || []).filter(
    (pill) => pill.dimension?.key !== key && groupOf(pill.dimension) === group
  );
  if (!group || !siblings.some((pill) => pill.dimension.group)) return null;
  return typeablePillAt(siblings, point, pixel);
}

/**
 * The read-only length's value under a point (4d-4: drawn without its pill, its box the same), the
 * last drawn first; none where a typeable pill is.
 * @param {Pill[]} pills
 * @param {Point} point canvas units
 * @param {number} pixel one screen pixel in canvas units
 * @returns {Pill | null}
 */
export function readOnlyPillAt(pills, point, pixel) {
  if (typeablePillAt(pills, point, pixel)) return null;
  return pillAt(pills, point, pixel, (pill) => pill.dimension && !pill.dimension.key);
}

function pillAt(pills, point, pixel, accepts) {
  for (let index = (pills?.length || 0) - 1; index >= 0; index -= 1) {
    const pill = pills[index];
    if (!accepts(pill)) continue;
    const dx = (point.x - pill.centre.x) / pixel;
    const dy = (point.y - pill.centre.y) / pixel;
    const cos = Math.cos(pill.angle);
    const sin = Math.sin(pill.angle);
    const x = dx * cos + dy * sin;
    const y = -dx * sin + dy * cos;
    if (Math.abs(x) <= pill.width / 2 + HIT_PAD && Math.abs(y) <= pill.height / 2 + HIT_PAD)
      return pill;
  }
  return null;
}

/**
 * The typeable pill `step` after the one with `key` (Tab, Shift+Tab; T12), in drawing order,
 * wrapping; the first when `key` is gone. A diagonal's length and its run, rise and angle (D11,
 * `slope-lengths.js`: their `group` is the length's key) go round among themselves; from any
 * other length, Tab skips its run, rise and angle (reached from its length).
 * @param {Pill[]} pills
 * @param {string} key
 * @param {1 | -1} step
 * @returns {Pill | null}
 */
export function nextTypeablePill(pills, key, step) {
  const typeable = (pills || []).filter((pill) => pill.dimension?.ends);
  const group =
    typeable.find((pill) => pill.dimension.key === key)?.dimension.group ??
    (typeable.some((pill) => pill.dimension.group === key) ? key : null);
  const ring = group
    ? typeable.filter((pill) => pill.dimension.key === group || pill.dimension.group === group)
    : typeable.filter((pill) => !pill.dimension.group);
  if (!ring.length) return null;
  const index = ring.findIndex((pill) => pill.dimension.key === key);
  if (index < 0) return ring[0];
  return ring[(index + step + ring.length) % ring.length];
}

/**
 * Where a length's line ends, standing off what it measures (as `draw/dimensions.js` draws it):
 * the places for its end marks.
 * @param {Pill['dimension']} dimension
 * @param {number} pixel
 * @returns {{ from: Point, to: Point }}
 */
export function lengthLineEnds(dimension, pixel) {
  const by = (dimension.offset ?? 0) * pixel;
  const shift = (point) => ({
    x: point.x + dimension.normal.x * by,
    y: point.y + dimension.normal.y * by,
  });
  return { from: shift(dimension.from), to: shift(dimension.to) };
}

// A shown length that differs from when the field opened by this much (metres) has changed.
const CHANGED = 0.0005;

// What a length shows: a run's, rise's or angle's own value (D11), else its line's length.
const shownValue = (dimension, gridSize) =>
  dimension.value ?? gap(dimension.from, dimension.to) / gridSize;

/**
 * What the lengths showed when a field opened (4e-0): each length's value by its id, in metres
 * (a diagonal's angle in degrees, D11).
 * @param {Pill[]} pills
 * @param {number} gridSize canvas units per metre
 * @returns {Map<string, number>}
 */
export function lengthBaseline(pills, gridSize) {
  const values = new Map();
  for (const { dimension } of pills || [])
    if (dimension?.id) values.set(dimension.id, shownValue(dimension, gridSize));
  return values;
}

/**
 * Whether a length shown while a value is typed differs from what it showed when the field
 * opened (drawn as changing, as a drag's lengths are).
 * @param {Map<string, number> | null | undefined} baseline
 * @param {{ id?: string | null, from: Point, to: Point, value?: number }} dimension
 * @param {number} gridSize
 */
export function changedSince(baseline, dimension, gridSize) {
  const before = dimension?.id ? baseline?.get(dimension.id) : undefined;
  if (before === undefined) return false;
  return Math.abs(shownValue(dimension, gridSize) - before) >= CHANGED;
}

import { buildingPlanLengthEnds } from '../length-commands.js';
import { buildingPlanSlope } from '../slope.js';
import { lengthKey } from './room-lengths.js';

/**
 * A diagonal's run, rise and angle (D11, 2026-12-21, mockup A1), shown while its length or one of
 * them is open (decided after the hand test: shown whenever the diagonal was selected, the side
 * read packed with its door's gaps): a dashed right triangle with a pill on each, typed like a
 * length (`length-typing.js`, core's `set_length` with `run`, `rise` or `angle`). The run is along
 * the plan's x, the rise along its y, the angle from the run, 0° to 90° (core's
 * `buildingPlanSlope`). In a room the triangle stands on the room's inside; on a free wall or beam
 * its run leg starts at the kept end. Its values carry the whole side's ends (its two corners,
 * core's `buildingPlanLengthEnds`: T3, G37's bend), a key each from the side's length's
 * (`group`), so Tab goes length → run → rise → angle and round. Pure: canvas units, pill offsets
 * in screen pixels.
 */

/** @typedef {{ x: number, y: number }} Point */

export const SLOPE_MEASURES = Object.freeze(['run', 'rise', 'angle']);

// How far a pill stands off its leg, and the arc's radius, in screen pixels.
const PILL_GAP = 4;
// How far a pill slides at a time, looking for a clear spot along its leg.
const SLIDE_STEP = 4;
const PILL_HEIGHT = 18;
export const ARC_RADIUS = { min: 18, max: 46, share: 0.4 };

const dot = (a, b) => a.x * b.x + a.y * b.y;
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const unit = (v) => {
  const size = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / size, y: v.y / size };
};
const along = (p, u, by) => ({ x: p.x + u.x * by, y: p.y + u.y * by });

/**
 * A diagonal's triangle and its three values; null along x or y (within half a millimetre).
 * @param {{ from: Point, to: Point, ends: object | null, inside?: Point | null }} line canvas
 *   units: a room's whole side (`inside`: its normal into the room) or a free wall's or beam's
 *   length; `ends`: its length's (null: read-only, its values too)
 * @param {{ gridSize: number, keep?: 'from' | 'to' }} options `keep`: an open edit's kept end
 */
export function slopeLengths(line, { gridSize, keep }) {
  const metres = (p) => ({ x: p.x / gridSize, y: p.y / gridSize });
  const values = buildingPlanSlope(metres(line.from), metres(line.to));
  if (!values) return null;
  const keptFrom = (keep ?? line.ends?.keep ?? 'from') === 'from';
  const [kept, moving] = keptFrom ? [line.from, line.to] : [line.to, line.from];
  // The right angle: below the run from the kept end, or the other one where that is outside.
  const below = { x: moving.x, y: kept.y };
  const other = { x: kept.x, y: moving.y };
  let corner = below;
  if (line.inside) {
    const middle = { x: (kept.x + moving.x) / 2, y: (kept.y + moving.y) / 2 };
    if (dot(sub(other, middle), line.inside) > dot(sub(below, middle), line.inside)) corner = other;
  }
  // The run leg's end on the line (the angle's arc is there) and the rise leg's.
  const [runEnd, riseEnd] = corner === below ? [kept, moving] : [moving, kept];
  const group = line.ends ? lengthKey(line.ends) : null;
  const dimensions = SLOPE_MEASURES.map((measure) => ({
    measure,
    value: values[measure],
    group,
    key: group && `${group}#${measure}`,
    id: group && `${group}#${measure}`,
    ends: line.ends,
    // Its ends' marks stand on the line itself.
    from: line.from,
    to: line.to,
    normal: line.inside ?? { x: 0, y: 0 },
    offset: 0,
  }));
  return {
    kept,
    moving,
    corner,
    run: [runEnd, corner],
    rise: [corner, riseEnd],
    arc: runEnd,
    dimensions,
  };
}

/**
 * Which length's triangle shows (decided 2026-12-21): the one open in the field, else the one Tab
 * or a press on a pill opens next (`length-typing.js`), so it stays up between two of its values.
 * @param {{ lengthEdit?: { key: string } | null,
 *   pendingLengthStep?: { key: string | null, target?: string | null } | null }} canvas
 * @returns {string | null}
 */
export function slopeShownKey({ lengthEdit, pendingLengthStep }) {
  return lengthEdit?.key ?? pendingLengthStep?.key ?? pendingLengthStep?.target ?? null;
}

/**
 * Whether a length fades behind a diagonal's run, rise and angle while they show (D11, decided
 * 2026-12-21): every length but the diagonal's own and its values (`draw/dimensions.js` keeps one
 * the typed value changes at full strength).
 * @param {ReturnType<typeof slopeLengths> | null} slope the triangle shown, if any
 * @param {{ key?: string | null, group?: string | null }} dimension
 */
export function slopeFades(slope, dimension) {
  const group = slope?.dimensions[0].group;
  if (!group) return false;
  return dimension?.key !== group && dimension?.group !== group;
}

// The triangle whose length or values `key` names; null for any other key.
const ownedBy = (slope, key) => {
  const group = slope?.dimensions[0].group;
  return group && key && (key === group || key.startsWith(`${group}#`)) ? slope : null;
};

/**
 * The triangle of a room's diagonal whole side whose length or values `key` names (whether the
 * room or one of the side's rows is selected); null for a piece's length or any other.
 * @param {{ sides?: Array<object> } | null | undefined} room the canvas snapshot's room
 * @param {string | null} key the open length's (`slopeShownKey`)
 * @param {{ gridSize: number, pinnedFaceIds?: Iterable<string>, keep?: 'from' | 'to' }} options
 */
export function roomSlopeFor(room, key, { gridSize, pinnedFaceIds = [], keep }) {
  if (!key) return null;
  for (const side of room?.sides || []) {
    const corner = (station) => ({
      refs: (station?.refs || []).filter((ref) => ref.kind === 'corner'),
      moves: station?.moves,
    });
    const [a, b] = [corner(side.stations?.[0]), corner(side.stations?.at(-1))];
    if (!a.refs.length || !b.refs.length) continue;
    const ends = buildingPlanLengthEnds(a, b, { pinnedFaceIds: [...pinnedFaceIds] });
    if (!ends || !ownedBy({ dimensions: [{ group: lengthKey(ends) }] }, key)) continue;
    return slopeLengths(
      { from: side.start, to: side.end, ends, inside: side.normal },
      { gridSize, keep }
    );
  }
  return null;
}

/**
 * A free wall's or beam's triangle (one straight run: a bent free wall has none), from its whole
 * length in the canvas snapshot (after a free wall's chain, 4d-3), when `key` names it.
 * @param {{ lengths?: Array<object> } | null | undefined} entry a free wall row or a beam
 * @param {string | null} key the open length's (`slopeShownKey`)
 * @param {{ gridSize: number, keep?: 'from' | 'to' }} options
 */
export function elementSlopeFor(entry, key, { gridSize, keep }) {
  const whole = (entry?.lengths || []).filter((length) => length.kind === 'length').at(-1);
  if (!whole?.ends || !key) return null;
  return ownedBy(
    slopeLengths(
      { from: whole.from, to: whole.to, ends: whole.ends, inside: null },
      { gridSize, keep }
    ),
    key
  );
}

/**
 * Where the three pills stand, upright: the run's beside its leg away from the line, the rise's
 * beside its leg on the triangle's side, the angle's by the arc, beside the run leg too (the run's
 * moved along when they'd meet). Each slides along its own leg, within it, to the nearest spot
 * clear of the pills in `avoid` (in a room, the selected side's own lengths stand inside it too)
 * and of the ones placed before it (the angle's, then the run's, then the rise's); with none
 * clear, it stays where planned.
 * @param {ReturnType<typeof slopeLengths>} slope
 * @param {{ pixel: number, widths: { run: number, rise: number, angle: number },
 *   avoid?: Array<{ centre: Point, angle?: number, width: number, height?: number }> }} options
 *   widths in screen pixels; `avoid`: pills already drawn (`draw/dimensions.js`)
 * @returns {{ run: Point, rise: Point, angle: Point }}
 */
export function slopePillSpots(slope, { pixel, widths, avoid = [] }) {
  const [start, corner] = slope.run;
  const riseEnd = slope.rise[1];
  const runWay = unit(sub(corner, start));
  const runLength = Math.hypot(corner.x - start.x, corner.y - start.y);
  // Away from the line, across the run leg; towards the arc, across the rise leg.
  const outward = unit({ x: 0, y: corner.y - riseEnd.y || 1 });
  const inward = unit({ x: start.x - corner.x || -1, y: 0 });
  const across = (PILL_HEIGHT / 2 + PILL_GAP) * pixel;
  const radius = arcRadius(slope, pixel);
  const boxes = avoid.map((pill) => boxOf(pill, pixel));
  const place = (spot, width, leg) => {
    const found = clearSpot(spot, width, leg, boxes, pixel);
    boxes.push(boxOf({ centre: found, width }, pixel));
    return found;
  };
  const runLeg = { origin: start, way: runWay, length: runLength };
  const angle = place(
    along(
      along(start, runWay, radius + PILL_GAP * pixel + (widths.angle / 2) * pixel),
      outward,
      across
    ),
    widths.angle,
    { ...runLeg, length: runLength / 2, forward: true }
  );
  let run = along({ x: (start.x + corner.x) / 2, y: (start.y + corner.y) / 2 }, outward, across);
  const apart = ((widths.run + widths.angle) / 2 + PILL_GAP) * pixel;
  if (Math.abs(dot(sub(run, angle), runWay)) < apart) run = along(angle, runWay, apart);
  run = place(run, widths.run, runLeg);
  const riseLength = Math.hypot(riseEnd.x - corner.x, riseEnd.y - corner.y);
  const rise = place(
    along(
      { x: corner.x, y: (corner.y + riseEnd.y) / 2 },
      inward,
      (widths.rise / 2 + PILL_GAP) * pixel
    ),
    widths.rise,
    { origin: corner, way: unit(sub(riseEnd, corner)), length: riseLength }
  );
  return { run, rise, angle };
}

// A pill's box, upright round its turned pill: its centre and half sizes, in canvas units.
function boxOf(pill, pixel) {
  const turn = pill.angle || 0;
  const [cos, sin] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  const height = pill.height ?? PILL_HEIGHT;
  return {
    centre: pill.centre,
    hx: ((cos * pill.width + sin * height) / 2) * pixel,
    hy: ((sin * pill.width + cos * height) / 2) * pixel,
  };
}

const meets = (a, b, pixel) =>
  Math.abs(a.centre.x - b.centre.x) < a.hx + b.hx + PILL_GAP * pixel &&
  Math.abs(a.centre.y - b.centre.y) < a.hy + b.hy + PILL_GAP * pixel;

// Where along its leg an upright pill meets none of `boxes`: the nearest spot to the planned one
// (forward only for the angle's, off its arc), its centre within the leg; else the planned one.
function clearSpot(spot, width, leg, boxes, pixel) {
  const clear = (centre) => {
    const box = boxOf({ centre, width }, pixel);
    return !boxes.some((other) => meets(box, other, pixel));
  };
  if (clear(spot)) return spot;
  const at = dot(sub(spot, leg.origin), leg.way);
  const step = SLIDE_STEP * pixel;
  for (let shift = step; shift <= leg.length; shift += step)
    for (const sign of leg.forward ? [1] : [1, -1]) {
      const t = at + sign * shift;
      if (t < 0 || t > leg.length) continue;
      const centre = along(spot, leg.way, sign * shift);
      if (clear(centre)) return centre;
    }
  return spot;
}

/** The angle's arc radius at the run leg's end on the line, in canvas units. */
export function arcRadius(slope, pixel) {
  const [start, corner] = slope.run;
  const runPixels = Math.hypot(corner.x - start.x, corner.y - start.y) / pixel;
  return Math.max(ARC_RADIUS.min, Math.min(ARC_RADIUS.max, runPixels * ARC_RADIUS.share)) * pixel;
}

const DEGREE = '°';

/**
 * An angle as the canvas shows it: one decimal in the locale's decimal sign, and the degree sign.
 * @param {number} degrees
 * @param {{ locale?: string } | null | undefined} presentation
 */
export function formatAngle(degrees, presentation) {
  const number = new Intl.NumberFormat(presentation?.locale || 'en', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    useGrouping: false,
  }).format(degrees);
  return `${number}${DEGREE}`;
}

/**
 * Typed text as an angle in degrees, with or without its sign, in the locale's decimal sign (a
 * point is taken too): `{ value }`, or `{ error, example }`.
 * @param {{ locale?: string } | null | undefined} presentation
 * @param {string} text
 */
export function parseTypedAngle(presentation, text) {
  const decimal =
    new Intl.NumberFormat(presentation?.locale || 'en')
      .formatToParts(1.5)
      .find((part) => part.type === 'decimal')?.value || '.';
  const plain = String(text ?? '')
    .replace(DEGREE, '')
    .trim()
    .replace(decimal, '.');
  const value = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : NaN;
  return Number.isFinite(value)
    ? { value }
    : { error: true, example: formatAngle(30, presentation) };
}

/**
 * Moving the plan canvas's view so that something is in sight above what covers the canvas's bottom:
 * a question's card (`question-mode.js`), a frontend's sheet (`covered.js`).
 */
import { moveView, restingView } from './view-motion.js';
import { clamp } from './view/shapes.js';

/** The furthest fitting zooms out, past the zoom's own limit: 60 m across a phone's screen. */
export const FIT_MIN_ZOOM = 0.05;

// What is kept clear around it, in screen pixels.
const FRAME_MARGIN = 16;

/** The box around points, or null without any. */
export function boundsOf(points) {
  if (!points.length) return null;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

// How far `low` to `high` moves to lie within `from` to `to`: the least it can.
const shiftInto = (low, high, from, to) => (low < from ? from - low : high > to ? to - high : 0);

/**
 * Glides the view the least it can so that what `boundsAt` gives lies above the lowest `inset`
 * screen pixels; zooms out only when it doesn't fit there, and centres it then.
 * @param {object} canvas the plan canvas
 * @param {(zoom: number) => ReturnType<typeof boundsOf>} boundsAt its box on screen at a zoom, before
 *   the pan
 * @param {number} inset
 * @param {{ zoom: number, pan: { x: number, y: number } }} [base] the view it starts from: where the
 *   view rests, unless given
 */
export function frameView(canvas, boundsAt, inset, base = restingView(canvas)) {
  const { width, height } = canvas.getViewSize();
  const area = {
    left: FRAME_MARGIN,
    top: FRAME_MARGIN,
    right: width - FRAME_MARGIN,
    bottom: height - inset - FRAME_MARGIN,
  };
  if (!(area.right - area.left > 40) || !(area.bottom - area.top > 40)) return;
  let { zoom } = base;
  let bounds = boundsAt(zoom);
  if (!bounds) return;
  const fit = Math.min(
    (area.right - area.left) / Math.max(bounds.right - bounds.left, 1),
    (area.bottom - area.top) / Math.max(bounds.bottom - bounds.top, 1)
  );
  const pan = { ...base.pan };
  if (fit < 1) {
    zoom = Math.max(FIT_MIN_ZOOM, zoom * fit * 0.98);
    bounds = boundsAt(zoom);
    pan.x = (area.left + area.right) / 2 - (bounds.left + bounds.right) / 2;
    pan.y = (area.top + area.bottom) / 2 - (bounds.top + bounds.bottom) / 2;
  } else {
    pan.x += shiftInto(bounds.left + pan.x, bounds.right + pan.x, area.left, area.right);
    pan.y += shiftInto(bounds.top + pan.y, bounds.bottom + pan.y, area.top, area.bottom);
  }
  moveView(canvas, { zoom, pan });
}

// Around a line looked at closely, in screen pixels: its lengths beside it, a finger's width.
const FOCUS_AROUND = 44;
// A short one takes this share of the width, zoomed in no further than this; a long one all of it.
const FOCUS_SHARE = 0.35;
const FOCUS_MAX_ZOOM = 3;
// A zoom this near the one it would have stays: going from one to the next shouldn't zoom each time.
const FOCUS_KEEPS = 1.6;

/**
 * Whether the points are above what covers the canvas, in the view `{ zoom, pan }`, at least
 * `margin` screen pixels from its edges.
 */
export function inSight(canvas, points, { zoom, pan }, margin = -1) {
  const { width, height } = canvas.getOpenSize();
  return points.every(({ x, y }) => {
    const at = { x: x * zoom + pan.x, y: y * zoom + pan.y };
    const [right, bottom] = [width - margin, height - margin];
    return at.x > margin && at.y > margin && at.x < right && at.y < bottom;
  });
}

/**
 * Glides the view to a line, in the middle of what isn't covered and large enough to work on: from
 * `base`, whose zoom stays when it is near enough.
 * @param {object} canvas the plan canvas
 * @param {Array<{ x: number, y: number }>} points its ends
 * @param {{ zoom: number, pan: { x: number, y: number } }} base
 * @returns {{ zoom: number, pan: { x: number, y: number } }} where the view goes
 */
export function focusView(canvas, points, base) {
  const { width, height } = canvas.getOpenSize();
  const box = boundsOf(points);
  const [wide, high] = [width - 2 * FOCUS_AROUND, height - 2 * FOCUS_AROUND];
  if (!box || !(wide > 40) || !(high > 40)) return base;
  const span = { x: Math.max(box.right - box.left, 1), y: Math.max(box.bottom - box.top, 1) };
  const fits = Math.min(wide / span.x, high / span.y);
  const near = (width * FOCUS_SHARE) / Math.max(span.x, span.y);
  const best = clamp(Math.min(fits, clamp(near, 1, FOCUS_MAX_ZOOM)), FIT_MIN_ZOOM, FOCUS_MAX_ZOOM);
  const stays = base.zoom <= fits && Math.abs(Math.log(base.zoom / best)) < Math.log(FOCUS_KEEPS);
  const zoom = stays ? base.zoom : best;
  const target = {
    zoom,
    pan: {
      x: width / 2 - ((box.left + box.right) / 2) * zoom,
      y: height / 2 - ((box.top + box.bottom) / 2) * zoom,
    },
  };
  moveView(canvas, target);
  return target;
}

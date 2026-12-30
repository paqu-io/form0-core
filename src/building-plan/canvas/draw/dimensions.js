import { formatBuildingPlanLength } from '../../length-text.js';
import { PILL_HEIGHT, layoutPills } from './dimension-layout.js';
import { roundedRect } from './rounded-rect.js';

/**
 * Lengths on the plan canvas (step 3, 3-L3): a thin line beside what is measured, slash ticks at
 * its ends, extension lines back to the element when the line stands off, and the value on a
 * pill in the mono face, kept upright. Values that change are drawn in the accent. Sizes are
 * screen pixels (`pixel` is one screen pixel in canvas units), so a length reads the same at
 * any zoom. Built for the lengths shown while dragging; step 2 (a room's lengths) uses it too,
 * and step 4 (lengths you type, on the pill) will.
 */

/** How far the line stands off what it measures, by default. */
export const DIMENSION_OFFSET = 20;

const FONT = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const PILL_PADDING = 5;
const PILL_RADIUS = 4;
const TICK = 4.5;
// The ring round a pill you can type, under the pointer (step 4).
const HOT_RING = 2.5;
// A read-only length's line stops this far from its value (4d-4).
const READ_ONLY_GAP = 4;
// Extension lines start this far from the element and run this far past the line.
const EXTENSION_GAP = 3;
// Angles this close to vertical count as vertical.
const UPRIGHT = 1e-6;
// A length faded behind a diagonal's run, rise and angle (D11, decided 2026-12-21).
const FADED = 0.3;

/** @typedef {{ x: number, y: number }} Point */

/**
 * A length as the canvas shows it, written by core (4c): metres with two decimals in the locale's
 * decimal sign and no unit (the status line names it, 3-L4), or feet and inches to the eighth of
 * an inch (12' 6½").
 * @param {number} metres
 * @param {{ measurementSystem?: 'si' | 'imperial', locale?: string } | null | undefined}
 *   presentation
 * @param {{ unit?: boolean }} [options] `unit`: metres followed by " m" (feet and inches carry
 *   their marks)
 * @returns {string}
 */
export function formatLength(metres, presentation, options = {}) {
  return formatBuildingPlanLength(metres, {
    measurementSystem: presentation?.measurementSystem || 'si',
    locale: presentation?.locale || 'en',
    ...options,
  });
}

/**
 * Draws a set of lengths: their lines, then their pills on top, each pill on its line's middle
 * or, when it doesn't fit there, past an end or stepped out (S11, `dimension-layout.js`).
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<{ from: Point, to: Point, normal: Point, text: string, changing?: boolean,
 *   offset?: number, hot?: boolean, editing?: boolean, typed?: string | null }>} dimensions
 *   `normal`: the unit vector
 *   the line stands off along; `offset` in screen pixels; `hot`: a length you can type under the
 *   pointer, ringed (step 4, T2); `editing`: the length being typed, its line in the accent and
 *   no pill (its field stands there); `typed`: what is typed for it, where its field stands
 *   elsewhere: on its pill, ringed; `readOnly`: one that can't be typed on a canvas that types
 *   lengths, drawn without its pill, its value muted in a gap of its line (4d-4); `faded`: one
 *   behind a diagonal's run, rise and angle while they show (D11), line, pill and value at about
 *   30%, unless it changes
 * @param {{ theme: Readonly<Record<string, string>>, pixel: number,
 *   isInside?: ((point: Point) => boolean) | null }} style `isInside`: whether a point is in the
 *   room the lengths are about, for the pills that don't fit
 * @returns {Array<{ centre: Point, angle: number, width: number, height: number }>} the pills,
 *   their size in screen pixels (for a later hit test)
 */
export function drawDimensions(ctx, dimensions, style) {
  return paintDimensions(ctx, layDimensions(ctx, dimensions, style), style);
}

/**
 * Where a set of lengths goes, nothing drawn yet: what else is drawn can keep clear of them.
 * @returns {{ lines: Array<object>, spots: Array<import('./dimension-layout.js').PillSpot> }}
 */
export function layDimensions(ctx, dimensions, { pixel, isInside = null }) {
  ctx.save();
  ctx.font = FONT;
  const lines = dimensions
    .map((dimension) => lineOf(dimension, pixel))
    .filter(Boolean)
    .map((line) => ({ ...line, width: ctx.measureText(line.text).width + 2 * PILL_PADDING }));
  ctx.restore();
  return { lines, spots: layoutPills(lines, { pixel, isInside }) };
}

/** Draws lengths where `layDimensions` put them; returns their pills, as `drawDimensions`. */
export function paintDimensions(ctx, { lines, spots }, { theme, pixel }) {
  lines.forEach((line, index) => strokeLine(ctx, line, spots[index], { theme, pixel }));
  lines.forEach((line, index) => drawPill(ctx, line, spots[index].centre, { theme, pixel }));
  return lines.map((line, index) => ({
    centre: spots[index].centre,
    angle: line.angle,
    width: line.width,
    height: PILL_HEIGHT,
  }));
}

/** What is typed as a pill shows it, a mark while there is nothing. */
export const typedOnPill = (text) => text.trim() || '…';

// A length's line, standing off what it measures, and its pill's angle (upright).
function lineOf(dimension, pixel) {
  const { from, to, normal: n, text, changing = false, offset = DIMENSION_OFFSET } = dimension;
  const { hot = false, editing = false, readOnly = false, faded = false } = dimension;
  const typed = editing ? (dimension.typed ?? null) : null;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (!length) return null;
  const u = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const shift = (point, by) => ({ x: point.x + n.x * by * pixel, y: point.y + n.y * by * pixel });
  // Readable from the bottom or the right: a vertical length reads bottom to top.
  let angle = Math.atan2(u.y, u.x);
  if (angle > Math.PI / 2 - UPRIGHT) angle -= Math.PI;
  if (angle < -Math.PI / 2 - UPRIGHT) angle += Math.PI;
  return {
    from,
    to,
    n,
    u,
    a: shift(from, offset),
    b: shift(to, offset),
    offset,
    angle,
    text: typed === null ? text : typedOnPill(typed),
    changing: changing || editing,
    hot,
    editing,
    typed,
    readOnly: readOnly && !changing && !editing,
    faded: faded && !changing && !editing,
  };
}

// The line with its ticks, its extension lines back to what it measures, and a pill's leader.
function strokeLine(ctx, line, spot, { theme, pixel }) {
  const { from, to, n, u, a, b, offset, changing, editing } = line;
  const shift = (point, by) => ({ x: point.x + n.x * by * pixel, y: point.y + n.y * by * pixel });
  const segment = (p, q) => {
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
  };
  ctx.save();
  ctx.globalAlpha = line.faded ? FADED : 1;
  ctx.strokeStyle = changing ? theme.accent : theme.labelMuted;
  // The length being typed stands out from the rest (4a hand test).
  ctx.lineWidth = editing ? 2 * pixel : pixel;
  ctx.beginPath();
  if (offset > EXTENSION_GAP + 1) {
    segment(shift(from, EXTENSION_GAP), shift(from, offset + EXTENSION_GAP));
    segment(shift(to, EXTENSION_GAP), shift(to, offset + EXTENSION_GAP));
  }
  const gap = line.readOnly && !spot.leader ? gapAt(line, spot.centre, pixel) : null;
  if (gap) {
    segment(a, gap[0]);
    segment(gap[1], b);
  } else segment(a, b);
  // Slash ticks, across the line at 45°.
  const slash = { x: u.x + n.x, y: u.y + n.y };
  const slashLength = Math.hypot(slash.x, slash.y) || 1;
  const t = {
    x: (slash.x / slashLength) * TICK * pixel,
    y: (slash.y / slashLength) * TICK * pixel,
  };
  for (const end of [a, b])
    segment({ x: end.x - t.x, y: end.y - t.y }, { x: end.x + t.x, y: end.y + t.y });
  if (spot.leader) segment(...spot.leader);
  ctx.stroke();
  ctx.restore();
}

// Where a read-only length's line breaks round its value standing on it; null when it stands off.
function gapAt(line, centre, pixel) {
  const { a, b, u } = line;
  const along = (centre.x - a.x) * u.x + (centre.y - a.y) * u.y;
  const across = Math.abs((centre.x - a.x) * u.y - (centre.y - a.y) * u.x);
  const span = (b.x - a.x) * u.x + (b.y - a.y) * u.y;
  if (across > pixel || along < 0 || along > span) return null;
  const half = ((line.width - 2 * PILL_PADDING) / 2 + READ_ONLY_GAP) * pixel;
  const at = (value) => ({ x: a.x + u.x * value, y: a.y + u.y * value });
  return [at(Math.max(0, along - half)), at(Math.min(span, along + half))];
}

/**
 * A pill's width in screen pixels for its text, in the pills' face.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 */
export function pillWidth(ctx, text) {
  ctx.save();
  ctx.font = FONT;
  const width = ctx.measureText(text).width + 2 * PILL_PADDING;
  ctx.restore();
  return width;
}

/**
 * The pill, upright, in screen pixels; a read-only length's value without it (4d-4). A diagonal's
 * run, rise and angle (D11) are drawn with it, their border dashed.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ text: string, angle: number, width: number, changing?: boolean, hot?: boolean,
 *   editing?: boolean, typed?: string | null, readOnly?: boolean, dashed?: boolean }} line
 * @param {Point} centre
 * @param {{ theme: Readonly<Record<string, string>>, pixel: number }} style
 */
export function drawPill(ctx, line, centre, { theme, pixel }) {
  const { text, angle, width, editing, readOnly, dashed = false } = line;
  const typed = editing && typeof line.typed === 'string';
  if (editing && !typed) return;
  const [changing, hot] = [line.changing || typed, line.hot || typed];
  // Faded behind a diagonal's run, rise and angle (D11).
  const alpha = line.faded ? FADED : 1;
  if (readOnly) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(centre.x, centre.y);
    ctx.rotate(angle);
    ctx.scale(pixel, pixel);
    ctx.font = FONT;
    ctx.fillStyle = theme.labelMuted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0.5);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(centre.x, centre.y);
  ctx.rotate(angle);
  ctx.scale(pixel, pixel);
  ctx.font = FONT;
  roundedRect(ctx, -width / 2, -PILL_HEIGHT / 2, width, PILL_HEIGHT, PILL_RADIUS);
  ctx.fillStyle = changing ? theme.accent : theme.room;
  ctx.fill();
  if (!changing) {
    ctx.globalAlpha = alpha * (dashed ? 0.9 : 0.55);
    ctx.strokeStyle = theme.labelMuted;
    ctx.lineWidth = dashed ? 1 : 0.75;
    if (dashed) ctx.setLineDash([3, 2]);
    ctx.stroke();
    if (dashed) ctx.setLineDash([]);
    ctx.globalAlpha = alpha;
  }
  if (hot) {
    roundedRect(
      ctx,
      -width / 2 - HOT_RING,
      -PILL_HEIGHT / 2 - HOT_RING,
      width + 2 * HOT_RING,
      PILL_HEIGHT + 2 * HOT_RING,
      PILL_RADIUS + HOT_RING
    );
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = changing ? theme.handle : theme.label;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0.5);
  ctx.restore();
}
